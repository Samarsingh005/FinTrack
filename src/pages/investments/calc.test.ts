import { describe, expect, it } from 'vitest';
import { tx, rupees } from '../../test/builders';
import { checkTrade, formatBps, formatPrice, holdingBefore, nextMonthlyDue, resolveAmounts, sellPreview } from './calc';

const buy = (units: number, rs: number, date: string, time = '10:00') => tx({ type: 'investment_contribution', investmentId: 'a', units: units * 10_000, pool: 'bank', date, time }, rs);
const sell = (units: number, rs: number, date: string, time = '10:00') => tx({ type: 'investment_redemption', investmentId: 'a', units: units * 10_000, pool: 'bank', date, time }, rs);

describe('price and total', () => {
  it('works out the total from a price, or the price from a total', () => {
    expect(resolveAmounts(20 * 10_000, 'price', 250 * 10_000, null)).toEqual({ price: 250 * 10_000, amount: rupees(5000) });
    expect(resolveAmounts(20 * 10_000, 'total', null, rupees(5000))).toEqual({ price: 250 * 10_000, amount: rupees(5000) });
  });
  it('gives nothing until there is enough to calculate', () => {
    expect(resolveAmounts(null, 'price', 100, null).amount).toBeNull();
    expect(resolveAmounts(10_000, 'price', null, null)).toEqual({ price: null, amount: null });
    expect(resolveAmounts(null, 'total', null, rupees(10))).toEqual({ price: null, amount: rupees(10) });
    expect(resolveAmounts(10_000, 'total', null, 0).amount).toBeNull();
  });
});

describe('formatting', () => {
  it('prices show at least two decimals and at most four', () => {
    expect(formatPrice(2_500_000)).toBe('₹250.00');
    expect(formatPrice(12_345_000)).toBe('₹1,234.50');
    expect(formatPrice(12_345_678)).toBe('₹1,234.5678');
    expect(formatPrice(1_000_001)).toBe('₹100.0001');
    expect(formatPrice(null)).toBe('—');
  });
  it('percentages carry their sign', () => {
    expect(formatBps(1250)).toBe('+12.50%');
    expect(formatBps(-5)).toBe('−0.05%');
    expect(formatBps(0)).toBe('0.00%');
    expect(formatBps(null)).toBe('—');
  });
});

describe('sell preview', () => {
  const txs = [buy(10, 1000, '2026-10-01'), buy(10, 1400, '2026-10-05')];
  it('uses the average cost of what was held at that moment', () => {
    const p = sellPreview(txs, 'a', '2026-10-10', '12:00', 5 * 10_000, rupees(700), rupees(20));
    expect(p).toMatchObject({ held: 20 * 10_000, costBasis: rupees(600), received: rupees(680), realised: rupees(80) });
  });
  it('a back-dated sale only sees earlier purchases', () => {
    const p = sellPreview(txs, 'a', '2026-10-02', '12:00', 5 * 10_000, rupees(700), null);
    expect(p.held).toBe(10 * 10_000);
    expect(p.costBasis).toBe(rupees(500));
  });
  it('editing a trade leaves that trade out', () => {
    const s = sell(5, 700, '2026-10-10');
    expect(holdingBefore([...txs, s], 'a', '2026-10-20', '09:00').units).toBe(15 * 10_000);
    expect(holdingBefore([...txs, s], 'a', '2026-10-20', '09:00', s.id).units).toBe(20 * 10_000);
  });
  it('selling everything books the whole remaining cost, never more units than held', () => {
    expect(sellPreview(txs, 'a', '2026-10-10', '12:00', 20 * 10_000, rupees(3000), null).costBasis).toBe(rupees(2400));
    expect(sellPreview(txs, 'a', '2026-10-10', '12:00', 99 * 10_000, rupees(3000), null).costBasis).toBe(rupees(2400));
  });
  it('same-day trades count only if they came earlier', () => {
    const morning = buy(5, 500, '2026-10-10', '09:00');
    expect(holdingBefore([morning], 'a', '2026-10-10', '08:00').units).toBe(0);
    expect(holdingBefore([morning], 'a', '2026-10-10', '09:00').units).toBe(5 * 10_000);
  });
});

describe('trade checks', () => {
  it('needs units and an amount', () => {
    expect(Object.keys(checkTrade({ mode: 'buy', units: null, amount: null, held: 0 })).sort()).toEqual(['amount', 'units']);
    expect(checkTrade({ mode: 'buy', units: 1, amount: 1, held: 0 })).toEqual({});
  });
  it('a sale cannot be larger than what is held', () => {
    expect(checkTrade({ mode: 'sell', units: 11 * 10_000, amount: 100, held: 10 * 10_000 }).units).toMatch(/only 10 units/);
    expect(checkTrade({ mode: 'sell', units: 1, amount: 100, held: 0 }).units).toMatch(/no units/);
    expect(checkTrade({ mode: 'sell', units: 10 * 10_000, amount: 100, held: 10 * 10_000 })).toEqual({});
  });
  it('charges and fees cannot exceed the amount', () => {
    expect(checkTrade({ mode: 'sell', units: 1, amount: 100, held: 5, charges: 101 }).charges).toBeTruthy();
    expect(checkTrade({ mode: 'buy', units: 1, amount: 100, held: 0, fees: 101 }).fees).toBeTruthy();
    expect(checkTrade({ mode: 'sell', units: 1, amount: 100, held: 5, charges: 100 })).toEqual({});
  });
});

describe('monthly SIP dates', () => {
  it('picks the next date on the chosen day', () => {
    expect(nextMonthlyDue('2026-12-03', 8)).toBe('2026-12-08');
    expect(nextMonthlyDue('2026-12-08', 8)).toBe('2026-12-08');
    expect(nextMonthlyDue('2026-12-09', 8)).toBe('2027-01-08');
    expect(nextMonthlyDue('2027-01-30', 31)).toBe('2027-01-31');
    expect(nextMonthlyDue('2027-02-01', 31)).toBe('2027-02-28');
  });
});
