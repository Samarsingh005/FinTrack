import { describe, expect, it } from 'vitest';
import { rupees, tx } from '../test/builders';
import { allotmentDueFrom, blockedAmount, daysUntil, expectedBlocked, timeline, totalBlocked, viewIpo } from './ipo';
import type { Ipo } from './types';

const ipo = (o: Partial<Ipo> = {}): Ipo => ({ id: 'i1', createdAt: 1, updatedAt: 1, company: 'Demo Co', appliedDate: '2026-12-01', amountBlocked: rupees(10), sharesApplied: 1, issuePrice: rupees(10), allotmentDue: '2026-12-05', ...o });
const allotted = (o: Partial<Ipo> = {}) => ipo({ outcome: 'allotted', outcomeDate: '2026-12-05', sharesAllotted: 10, allotPrice: rupees(10), allotCost: rupees(100), investmentId: 'inv1', ...o });
const buy = tx({ type: 'investment_contribution', investmentId: 'inv1', units: 10 * 10_000, date: '2026-12-05' }, 100);
const sell = (shares: number, price: number, charges = 0, date = '2026-12-08') => tx({ type: 'investment_redemption', investmentId: 'inv1', units: shares * 10_000, date, detail: { charges: rupees(charges) } }, shares * price);

describe('dates and blocked money', () => {
  it('the allotment is due four days after applying', () => {
    expect(allotmentDueFrom('2026-12-01')).toBe('2026-12-05');
    expect(allotmentDueFrom('2026-12-29')).toBe('2027-01-02');
    expect(daysUntil('2026-12-03', '2026-12-05')).toBe(2);
    expect(daysUntil('2026-12-07', '2026-12-05')).toBe(-2);
  });
  it('expected blocked is shares × price', () => {
    expect(expectedBlocked(30, rupees(12.5))).toBe(rupees(375));
  });
  it('money is blocked until the answer, and for a non-allotment until the refund truly arrives', () => {
    expect(blockedAmount(ipo())).toBe(rupees(10));
    expect(blockedAmount(ipo({ outcome: 'not_allotted' }))).toBe(rupees(10));
    expect(blockedAmount(ipo({ outcome: 'not_allotted', refundedDate: '2026-12-07' }))).toBe(0);
    expect(blockedAmount(allotted())).toBe(0);
    expect(blockedAmount(ipo({ deletedAt: 9 }))).toBe(0);
    expect(totalBlocked([ipo(), ipo({ id: 'i2' }), allotted({ id: 'i3' })])).toBe(rupees(20));
  });
});

describe('status and prompts', () => {
  it('counts down, then asks about the allotment', () => {
    expect(viewIpo(ipo(), { txs: [], today: '2026-12-03' })).toMatchObject({ stage: 'applied', prompt: null, daysToAllotment: 2 });
    expect(viewIpo(ipo(), { txs: [], today: '2026-12-05' })).toMatchObject({ stage: 'allotment_pending', prompt: 'allotment' });
  });
  it('follows a non-allotted application through the refund', () => {
    expect(viewIpo(ipo({ outcome: 'not_allotted' }), { txs: [], today: '2026-12-06' }).stage).toBe('refund_pending');
    expect(viewIpo(ipo({ outcome: 'not_allotted', refundedDate: '2026-12-07' }), { txs: [], today: '2026-12-08' }).stage).toBe('refunded');
  });
  it('allotted shares are held, scheduled, partly sold and then sold', () => {
    expect(viewIpo(allotted({ plan: 'hold' }), { txs: [buy], today: '2026-12-06' }).stage).toBe('holding');
    const sched = viewIpo(allotted({ plan: 'sell', sellOn: '2026-12-07' }), { txs: [buy], today: '2026-12-06' });
    expect(sched).toMatchObject({ stage: 'sell_scheduled', prompt: null });
    expect(viewIpo(allotted({ plan: 'sell', sellOn: '2026-12-07' }), { txs: [buy], today: '2026-12-07' }).prompt).toBe('sell');
    expect(viewIpo(allotted({ plan: 'hold' }), { txs: [buy, sell(4, 12)], today: '2026-12-09' })).toMatchObject({ stage: 'partially_sold', sharesHeld: 6, sharesSold: 4 });
    expect(viewIpo(allotted({ plan: 'hold' }), { txs: [buy, sell(4, 12), sell(6, 13)], today: '2026-12-10' }).stage).toBe('sold');
  });
});

describe('profit and loss', () => {
  it('reports gross and net after itemised charges', () => {
    const v = viewIpo(allotted({ plan: 'hold' }), { txs: [buy, sell(10, 12, 7.5)], today: '2026-12-09' });
    expect(v.proceeds).toBe(rupees(120));
    expect(v.charges).toBe(rupees(7.5));
    expect(v.grossPL).toBe(rupees(20));
    expect(v.netPL).toBe(rupees(12.5));
  });
  it('a partial sale only realises the cost of the shares sold, and held shares show unrealised at a manual price', () => {
    const v = viewIpo(allotted({ plan: 'hold' }), { txs: [buy, sell(4, 12)], today: '2026-12-09', prices: new Map([['inv1', rupees(15)]]) });
    expect(v.grossPL).toBe(rupees(8));
    expect(v.heldCost).toBe(rupees(60));
    expect(v.unrealised).toBe(rupees(30));
    expect(viewIpo(allotted({ plan: 'hold' }), { txs: [buy, sell(4, 12)], today: '2026-12-09' }).unrealised).toBeNull();
  });
});

describe('timeline', () => {
  it('shows both endings before the answer and only the real one afterwards', () => {
    const before = timeline(viewIpo(ipo(), { txs: [], today: '2026-12-02' }));
    expect(before.map((s) => s.stage)).toContain('not_allotted');
    expect(before.find((s) => s.state === 'current')?.stage).toBe('applied');
    const after = timeline(viewIpo(ipo({ outcome: 'not_allotted', refundedDate: '2026-12-07' }), { txs: [], today: '2026-12-08' }));
    expect(after.map((s) => s.stage)).not.toContain('holding');
    expect(after.every((s) => s.state === 'done')).toBe(true);
  });
});
