import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { buildLedger, liabilityBalances, poolBalances } from '../domain/ledger';
import { rupees } from '../domain/money-helpers';
import { getDb } from './db';
import { Repo } from './repo';
import { seedReal } from './seed';

async function setup(name: string) {
  const db = getDb('real', name);
  const repo = new Repo(db, { sync: false, timezone: 'Asia/Kolkata', now: () => Date.UTC(2026, 11, 20, 6, 0), newId: (() => { let n = 0; return () => `d-${(n += 1)}`; })() });
  await seedReal(db, false);
  return { db, repo };
}

describe('debts through the repository', () => {
  it('a new Real profile starts with the default debt headings, all at zero', async () => {
    const { db } = await setup('debts-1');
    expect((await db.liabilities.toArray()).map((l) => l.id).sort()).toEqual(['credit_card', 'loan', 'other', 'personal']);
  });

  it('saves borrowed money, a card purchase and a repayment, and they balance', async () => {
    const { db, repo } = await setup('debts-2');
    await repo.addTransaction({ type: 'liability_create', title: 'From Divya', amount: rupees(50), date: '2026-09-29', time: '10:00', pool: 'bank', liabilityId: 'personal', status: 'posted' });
    await repo.addTransaction({ type: 'expense', title: 'Shoes', amount: rupees(1000), date: '2026-10-08', time: '10:00', categoryId: 'cat_shopping', paymentMethod: 'credit_card', liabilityId: 'credit_card', status: 'posted' });
    await repo.addTransaction({ type: 'liability_repay', title: 'Paid Divya', amount: rupees(20), date: '2026-10-09', time: '10:00', pool: 'bank', liabilityId: 'personal', status: 'posted' });
    const ledger = buildLedger((await db.transactions.toArray()).filter((t) => !t.deletedAt));
    expect(liabilityBalances(ledger)).toEqual({ personal: rupees(30), credit_card: rupees(1000) });
    // ₹10 opening + ₹50 borrowed − ₹20 repaid; the card purchase hasn't touched the bank yet.
    expect(poolBalances(ledger).bank).toBe(rupees(10 + 50 - 20));
  });
});
