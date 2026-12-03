import { COLLECTIONS, getMeta, setMeta, syncedTables, type Collection, type FinanceDB } from '../db';
import { SyncError, type RemoteAdapter, type RemoteRow, type SyncStatus } from './types';

const CURSOR_KEY = 'syncCursor';
const LAST_SYNC_KEY = 'lastSyncedAt';
const PUSH_BATCH = 100;
const PULL_BATCH = 500;

export interface SyncEngineOptions {
  now?: () => number;
  onStatus?: (status: SyncStatus) => void;
}

type AnyRecord = { id: string; updatedAt: number };

export class SyncEngine {
  private running: Promise<void> | null = null;
  private again = false;
  private status: SyncStatus = { state: 'idle', pending: 0, lastSyncedAt: null };
  private readonly now: () => number;

  constructor(
    private readonly db: FinanceDB,
    private readonly remote: RemoteAdapter,
    private readonly options: SyncEngineOptions = {},
  ) {
    this.now = options.now ?? Date.now;
  }

  getStatus(): SyncStatus {
    return this.status;
  }

  private emit(patch: Partial<SyncStatus>): void {
    this.status = { ...this.status, ...patch };
    this.options.onStatus?.(this.status);
  }

  private async countPending(): Promise<number> {
    return (await this.db.outbox.count()) + (await this.db.attachments.where('uploaded').equals(0).count());
  }

  async refreshPending(): Promise<number> {
    const pending = await this.countPending();
    const lastSyncedAt = (await getMeta<number>(this.db, LAST_SYNC_KEY)) ?? null;
    this.emit({ pending, lastSyncedAt });
    return pending;
  }

  /** Pull remote changes, then push local ones. Calls made during a run are folded into one extra pass. */
  syncNow(): Promise<void> {
    if (this.running) {
      this.again = true;
      return this.running;
    }
    this.running = (async () => {
      try {
        do {
          this.again = false;
          await this.runOnce();
        } while (this.again && this.status.state === 'idle');
      } finally {
        this.running = null;
      }
    })();
    return this.running;
  }

  private async runOnce(): Promise<void> {
    this.emit({ state: 'syncing', message: undefined });
    try {
      // Pull first: an unsent local edit that is older than the cloud copy is then recognised
      // as a conflict (and kept in the history) instead of being pushed stale.
      await this.pull();
      await this.push();
      await this.uploadPhotos();
      await this.downloadPhotos();
      const at = this.now();
      await setMeta(this.db, LAST_SYNC_KEY, at);
      this.emit({ state: 'idle', lastSyncedAt: at, pending: await this.countPending() });
    } catch (error) {
      const pending = await this.countPending();
      if (error instanceof SyncError) {
        this.emit({ state: error.kind === 'server' ? 'error' : error.kind, message: error.message, pending });
      } else {
        this.emit({ state: 'error', message: error instanceof Error ? error.message : 'Sync failed.', pending });
      }
    }
  }

  private async push(): Promise<void> {
    for (;;) {
      const batch = await this.db.outbox.orderBy('at').limit(PUSH_BATCH).toArray();
      if (batch.length === 0) return;

      const upserts: RemoteRow[] = [];
      const purges: { collection: Collection; id: string }[] = [];
      for (const item of batch) {
        if (item.op === 'purge') {
          purges.push({ collection: item.collection, id: item.recordId });
          continue;
        }
        // Always send the record as it is *now*, so many quick edits become one push.
        const record = (await this.db.table(item.collection).get(item.recordId)) as AnyRecord | undefined;
        if (record) upserts.push({ collection: item.collection, id: record.id, updatedAt: record.updatedAt, data: { ...record } });
      }

      if (upserts.length > 0) await this.remote.push(upserts);
      if (purges.length > 0) await this.remote.purge(purges);

      // Only clear what was sent, and only if it wasn't edited again while the request was in flight.
      await this.db.transaction('rw', this.db.outbox, async () => {
        for (const item of batch) {
          const current = await this.db.outbox.get(item.key);
          if (current && current.at === item.at) await this.db.outbox.delete(item.key);
        }
      });
      this.emit({ pending: await this.countPending() });
    }
  }

  private async uploadPhotos(): Promise<void> {
    const waiting = await this.db.attachments.where('uploaded').equals(0).toArray();
    for (const photo of waiting) {
      await this.remote.uploadFile(photo.id, photo.data, photo.mime);
      await this.db.attachments.update(photo.id, { uploaded: 1 });
      this.emit({ pending: await this.countPending() });
    }
  }

  /** Pictures attached on another device: fetch the ones this device doesn't have yet. */
  private async downloadPhotos(): Promise<void> {
    const wanted = await this.db.transactions.filter((t) => !!t.imageRef && !t.deletedAt).toArray();
    for (const t of wanted) {
      const id = t.imageRef as string;
      if (await this.db.attachments.get(id)) continue;
      const file = await this.remote.downloadFile(id);
      if (!file) continue;
      await this.db.attachments.put({ id, mime: file.mime, size: file.data.byteLength, data: file.data, uploaded: 1, createdAt: this.now() });
    }
  }

  private async pull(): Promise<void> {
    let cursor = (await getMeta<string>(this.db, CURSOR_KEY)) ?? null;
    for (;;) {
      const page = await this.remote.pull(cursor, PULL_BATCH);
      if (page.rows.length > 0) await this.apply(page.rows);
      cursor = page.cursor;
      await setMeta(this.db, CURSOR_KEY, cursor);
      if (!page.more) return;
    }
  }

  /** Last write wins per record. When this device's unsent edit loses, it is kept in the history. */
  private async apply(rows: RemoteRow[]): Promise<void> {
    await this.db.transaction('rw', [...syncedTables(this.db), this.db.outbox], async () => {
      for (const row of rows) {
        if (!(COLLECTIONS as readonly string[]).includes(row.collection)) continue;
        const table = this.db.table(row.collection);
        const local = (await table.get(row.id)) as AnyRecord | undefined;
        if (local && local.updatedAt >= row.updatedAt) continue;

        if (local) {
          const unsent = await this.db.outbox.get(`${row.collection}:${row.id}`);
          if (unsent && row.collection !== 'history') {
            const at = this.now();
            await this.db.history.put({
              id: `conflict_${row.collection}_${row.id}_${at}`,
              collection: row.collection,
              recordId: row.id,
              at,
              reason: 'conflict',
              before: local,
              after: row.data,
              createdAt: at,
              updatedAt: at,
            });
          }
          await this.db.outbox.delete(`${row.collection}:${row.id}`);
        }
        await table.put(row.data);
      }
    });
  }
}
