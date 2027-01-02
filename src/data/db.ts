import Dexie, { type Table } from 'dexie';
import type {
  Budget,
  Category,
  DayFlag,
  HistoryEntry,
  Investment,
  Liability,
  Ipo,
  Trip,
  Mode,
  NoticeState,
  PlannerItem,
  RecurringTemplate,
  Settings,
  Transaction,
  Valuation,
} from '../domain/types';

/** Every record type that travels to the cloud. The cloud schema's allowed list must match this. */
export const COLLECTIONS = [
  'transactions',
  'categories',
  'settings',
  'history',
  'budgets',
  'liabilities',
  'investments',
  'ipos',
  'trips',
  'valuations',
  'planner',
  'recurring',
  'dayflags',
  'notices',
] as const;

export type Collection = (typeof COLLECTIONS)[number];

/** A record waiting to be sent to the cloud. One row per record, so repeated edits collapse into one push. */
export interface OutboxItem {
  /** `${collection}:${recordId}` */
  key: string;
  collection: Collection;
  recordId: string;
  op: 'upsert' | 'purge';
  at: number;
}

export interface MetaItem {
  key: string;
  value: unknown;
}

/** A photo kept on the device and uploaded to private cloud storage when online. */
export interface AttachmentRow {
  id: string;
  mime: string;
  size: number;
  data: ArrayBuffer;
  /** 1 once the cloud has it (always 1 for Dummy mode, which never syncs). Numbers index reliably. */
  uploaded: 0 | 1;
  createdAt: number;
}

export class FinanceDB extends Dexie {
  transactions!: Table<Transaction, string>;
  categories!: Table<Category, string>;
  settings!: Table<Settings, string>;
  history!: Table<HistoryEntry, string>;
  budgets!: Table<Budget, string>;
  liabilities!: Table<Liability, string>;
  investments!: Table<Investment, string>;
  ipos!: Table<Ipo, string>;
  trips!: Table<Trip, string>;
  valuations!: Table<Valuation, string>;
  planner!: Table<PlannerItem, string>;
  recurring!: Table<RecurringTemplate, string>;
  dayflags!: Table<DayFlag, string>;
  notices!: Table<NoticeState, string>;
  attachments!: Table<AttachmentRow, string>;
  outbox!: Table<OutboxItem, string>;
  meta!: Table<MetaItem, string>;

  constructor(name: string) {
    super(name);
    this.version(1).stores({
      transactions: 'id, date, type, updatedAt, deletedAt',
      categories: 'id, kind, sort, updatedAt',
      settings: 'id',
      history: 'id, recordId, at',
      outbox: 'key, at',
      meta: 'key',
    });
    // Version 2 only adds tables, so existing data is untouched.
    this.version(2).stores({
      budgets: 'id, month',
      liabilities: 'id',
      investments: 'id, kind',
      valuations: 'id, investmentId, date',
      planner: 'id, kind, status',
      recurring: 'id, status',
      dayflags: 'id, date',
      notices: 'id, key',
      attachments: 'id, uploaded',
    });
    // Version 3: IPO applications arrive. The old `liabilities` table is left alone on purpose: the app
    // no longer reads it, but nothing a person entered in an earlier version is deleted from the device.
    this.version(3).stores({
      ipos: 'id, appliedDate',
    });
    // Version 4: trips arrive. Only a new table, so nothing existing is touched.
    this.version(4).stores({
      trips: 'id, endDate',
    });
  }
}

/** Dummy and Real data live in two completely separate browser databases. */
export const DB_NAMES: Record<Mode, string> = {
  dummy: 'finance-tracker-dummy',
  real: 'finance-tracker-real',
};

const open = new Map<string, FinanceDB>();

export function getDb(mode: Mode, nameOverride?: string): FinanceDB {
  const name = nameOverride ?? DB_NAMES[mode];
  let db = open.get(name);
  if (!db) {
    db = new FinanceDB(name);
    open.set(name, db);
  }
  return db;
}

/** Close the connection (the data stays on disk). */
export function closeDb(mode: Mode, nameOverride?: string): void {
  const name = nameOverride ?? DB_NAMES[mode];
  const db = open.get(name);
  if (db) {
    db.close();
    open.delete(name);
  }
}

export async function getMeta<T>(db: FinanceDB, key: string): Promise<T | undefined> {
  return (await db.meta.get(key))?.value as T | undefined;
}

export async function setMeta(db: FinanceDB, key: string, value: unknown): Promise<void> {
  await db.meta.put({ key, value });
}

/** The tables that hold synced records, for transactions that touch them all. */
export function syncedTables(db: FinanceDB): Table[] {
  return COLLECTIONS.map((c) => db.table(c));
}
