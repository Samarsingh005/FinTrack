import 'fake-indexeddb/auto';
import Dexie from 'dexie';
import { describe, expect, it } from 'vitest';
import { buildLedger, poolBalances } from '../domain/ledger';
import { FinanceDB } from './db';

/** A database exactly as version 1.0 of the app left it (schema versions 1 and 2). */
async function makeOldDatabase(name: string): Promise<void> {
  const old = new Dexie(name);
  old.version(1).stores({
    transactions: 'id, date, type, updatedAt, deletedAt',
    categories: 'id, kind, sort, updatedAt',
    settings: 'id',
    history: 'id, recordId, at',
    outbox: 'key, at',
    meta: 'key',
  });
  old.version(2).stores({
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
  const base = { status: 'posted', createdAt: 1, updatedAt: 1 };
  await old.table('transactions').bulkPut([
    { ...base, id: 'o1', type: 'opening', pool: 'bank', amount: 100000, date: '2026-09-01', time: '00:00' },
    { ...base, id: 'e1', type: 'expense', title: 'Lunch', amount: 25000, date: '2026-10-05', time: '13:00', categoryId: 'cat_food', pool: 'bank', fundingSource: 'current_salary' },
    { ...base, id: 'i1', type: 'income', title: 'Salary', amount: 5000000, date: '2026-10-01', time: '09:00', categoryId: 'inc_salary', pool: 'bank' },
    { ...base, id: 'l1', type: 'liability_create', title: 'Friend loan', amount: 300000, date: '2026-10-10', time: '10:00', pool: 'bank', liabilityId: 'loan1' },
  ]);
  await old.table('liabilities').put({ id: 'loan1', name: 'Friend loan', createdAt: 1, updatedAt: 1 });
  await old.table('categories').put({ id: 'cat_food', name: 'Food', kind: 'expense', color: '#F59A5B', icon: 'utensils', sort: 0, createdAt: 0, updatedAt: 0 });
  await old.table('meta').put({ key: 'seeded', value: true });
  old.close();
}

describe('opening a version 1.0 database with this version', () => {
  it('keeps every record, including the old debt rows, and adds the IPO table', async () => {
    await makeOldDatabase('upgrade-test-1');
    const db = new FinanceDB('upgrade-test-1');
    await db.open();

    expect(await db.transactions.count()).toBe(4);
    expect((await db.transactions.get('e1'))?.title).toBe('Lunch');
    expect((await db.categories.get('cat_food'))?.name).toBe('Food');
    expect(await db.meta.get('seeded')).toBeTruthy();
    expect(await db.ipos.count()).toBe(0);
    // The retired `liabilities` table is no longer used, but its rows are still on the device.
    expect(db.tables.map((t) => t.name)).toContain('liabilities');
    expect(await db.table('liabilities').count()).toBe(1);
    db.close();
  });

  it('counts ordinary entries as before; the old debt entry is the only thing left out', async () => {
    await makeOldDatabase('upgrade-test-2');
    const db = new FinanceDB('upgrade-test-2');
    await db.open();
    const all = await db.transactions.toArray();
    const ordinary = all.filter((t) => t.type !== ('liability_create' as never));
    expect(poolBalances(buildLedger(ordinary)).bank).toBe(100000 + 5000000 - 25000);
    db.close();
  });
});
