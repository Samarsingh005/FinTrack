import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { getDb } from './db';
import { Repo } from './repo';
import { buildLedger, poolBalances } from '../domain/ledger';
import { resolveInvestmentTxs, reservedAmount } from '../domain/investments';
import { rupees } from '../test/builders';
import { confirmOccurrence, convertPurchase, generateRecurring, reconcilePool, recordRefund, setDayFlag, settleIpoAllotted, settleIpoNotAllotted, skipOccurrence } from './actions';
import type { Investment, PlannerItem, RecurringTemplate } from '../domain/types';

let n = 0;
function setup() {
  n += 1;
  const db = getDb('real', `actions-test-${n}`);
  let clock = Date.UTC(2026, 11, 1);
  const repo = new Repo(db, { sync: true, timezone: 'Asia/Kolkata', now: () => (clock += 1000), newId: () => `id${n}-${(clock += 1)}` });
  return { db, repo };
}
const balances = async (db: ReturnType<typeof setup>['db']) => poolBalances(buildLedger(resolveInvestmentTxs((await db.transactions.toArray()).filter((t) => !t.deletedAt))));

describe('recurring generation', () => {
  const template: Omit<RecurringTemplate, 'id' | 'createdAt' | 'updatedAt'> = { flow: 'expense', title: 'Broadband', amount: rupees(799), frequency: 'monthly', nextDue: '2026-10-05', anchorDay: 5, status: 'active' };
  it('creates one pending item per missed date, once, and advances the template', async () => {
    const { db, repo } = setup();
    await repo.saveRecord<RecurringTemplate>('recurring', 'r1', template);
    expect(await generateRecurring(repo, '2026-12-02')).toBe(2);
    expect(await generateRecurring(repo, '2026-12-02')).toBe(0);
    const items = await db.transactions.toArray();
    expect(items.map((t) => t.id).sort()).toEqual(['rec_r1_2026-10-05', 'rec_r1_2026-11-05']);
    expect(items.every((t) => t.status === 'pending')).toBe(true);
    expect((await db.recurring.get('r1'))?.nextDue).toBe('2026-12-05');
    expect((await balances(db)).bank).toBe(0); // pending items change nothing
  });
  it('two devices generating the same occurrence cannot make two', async () => {
    const a = setup();
    await a.repo.saveRecord<RecurringTemplate>('recurring', 'r1', template);
    await Promise.all([generateRecurring(a.repo, '2026-12-02'), generateRecurring(a.repo, '2026-12-02')]);
    expect(await a.db.transactions.count()).toBe(2);
  });
  it('confirming counts it, skipping does not, and a skipped one is not generated again', async () => {
    const { db, repo } = setup();
    await repo.saveRecord<RecurringTemplate>('recurring', 'r1', template);
    await generateRecurring(repo, '2026-12-02');
    await confirmOccurrence(repo, 'rec_r1_2026-10-05', { pool: 'bank' });
    await skipOccurrence(repo, 'rec_r1_2026-11-05');
    expect((await balances(db)).bank).toBe(-rupees(799));
    await generateRecurring(repo, '2026-12-02');
    expect(await db.transactions.count()).toBe(2);
  });
});

describe('IPO settlement', () => {
  async function applied() {
    const s = setup();
    await s.repo.saveRecord<Investment>('investments', 'ipo1', { kind: 'ipo', name: 'Skyline IPO', ipo: { appliedAmount: rupees(15000), appliedDate: '2026-12-01', status: 'applied' } });
    await s.repo.addTransaction({ id: 'app1', type: 'opening', pool: 'bank', amount: rupees(20000), date: '2026-09-01' });
    await s.repo.addTransaction({ id: 'bid', type: 'investment_contribution', investmentId: 'ipo1', pool: 'bank', amount: rupees(15000), status: 'reserved', date: '2026-12-01', detail: { appliedAmount: rupees(15000) } });
    return s;
  }
  it('while waiting the money is reserved but the balance is untouched', async () => {
    const { db } = await applied();
    expect((await balances(db)).bank).toBe(rupees(20000));
    expect(reservedAmount(await db.transactions.toArray())).toBe(rupees(15000));
  });
  it('allotment invests only the allotted cost and releases the rest', async () => {
    const { db, repo } = await applied();
    await settleIpoAllotted(repo, 'bid', 60 * 10_000, 240 * 10_000);
    const b = await balances(db);
    expect(b.bank).toBe(rupees(20000 - 14400));
    expect(b.investments).toBe(rupees(14400));
    expect((await db.investments.get('ipo1'))?.ipo?.status).toBe('allotted');
    await expect(settleIpoAllotted(repo, 'bid', 1, 1)).rejects.toThrow(/no longer waiting/);
  });
  it('an allotment bigger than the reserved money is refused', async () => {
    const { repo } = await applied();
    await expect(settleIpoAllotted(repo, 'bid', 100 * 10_000, 240 * 10_000)).rejects.toThrow(/more than/);
  });
  it('no allotment releases everything', async () => {
    const { db, repo } = await applied();
    await settleIpoNotAllotted(repo, 'bid');
    expect((await balances(db)).bank).toBe(rupees(20000));
    expect(reservedAmount(await db.transactions.toArray())).toBe(0);
    expect((await db.investments.get('ipo1'))?.ipo?.status).toBe('not_allotted');
  });
});

describe('purchases, refunds, adjustments, day flags', () => {
  it('buying a planned item makes one expense even if run twice', async () => {
    const { db, repo } = setup();
    await repo.saveRecord<PlannerItem>('planner', 'p1', { kind: 'purchase', title: 'Desk', status: 'open', estimate: rupees(18000), categoryId: 'cat_shopping' });
    const a = await convertPurchase(repo, 'p1', rupees(17500), '2026-12-02', '10:00');
    const b = await convertPurchase(repo, 'p1', rupees(17500), '2026-12-02', '10:00');
    expect(a.id).toBe(b.id);
    expect(await db.transactions.count()).toBe(1);
    expect(a.detail?.estimated).toBe(rupees(18000));
    expect(await db.planner.get('p1')).toMatchObject({ status: 'purchased', expenseId: a.id, actual: rupees(17500) });
  });
  it('partial refunds add up and cannot exceed the expense', async () => {
    const { db, repo } = setup();
    const e = await repo.addTransaction({ type: 'expense', pool: 'bank', amount: rupees(3000), categoryId: 'cat_shopping', date: '2026-12-01' });
    await recordRefund(repo, e.id, rupees(1000), '2026-12-02', '10:00');
    await recordRefund(repo, e.id, rupees(1500), '2026-12-02', '11:00');
    await expect(recordRefund(repo, e.id, rupees(600), '2026-12-02', '12:00')).rejects.toThrow(/more than/);
    expect((await balances(db)).bank).toBe(-rupees(500));
  });
  it('an adjustment records the difference and insists on a reason', async () => {
    const { db, repo } = setup();
    await repo.addTransaction({ type: 'opening', pool: 'cash', amount: rupees(1000), date: '2026-09-01' });
    expect(await reconcilePool(repo, 'cash', rupees(1000), 'same', '2026-12-02', '10:00')).toBeNull();
    await expect(reconcilePool(repo, 'cash', rupees(900), '  ', '2026-12-02', '10:00')).rejects.toThrow(/why/);
    const adj = await reconcilePool(repo, 'cash', rupees(900), 'Lost a note', '2026-12-02', '10:00');
    expect(adj?.amount).toBe(-rupees(100));
    expect((await balances(db)).cash).toBe(rupees(900));
    await repo.updateTransaction(adj!.id, { description: 'Lost a ₹100 note' });
    expect((await repo.historyOf(adj!.id))).toHaveLength(1);
  });
  it('day flags set and clear', async () => {
    const { db, repo } = setup();
    await setDayFlag(repo, '2026-12-01', 'no_spend');
    expect((await db.dayflags.get('day_2026-12-01'))?.kind).toBe('no_spend');
    await setDayFlag(repo, '2026-12-01', null);
    expect((await db.dayflags.get('day_2026-12-01'))?.deletedAt).toBeTruthy();
  });
});
