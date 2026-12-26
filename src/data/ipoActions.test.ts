import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { buildLedger, netWorth, poolBalances, summarizePeriod } from '../domain/ledger';
import { resolveInvestmentTxs } from '../domain/investments';
import { blockedAmount, profitMoves, viewIpo } from '../domain/ipo';
import { rupees } from '../test/builders';
import type { Ipo } from '../domain/types';
import { getDb } from './db';
import { applyIpo, checkSale, editIpo, postponeAllotment, recordAllotment, recordNotAllotted, recordRefundReceived, recordSale, reopenIpo, setPlan, moveIpoProfit } from './ipoActions';
import { Repo } from './repo';

let n = 0;
function setup() {
  n += 1;
  const db = getDb('real', `ipo-test-${n}`);
  let clock = Date.UTC(2026, 11, 1);
  const repo = new Repo(db, { sync: true, timezone: 'Asia/Kolkata', now: () => (clock += 1000), newId: () => `id${n}-${(clock += 1)}` });
  return { db, repo };
}
const live = async (db: ReturnType<typeof setup>['db']) => resolveInvestmentTxs((await db.transactions.toArray()).filter((t) => !t.deletedAt));
const apply = (repo: Repo, o: Partial<Parameters<typeof applyIpo>[1]> = {}) => applyIpo(repo, { company: 'Skyline Ltd', appliedDate: '2026-12-01', sharesApplied: 100, issuePrice: rupees(150), ...o });
const allot = (repo: Repo, id: string, o: Partial<Parameters<typeof recordAllotment>[2]> = {}) =>
  recordAllotment(repo, id, { sharesAllotted: 60, allotPrice: rupees(150), totalCost: rupees(9000), date: '2026-12-05', time: '10:00', ...o });
const charges = (o: Record<string, number> = {}) => ({ dp: 0, brokerage: 0, stt: 0, exchange: 0, gst: 0, stamp: 0, other: 0, ...o });

async function opened() {
  const s = setup();
  await s.repo.addTransaction({ type: 'opening', pool: 'bank', amount: rupees(20000), date: '2026-09-01' });
  return s;
}

describe('applying', () => {
  it('blocks shares × price, sets the allotment 4 days out, and does not touch the balance or spending', async () => {
    const { db, repo } = await opened();
    const ipo = await apply(repo);
    expect(ipo.amountBlocked).toBe(rupees(15000));
    expect(ipo.allotmentDue).toBe('2026-12-05');
    expect(blockedAmount(ipo)).toBe(rupees(15000));
    const ledger = buildLedger(await live(db));
    expect(poolBalances(ledger).bank).toBe(rupees(20000));
    expect(summarizePeriod(ledger, '2026-12-01', '2026-12-31').consumption).toBe(0);
  });
  it('takes an explicit blocked amount and validates the form', async () => {
    const { repo } = await opened();
    expect((await apply(repo, { amountBlocked: rupees(14800) })).amountBlocked).toBe(rupees(14800));
    await expect(apply(repo, { company: ' ' })).rejects.toThrow(/company/i);
    await expect(apply(repo, { sharesApplied: 0 })).rejects.toThrow(/whole number/);
    await expect(apply(repo, { issuePrice: 0 })).rejects.toThrow(/issue price/);
    await expect(apply(repo, { appliedDate: '2026-13-40' })).rejects.toThrow(/date/);
  });
  it('editing the date moves the countdown until an answer is recorded', async () => {
    const { repo } = await opened();
    const ipo = await apply(repo);
    expect((await editIpo(repo, ipo.id, { company: 'Skyline Ltd', appliedDate: '2026-12-03', sharesApplied: 100, issuePrice: rupees(150) })).allotmentDue).toBe('2026-12-07');
    expect((await postponeAllotment(repo, ipo.id, '2026-12-09')).allotmentDue).toBe('2026-12-09');
  });
});

describe('allotted', () => {
  it('turns only the allotted cost into a holding and takes it from the bank, once', async () => {
    const { db, repo } = await opened();
    const ipo = await apply(repo);
    const done = await allot(repo, ipo.id, { plan: 'sell', sellOn: '2026-12-08' });
    expect(done).toMatchObject({ outcome: 'allotted', sharesAllotted: 60, plan: 'sell', sellOn: '2026-12-08', investmentId: `inv_ipo_${ipo.id}` });
    const worth = netWorth(buildLedger(await live(db)));
    expect(worth.pools.bank).toBe(rupees(11000));
    expect(worth.pools.investments).toBe(rupees(9000));
    expect(blockedAmount(done)).toBe(0);
    await expect(allot(repo, ipo.id)).rejects.toThrow(/already/);
    expect((await db.transactions.where('type').equals('investment_contribution').toArray()).length).toBe(1);
  });
  it('refuses more shares than were applied for and a missing cost', async () => {
    const { repo } = await opened();
    const ipo = await apply(repo, { sharesApplied: 10 });
    await expect(allot(repo, ipo.id, { sharesAllotted: 11 })).rejects.toThrow(/More shares/);
    await expect(allot(repo, ipo.id, { sharesAllotted: 10, totalCost: 0 })).rejects.toThrow(/total cost/);
  });
  it('can be undone, which removes the holding entry, unless sales exist', async () => {
    const { db, repo } = await opened();
    const ipo = await apply(repo);
    await allot(repo, ipo.id);
    await recordSale(repo, ipo.id, { shares: 10, price: rupees(160), date: '2026-12-08', time: '11:00', charges: charges() });
    await expect(reopenIpo(repo, ipo.id)).rejects.toThrow(/sales/);
    const sale = (await db.transactions.where('type').equals('investment_redemption').toArray())[0]!;
    await repo.deleteTransaction(sale.id);
    const reopened = await reopenIpo(repo, ipo.id);
    expect(reopened.outcome).toBeUndefined();
    expect(poolBalances(buildLedger(await live(db))).bank).toBe(rupees(20000));
  });
  it('can hold, or sell on a date', async () => {
    const { repo } = await opened();
    const ipo = await apply(repo);
    await allot(repo, ipo.id);
    expect(await setPlan(repo, ipo.id, 'sell', '2026-12-10')).toMatchObject({ plan: 'sell', sellOn: '2026-12-10' });
    const held = await setPlan(repo, ipo.id, 'hold');
    expect(held.plan).toBe('hold');
    expect(held.sellOn).toBeUndefined();
    await expect(setPlan(repo, ipo.id, 'sell')).rejects.toThrow(/day/);
  });
});

describe('not allotted', () => {
  it('stays blocked until the refund is confirmed, and spends nothing', async () => {
    const { db, repo } = await opened();
    const ipo = await apply(repo);
    const no = await recordNotAllotted(repo, ipo.id, '2026-12-05');
    expect(blockedAmount(no)).toBe(rupees(15000));
    expect(viewIpo(no, { txs: [], today: '2026-12-06' }).stage).toBe('refund_pending');
    const back = await recordRefundReceived(repo, ipo.id, '2026-12-07');
    expect(blockedAmount(back)).toBe(0);
    expect(viewIpo(back, { txs: [], today: '2026-12-08' }).stage).toBe('refunded');
    expect(poolBalances(buildLedger(await live(db))).bank).toBe(rupees(20000));
  });
  it('only a non-allotted application has a refund to record', async () => {
    const { repo } = await opened();
    const ipo = await apply(repo);
    await expect(recordRefundReceived(repo, ipo.id, '2026-12-07')).rejects.toThrow(/non-allotted/);
  });
});

describe('selling', () => {
  it('records partial sales with itemised charges and reports gross and net', async () => {
    const { db, repo } = await opened();
    const ipo = await apply(repo);
    await allot(repo, ipo.id, { plan: 'hold' });
    await recordSale(repo, ipo.id, { shares: 20, price: rupees(180), date: '2026-12-08', time: '10:00', charges: charges({ dp: rupees(15.34), brokerage: rupees(20), stt: rupees(3.6), exchange: rupees(1), gst: rupees(3.5), stamp: rupees(0.5), other: rupees(1) }) });
    const view = viewIpo((await db.ipos.get(ipo.id)) as Ipo, { txs: await live(db), today: '2026-12-09' });
    expect(view).toMatchObject({ stage: 'partially_sold', sharesHeld: 40, sharesSold: 20 });
    expect(view.proceeds).toBe(rupees(3600));
    expect(view.charges).toBe(rupees(44.94));
    expect(view.grossPL).toBe(rupees(3600 - 3000));
    expect(view.netPL).toBe(rupees(600 - 44.94));
    const sale = (await db.transactions.where('type').equals('investment_redemption').toArray())[0]!;
    expect(sale.detail?.chargeBreakdown?.dp).toBe(rupees(15.34));
    expect(sale.detail?.charges).toBe(rupees(44.94));
  });
  it('cannot sell more than is held on that date, or charges bigger than the sale', async () => {
    const { repo } = await opened();
    const ipo = await apply(repo);
    await allot(repo, ipo.id);
    await expect(recordSale(repo, ipo.id, { shares: 61, price: rupees(180), date: '2026-12-08', time: '10:00', charges: charges() })).rejects.toThrow(/Only 60/);
    await expect(recordSale(repo, ipo.id, { shares: 1, price: rupees(1), date: '2026-12-08', time: '10:00', charges: charges({ other: rupees(5) }) })).rejects.toThrow(/charges/);
    expect(() => checkSale({ shares: 1, price: rupees(10), date: '2026-12-08', time: '10:00', charges: charges({ dp: -1 }) }, 5)).toThrow(/negative/);
  });
  it('a sale cannot come before the shares were allotted, and editing one keeps its own shares available', async () => {
    const { db, repo } = await opened();
    const ipo = await apply(repo);
    await allot(repo, ipo.id);
    await expect(recordSale(repo, ipo.id, { shares: 5, price: rupees(180), date: '2026-12-02', time: '10:00', charges: charges() })).rejects.toThrow(/Only 0/);
    const sale = await recordSale(repo, ipo.id, { shares: 60, price: rupees(180), date: '2026-12-08', time: '10:00', charges: charges() });
    const edited = await recordSale(repo, ipo.id, { shares: 60, price: rupees(190), date: '2026-12-08', time: '10:00', charges: charges() }, sale.id);
    expect(edited.amount).toBe(rupees(11400));
    expect((await db.transactions.where('type').equals('investment_redemption').toArray()).length).toBe(1);
  });
  it('recording the sale answers a due sell reminder', async () => {
    const { db, repo } = await opened();
    const ipo = await apply(repo);
    await allot(repo, ipo.id, { plan: 'sell', sellOn: '2026-12-08' });
    await recordSale(repo, ipo.id, { shares: 60, price: rupees(180), date: '2026-12-08', time: '10:00', charges: charges() });
    expect((await db.ipos.get(ipo.id))?.sellOn).toBeUndefined();
  });
});

describe('moving the profit', () => {
  it('records a Bank-to-Savings transfer against the IPO, shifts pool balances and leaves spending alone', async () => {
    const { db, repo } = await opened();
    const ipo = await apply(repo);
    await allot(repo, ipo.id);
    await recordSale(repo, ipo.id, { shares: 60, price: rupees(200), date: '2026-12-10', time: '10:00', charges: charges({ brokerage: rupees(100) }) });
    const txs = await live(db);
    const view = viewIpo((await db.ipos.get(ipo.id)) as Ipo, { txs, today: '2026-12-12' });
    expect(view.netPL).toBe(rupees(2900)); // 12000 − 9000 − 100
    const before = poolBalances(buildLedger(txs));
    await moveIpoProfit(repo, ipo.id, { amount: rupees(2900), toPool: 'savings', date: '2026-12-12', time: '11:00' });
    const after = await live(db);
    const moves = profitMoves(ipo.id, after);
    expect(moves).toHaveLength(1);
    expect(moves[0]?.toPool).toBe('savings');
    const pools = poolBalances(buildLedger(after));
    expect(pools.savings - before.savings).toBe(rupees(2900));
    expect(pools.bank - before.bank).toBe(-rupees(2900));
    expect(summarizePeriod(buildLedger(after), '2026-12-01', '2026-12-31').consumption).toBe(0);
    await expect(moveIpoProfit(repo, ipo.id, { amount: 0, toPool: 'cash', date: '2026-12-12', time: '11:00' })).rejects.toThrow(/how much/);
  });
});
