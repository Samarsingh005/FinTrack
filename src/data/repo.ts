import { localDateOf, localTimeOf } from '../domain/dates';
import type { Base, Category, HistoryEntry, Settings, Transaction } from '../domain/types';
import { ValidationError, validateTransaction } from '../domain/validate';
import type { TransactionInput } from '../domain/transactions';
import type { Collection, FinanceDB } from './db';

export const RETENTION_DAYS = 30;

/** Everything except transactions (which have their own methods with edit history) and history itself. */
export type OtherCollection = Exclude<Collection, 'transactions' | 'history'>;
const DAY_MS = 24 * 60 * 60 * 1000;

export interface RepoOptions {
  /** Queue every change for cloud sync. Off for Dummy mode, which never leaves the device. */
  sync: boolean;
  timezone: string;
  now?: () => number;
  newId?: () => string;
  /** Called after any write, so a sync can be scheduled. */
  onChange?: () => void;
  /** Mark everything created here as Demo Data. */
  demo?: boolean;
}

/** A patch value of `undefined` clears an optional field; omitted keys are left alone. */
export type TransactionPatch = Partial<Omit<Transaction, 'id' | 'createdAt' | 'updatedAt'>>;

export class Repo {
  private readonly now: () => number;
  private readonly newId: () => string;

  constructor(
    readonly db: FinanceDB,
    private readonly options: RepoOptions,
  ) {
    this.now = options.now ?? Date.now;
    this.newId = options.newId ?? (() => crypto.randomUUID());
  }

  private stamp(previous?: number): number {
    // Strictly increasing per record, so "last write wins" is never a tie.
    return Math.max(this.now(), (previous ?? 0) + 1);
  }

  private async enqueue(collection: Collection, recordId: string, op: 'upsert' | 'purge' = 'upsert'): Promise<void> {
    if (!this.options.sync) return;
    await this.db.outbox.put({ key: `${collection}:${recordId}`, collection, recordId, op, at: this.now() });
  }

  private async record(entry: Omit<HistoryEntry, 'id' | 'createdAt' | 'updatedAt' | 'at'>): Promise<void> {
    const at = this.now();
    const row: HistoryEntry = { ...entry, id: this.newId(), at, createdAt: at, updatedAt: at };
    await this.db.history.add(row);
    await this.enqueue('history', row.id);
  }

  // ---- transactions -------------------------------------------------------------------------

  async addTransaction(input: TransactionInput): Promise<Transaction> {
    const issues = validateTransaction(input);
    if (issues.length > 0) throw new ValidationError(issues);

    const at = this.now();
    const tx = pruneEmpty({
      ...input,
      ...(this.options.demo ? { demo: true } : {}),
      id: input.id ?? this.newId(),
      amount: input.amount ?? null,
      date: input.date ?? localDateOf(at, this.options.timezone),
      time: input.time ?? localTimeOf(at, this.options.timezone),
      status: input.status ?? 'posted',
      createdAt: at,
      updatedAt: at,
      deletedAt: null,
    }) as Transaction;

    await this.db.transaction('rw', this.db.transactions, this.db.outbox, async () => {
      await this.db.transactions.add(tx);
      await this.enqueue('transactions', tx.id);
    });
    this.options.onChange?.();
    return tx;
  }

  async updateTransaction(id: string, patch: TransactionPatch): Promise<Transaction> {
    let result!: Transaction;
    await this.db.transaction('rw', this.db.transactions, this.db.history, this.db.outbox, async () => {
      const before = await this.db.transactions.get(id);
      if (!before) throw new Error('That record no longer exists.');

      const merged = { ...before, ...patch } as Transaction;
      const issues = validateTransaction(merged);
      if (issues.length > 0) throw new ValidationError(issues);

      // The id never changes, and the same record is updated rather than a new one created.
      const after = pruneEmpty({ ...merged, id: before.id, createdAt: before.createdAt, updatedAt: this.stamp(before.updatedAt) }) as Transaction;
      await this.db.transactions.put(after);
      await this.record({ collection: 'transactions', recordId: id, reason: 'edit', before, after });
      await this.enqueue('transactions', id);
      result = after;
    });
    this.options.onChange?.();
    return result;
  }

  /** Soft delete: the record stays (hidden, recoverable for 30 days) so the deletion can sync. */
  async deleteTransaction(id: string): Promise<void> {
    await this.db.transaction('rw', this.db.transactions, this.db.history, this.db.outbox, async () => {
      const before = await this.db.transactions.get(id);
      if (!before || before.deletedAt) return;
      const at = this.now();
      const after = { ...before, deletedAt: at, updatedAt: this.stamp(before.updatedAt) };
      await this.db.transactions.put(after);
      await this.record({ collection: 'transactions', recordId: id, reason: 'delete', before, after });
      await this.enqueue('transactions', id);
    });
    this.options.onChange?.();
  }

  async restoreTransaction(id: string): Promise<void> {
    await this.db.transaction('rw', this.db.transactions, this.db.history, this.db.outbox, async () => {
      const before = await this.db.transactions.get(id);
      if (!before || !before.deletedAt) return;
      const after = { ...before, deletedAt: null, updatedAt: this.stamp(before.updatedAt) };
      await this.db.transactions.put(after);
      await this.record({ collection: 'transactions', recordId: id, reason: 'restore', before, after });
      await this.enqueue('transactions', id);
    });
    this.options.onChange?.();
  }

  /** Permanently remove records deleted more than the retention period ago. Returns how many. */
  async purgeExpired(): Promise<number> {
    const cutoff = this.now() - RETENTION_DAYS * DAY_MS;
    let purged = 0;
    const purgeable: Collection[] = ['transactions', 'budgets', 'liabilities', 'investments', 'ipos', 'trips', 'valuations', 'planner', 'recurring', 'dayflags', 'notices'];
    const tables = purgeable.map((c) => this.db.table(c));
    await this.db.transaction('rw', [...tables, this.db.outbox], async () => {
      for (const collection of purgeable) {
        const table = this.db.table(collection);
        const stale = (await table.filter((r: Base) => Boolean(r.deletedAt) && (r.deletedAt as number) < cutoff).toArray()) as Base[];
        for (const r of stale) {
          await table.delete(r.id);
          await this.enqueue(collection, r.id, 'purge');
          purged += 1;
        }
      }
    });
    if (purged > 0) this.options.onChange?.();
    return purged;
  }

  async historyOf(recordId: string): Promise<HistoryEntry[]> {
    return (await this.db.history.where('recordId').equals(recordId).toArray()).sort((a, b) => b.at - a.at);
  }

  /**
   * Create a record under a fixed id, or return the one that is already there. Retrying (a sync,
   * a double tap, two devices) can therefore never create a second copy. A copy the person deleted
   * stays deleted rather than coming back.
   */
  async addTransactionOnce(input: TransactionInput & { id: string }): Promise<{ tx: Transaction; created: boolean }> {
    const existing = await this.db.transactions.get(input.id);
    if (existing) return { tx: existing, created: false };
    try {
      return { tx: await this.addTransaction(input), created: true };
    } catch (error) {
      // Another tab or device won the race between the check and the write.
      const again = await this.db.transactions.get(input.id);
      if (again) return { tx: again, created: false };
      throw error;
    }
  }

  // ---- other record types -------------------------------------------------------------------

  /** Create a new record in any synced collection (budgets, planner items, holdings, and so on). */
  async createRecord<T extends Base>(collection: OtherCollection, data: Omit<T, 'id' | 'createdAt' | 'updatedAt' | 'deletedAt'> & { id?: string }): Promise<T> {
    const at = this.now();
    const record = pruneEmpty({ ...data, ...(this.options.demo ? { demo: true } : {}), id: data.id ?? this.newId(), createdAt: at, updatedAt: at, deletedAt: null }) as unknown as T;
    const table = this.db.table(collection);
    await this.db.transaction('rw', table, this.db.outbox, async () => {
      await table.add(record);
      await this.enqueue(collection, record.id);
    });
    this.options.onChange?.();
    return record;
  }

  /**
   * Set a record to the given values, creating it if it doesn't exist (an upsert by id). A `undefined`
   * value clears that field. Saving a record that had been deleted brings it back.
   */
  async saveRecord<T extends Base>(collection: OtherCollection, id: string, patch: Partial<Omit<T, 'id' | 'createdAt' | 'updatedAt'>>): Promise<T> {
    const table = this.db.table(collection);
    let result!: T;
    await this.db.transaction('rw', table, this.db.outbox, async () => {
      const before = (await table.get(id)) as T | undefined;
      const at = this.now();
      const next = pruneEmpty({
        ...(before ?? {}),
        ...patch,
        id,
        createdAt: before?.createdAt ?? at,
        updatedAt: this.stamp(before?.updatedAt),
        deletedAt: 'deletedAt' in patch ? patch.deletedAt : null,
      }) as unknown as T;
      await table.put(next);
      await this.enqueue(collection, id);
      result = next;
    });
    this.options.onChange?.();
    return result;
  }

  /** Soft delete in any synced collection. */
  async removeRecord(collection: OtherCollection, id: string): Promise<void> {
    const table = this.db.table(collection);
    await this.db.transaction('rw', table, this.db.outbox, async () => {
      const before = (await table.get(id)) as Base | undefined;
      if (!before || before.deletedAt) return;
      await table.put({ ...before, deletedAt: this.now(), updatedAt: this.stamp(before.updatedAt) });
      await this.enqueue(collection, id);
    });
    this.options.onChange?.();
  }

  async restoreRecord(collection: OtherCollection, id: string): Promise<void> {
    const table = this.db.table(collection);
    await this.db.transaction('rw', table, this.db.outbox, async () => {
      const before = (await table.get(id)) as Base | undefined;
      if (!before || !before.deletedAt) return;
      await table.put({ ...before, deletedAt: null, updatedAt: this.stamp(before.updatedAt) });
      await this.enqueue(collection, id);
    });
    this.options.onChange?.();
  }

  // ---- photos -------------------------------------------------------------------------------

  /** Keep a photo on the device. In Real mode it is uploaded to private cloud storage on the next sync. */
  async saveAttachment(data: ArrayBuffer, mime: string): Promise<string> {
    const id = this.newId();
    await this.db.attachments.put({ id, mime, size: data.byteLength, data, uploaded: this.options.sync ? 0 : 1, createdAt: this.now() });
    this.options.onChange?.();
    return id;
  }

  async getAttachment(id: string) {
    return this.db.attachments.get(id);
  }

  // ---- categories & settings ----------------------------------------------------------------

  async addCategory(input: Pick<Category, 'name' | 'kind' | 'color' | 'icon'> & { subs?: string[]; id?: string; sort?: number }): Promise<Category> {
    const at = this.now();
    const sort = input.sort ?? (await this.db.categories.where('kind').equals(input.kind).count()) + 1;
    const category: Category = { ...input, ...(this.options.demo ? { demo: true } : {}), id: input.id ?? this.newId(), sort, createdAt: at, updatedAt: at };
    await this.db.transaction('rw', this.db.categories, this.db.outbox, async () => {
      await this.db.categories.add(category);
      await this.enqueue('categories', category.id);
    });
    this.options.onChange?.();
    return category;
  }

  async updateCategory(id: string, patch: Partial<Pick<Category, 'name' | 'color' | 'icon' | 'disabled' | 'sort' | 'subs'>>): Promise<void> {
    await this.db.transaction('rw', this.db.categories, this.db.outbox, async () => {
      const before = await this.db.categories.get(id);
      if (!before) return;
      await this.db.categories.put({ ...before, ...patch, updatedAt: this.stamp(before.updatedAt) });
      await this.enqueue('categories', id);
    });
    this.options.onChange?.();
  }

  async updateSettings(patch: Partial<Omit<Settings, 'id' | 'createdAt' | 'updatedAt'>>): Promise<Settings> {
    let result!: Settings;
    await this.db.transaction('rw', this.db.settings, this.db.outbox, async () => {
      const before = await this.db.settings.get('app');
      const at = this.now();
      const base: Settings = before ?? { id: 'app', trackingStart: '2026-09-01', openingPreviousSavings: 0, createdAt: at, updatedAt: 0 };
      result = { ...base, ...patch, id: 'app', updatedAt: this.stamp(base.updatedAt) };
      await this.db.settings.put(result);
      await this.enqueue('settings', 'app');
    });
    this.options.onChange?.();
    return result;
  }
}

/** Drop keys whose value is undefined, so "cleared" optional fields are really absent. */
function pruneEmpty<T extends object>(value: T): T {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value)) if (v !== undefined) out[k] = v;
  return out as T;
}
