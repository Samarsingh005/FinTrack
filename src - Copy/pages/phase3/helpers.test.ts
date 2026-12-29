import { describe, expect, it } from 'vitest';
import { addMonths } from '../../domain/dates';
import { tx } from '../../test/builders';
import { availableAfterReserved, budgetColor, historyStart, reconcileDifference, recentOfTypes, suggestedRefund } from './helpers';

describe('budget colours', () => {
  it('stays calm below 90%, warns from 90%, and goes red at 100%', () => {
    expect(budgetColor(0)).toBe('#10A875');
    expect(budgetColor(89)).toBe('#10A875');
    expect(budgetColor(90)).toBe('#F07820');
    expect(budgetColor(99)).toBe('#F07820');
    expect(budgetColor(100)).toBe('#D94B4B');
    expect(budgetColor(140)).toBe('#D94B4B');
  });
});

describe('pools helpers', () => {
  it('subtracts what is blocked for IPOs and shows the difference when reconciling', () => {
    expect(availableAfterReserved(2000000, 1480000)).toBe(520000);
    expect(reconcileDifference(100000, 90000)).toBe(-10000);
    expect(reconcileDifference(100000, 100000)).toBe(0);
  });
  it('lists the latest entries of the chosen types, newest first', () => {
    const a = tx({ type: 'transfer', date: '2026-12-01' }, 1);
    const b = tx({ type: 'adjustment', date: '2026-12-03' }, 1);
    const c = tx({ type: 'expense', date: '2026-12-04' }, 1);
    expect(recentOfTypes([a, b, c], ['transfer', 'adjustment'], 5).map((t) => t.id)).toEqual([b.id, a.id]);
    expect(recentOfTypes([a, b], ['transfer', 'adjustment'], 1)).toEqual([b]);
  });
});

describe('refund and history helpers', () => {
  it('suggests the remaining refundable amount, or nothing when it is zero', () => {
    expect(suggestedRefund(250000)).toBe(250000);
    expect(suggestedRefund(0)).toBeNull();
  });
  it('shows twelve months, but not before tracking began', () => {
    expect(historyStart('2026-12', '2026-09', addMonths)).toBe('2026-09');
    expect(historyStart('2027-12', '2026-09', addMonths)).toBe('2027-01');
  });
});
