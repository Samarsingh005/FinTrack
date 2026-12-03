import { describe, expect, it } from 'vitest';
import { addMonths } from '../../domain/dates';
import { tx } from '../../test/builders';
import type { Liability } from '../../domain/types';
import { availableAfterReserved, budgetColor, canCloseDebt, debtRows, historyStart, reconcileDifference, recentOfTypes, suggestedRefund } from './helpers';

const debt = (id: string, name: string, closed = false): Liability => ({ id, name, kind: 'loan', closed, createdAt: 1, updatedAt: 1 });

describe('budget colours', () => {
  it('stays calm below 90%, warns from 90%, and goes red at 100%', () => {
    expect(budgetColor(0)).toBe('#35C98A');
    expect(budgetColor(89)).toBe('#35C98A');
    expect(budgetColor(90)).toBe('#D9A25E');
    expect(budgetColor(99)).toBe('#D9A25E');
    expect(budgetColor(100)).toBe('#E16B72');
    expect(budgetColor(140)).toBe('#E16B72');
  });
});

describe('pools helpers', () => {
  it('subtracts what an IPO is holding and shows the difference when reconciling', () => {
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

describe('debts helpers', () => {
  it('puts open debts first by amount, closed ones last, and totals what is owed', () => {
    const r = debtRows([debt('a', 'Loan'), debt('b', 'Card'), debt('c', 'Old', true)], { a: 100, b: 500, c: 0 });
    expect(r.open.map((x) => x.liability.id)).toEqual(['b', 'a']);
    expect(r.closed.map((x) => x.liability.id)).toEqual(['c']);
    expect(r.totalOwed).toBe(600);
  });
  it('only lets a paid-off debt be closed', () => {
    expect(canCloseDebt(0)).toBe(true);
    expect(canCloseDebt(1)).toBe(false);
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
