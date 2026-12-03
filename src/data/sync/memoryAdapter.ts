import type { Collection } from '../db';
import { SyncError, type PullResult, type RemoteAdapter, type RemoteRow } from './types';

/**
 * An in-memory stand-in for the cloud. It follows the same rule as the real database
 * (a row that isn't newer is ignored) so the sync engine can be tested end to end.
 */
export class MemoryRemote implements RemoteAdapter {
  private rows = new Map<string, { row: RemoteRow; seq: number }>();
  private seq = 0;
  online = true;
  requireAuth = false;
  pushCalls = 0;

  private guard(): void {
    if (!this.online) throw new SyncError('offline', 'No connection.');
    if (this.requireAuth) throw new SyncError('auth', 'Sign in again.');
  }

  async push(rows: RemoteRow[]): Promise<void> {
    this.guard();
    this.pushCalls += 1;
    for (const row of rows) {
      const key = `${row.collection}:${row.id}`;
      const existing = this.rows.get(key);
      if (existing && existing.row.updatedAt >= row.updatedAt) continue;
      this.seq += 1;
      this.rows.set(key, { row: structuredClone(row), seq: this.seq });
    }
  }

  async purge(rows: { collection: Collection; id: string }[]): Promise<void> {
    this.guard();
    for (const r of rows) this.rows.delete(`${r.collection}:${r.id}`);
  }

  async pull(cursor: string | null, limit: number): Promise<PullResult> {
    this.guard();
    const after = cursor ? Number(cursor) : 0;
    const page = [...this.rows.values()]
      .filter((v) => v.seq > after)
      .sort((a, b) => a.seq - b.seq)
      .slice(0, limit + 1);
    const more = page.length > limit;
    const rows = page.slice(0, limit);
    const last = rows.length > 0 ? rows[rows.length - 1].seq : after;
    return { rows: rows.map((v) => structuredClone(v.row)), cursor: String(last), more };
  }

  files = new Map<string, { data: ArrayBuffer; mime: string }>();

  async uploadFile(id: string, data: ArrayBuffer, mime: string): Promise<void> {
    this.guard();
    this.files.set(id, { data: data.slice(0), mime });
  }

  async downloadFile(id: string): Promise<{ data: ArrayBuffer; mime: string } | null> {
    this.guard();
    const f = this.files.get(id);
    return f ? { data: f.data.slice(0), mime: f.mime } : null;
  }

  get(collection: Collection, id: string): RemoteRow | undefined {
    return this.rows.get(`${collection}:${id}`)?.row;
  }

  get size(): number {
    return this.rows.size;
  }
}
