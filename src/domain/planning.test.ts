import { describe, expect, it } from 'vitest';
import { tx, rupees } from '../test/builders';
import { budgetBreaches, budgetProgress, copyBudgetFrom } from './budgets';
import { refundDraft, refundableAmount, refundProblem } from './refunds';
import { buildOccurrence, dateInMonth, dueDates, nextOccurrence, occurrenceId } from './recurring';
import { goalProgress, plannedExpenseId, purchaseDraft, sortPlanner, isOverdue } from './planner';
import { noSpendDays, streakDates, streaks } from './nospend';
import { dueReflections, reflectionDate } from './reflections';
import { deriveNotices } from './notices';
import { buildLedger } from './ledger';
import type { Budget, PlannerItem, RecurringTemplate, Settings } from './types';

describe('budgets', () => {
  const b = { total: rupees(10000), allocations: { food: rupees(3000), fun: rupees(1000) } };
  it('shows each category, the unallocated amount and what is outside the budget', () => {
    const p = budgetProgress(b, { food: rupees(1500), fun: rupees(1200), rent: rupees(500) });
    expect(p.rows.find((r) => r.categoryId === 'fun')).toMatchObject({ over: true, percent: 120, remaining: -rupees(200) });
    expect(p.rows.find((r) => r.categoryId === 'food')?.percent).toBe(50);
    expect(p.unallocated).toBe(rupees(6000));
    expect(p.unbudgetedSpent).toBe(rupees(500));
    expect(p.spentTotal).toBe(rupees(3200));
  });
  it('only raises a breach at 100% or more', () => {
    expect(budgetBreaches(budgetProgress(b, { food: rupees(2999) }))).toEqual([]);
    expect(budgetBreaches(budgetProgress(b, { food: rupees(3000) }))).toHaveLength(1);
    expect(budgetBreaches(budgetProgress(b, { food: rupees(10000) })).some((x) => x.categoryId === null)).toBe(true);
  });
  it('works with no overall figure and with no budget at all', () => {
    expect(budgetProgress({ total: null, allocations: { food: rupees(100) } }, { food: rupees(50) }).percent).toBe(50);
    expect(budgetProgress(undefined, { food: 5 }).rows).toEqual([]);
  });
  it('copies the previous month without sharing its object', () => {
    const prev = { id: 'b', month: '2026-11', allocations: { food: 1 }, total: 5, createdAt: 1, updatedAt: 1 } as Budget;
    const c = copyBudgetFrom(prev);
    c.allocations.food = 2;
    expect(prev.allocations.food).toBe(1);
  });
});

describe('refunds', () => {
  const expense = tx({ type: 'expense', title: 'Shoes', categoryId: 'shop', pool: 'bank' }, 3000);
  const refund = (r: number) => tx({ type: 'refund', linkedId: expense.id }, r);
  it('allows partial refunds up to the original amount', () => {
    expect(refundableAmount(expense, [expense, refund(1000)])).toBe(rupees(2000));
    expect(refundProblem(expense, [expense, refund(1000)], rupees(2500))).toMatch(/more than/);
    expect(refundProblem(expense, [expense, refund(3000)], rupees(1))).toMatch(/already been refunded/);
    expect(refundProblem(expense, [expense], rupees(3000))).toBeNull();
  });
  it('editing a refund does not count against itself', () => {
    const r = refund(1000);
    expect(refundProblem(expense, [expense, r], rupees(3000), r.id)).toBeNull();
  });
  it('deleted refunds are ignored', () => {
    expect(refundableAmount(expense, [expense, { ...refund(1000), deletedAt: 1 }])).toBe(rupees(3000));
  });
  it('the draft points at the expense and goes back where the money came from', () => {
    const d = refundDraft({ ...expense, paymentMethod: 'credit_card', liabilityId: 'credit_card' }, rupees(500), '2026-12-02', '10:00');
    expect(d).toMatchObject({ linkedId: expense.id, categoryId: 'shop', liabilityId: 'credit_card', paymentMethod: 'credit_card' });
  });
});

describe('recurring', () => {
  const t: RecurringTemplate = { id: 'r1', flow: 'expense', title: 'Broadband', amount: rupees(799), frequency: 'monthly', nextDue: '2026-10-31', anchorDay: 31, status: 'active', createdAt: 1, updatedAt: 1 };
  it('keeps the anchor day where the month allows', () => {
    expect(dateInMonth('2026-02', 31)).toBe('2026-02-28');
    expect(nextOccurrence('2026-10-31', 'monthly', 31)).toBe('2026-11-30');
    expect(nextOccurrence('2026-11-30', 'monthly', 31)).toBe('2026-12-31');
    expect(nextOccurrence('2026-12-01', 'weekly', 1)).toBe('2026-12-08');
    expect(nextOccurrence('2026-12-15', 'quarterly', 15)).toBe('2027-03-15');
    expect(nextOccurrence('2028-02-29', 'yearly', 29)).toBe('2029-02-28');
  });
  it('catches up on everything missed, once each, and moves nextDue past today', () => {
    const r = dueDates(t, '2026-12-02');
    expect(r.dates).toEqual(['2026-10-31', '2026-11-30']);
    expect(r.nextDue).toBe('2026-12-31');
    expect(buildOccurrence(t, '2026-10-31').id).toBe(occurrenceId('r1', '2026-10-31'));
  });
  it('stops at the end date and for paused templates', () => {
    expect(dueDates({ ...t, endDate: '2026-11-15' }, '2026-12-02')).toMatchObject({ dates: ['2026-10-31'], completed: true });
    expect(dueDates({ ...t, status: 'paused' }, '2026-12-02').dates).toEqual([]);
  });
  it('caps a very old template', () => {
    expect(dueDates({ ...t, nextDue: '2000-01-01', anchorDay: 1 }, '2026-12-02').dates.length).toBe(24);
  });
  it('expenses wait for confirmation unless set to record automatically; income always waits', () => {
    expect(buildOccurrence(t, '2026-10-31').status).toBe('pending');
    expect(buildOccurrence({ ...t, autoRecord: true }, '2026-10-31').status).toBe('posted');
    expect(buildOccurrence({ ...t, flow: 'income', autoRecord: true }, '2026-10-31')).toMatchObject({ type: 'income', status: 'pending' });
    expect(buildOccurrence({ ...t, flow: 'investment', investmentId: 'a' }, '2026-10-31').type).toBe('investment_contribution');
  });
});

describe('planner', () => {
  const goal: PlannerItem = { id: 'g', kind: 'goal', title: 'Fund', status: 'in_progress', targetAmount: rupees(10000), targetDate: '2027-06-01', manualProgress: rupees(2000), createdAt: 1, updatedAt: 1 };
  it('goal progress adds linked contributions to the entered amount', () => {
    const p = goalProgress(goal, [tx({ type: 'transfer', goalId: 'g' }, 1000), tx({ type: 'transfer', goalId: 'other' }, 9999), { ...tx({ type: 'transfer', goalId: 'g' }, 500), deletedAt: 1 }], '2026-12-02');
    expect(p).toMatchObject({ saved: rupees(3000), remaining: rupees(7000), percent: 30, reached: false });
    expect(p.perMonthNeeded).toBeGreaterThan(0);
  });
  it('a purchase becomes exactly one expense with a derived id and keeps its estimate', () => {
    const item: PlannerItem = { id: 'p', kind: 'purchase', title: 'Headphones', status: 'open', estimate: rupees(8500), categoryId: 'shop', createdAt: 1, updatedAt: 1 };
    const d = purchaseDraft(item, rupees(7999), '2026-12-02', '10:00');
    expect(d).toMatchObject({ id: plannedExpenseId('p'), amount: rupees(7999), plannerId: 'p', detail: { estimated: rupees(8500) } });
  });
  it('orders open items by date and pushes closed ones down; knows what is overdue', () => {
    const mk = (id: string, status: PlannerItem['status'], dueDate?: string): PlannerItem => ({ id, kind: 'task', title: id, status, dueDate, createdAt: 1, updatedAt: 1 });
    const sorted = sortPlanner([mk('done', 'done', '2026-01-01'), mk('none', 'open'), mk('soon', 'open', '2026-12-05')]);
    expect(sorted.map((i) => i.id)).toEqual(['soon', 'none', 'done']);
    expect(isOverdue(mk('x', 'open', '2026-12-01'), '2026-12-02')).toBe(true);
    expect(isOverdue(mk('x', 'done', '2026-12-01'), '2026-12-02')).toBe(false);
  });
});

describe('no-spend days', () => {
  const spend = (date: string, rs = 100) => tx({ type: 'expense', date }, rs);
  it('counts finished days without an expense, but not today or days before tracking', () => {
    const days = noSpendDays([spend('2026-12-01')], [], '2026-11-28', '2026-12-02', '2026-12-02', '2026-11-29');
    expect([...days].sort()).toEqual(['2026-11-29', '2026-11-30']);
  });
  it('transfers and investments are not spending', () => {
    const days = noSpendDays([tx({ type: 'transfer', date: '2026-12-01', pool: 'bank', toPool: 'cash' }, 500)], [], '2026-12-01', '2026-12-01', '2026-12-02', '2026-09-01');
    expect(days.has('2026-12-01')).toBe(true);
  });
  it('the person can override detection either way', () => {
    const flag = (date: string, kind: 'spend' | 'no_spend') => ({ id: `d${date}`, date, kind, createdAt: 1, updatedAt: 1 });
    const days = noSpendDays([spend('2026-12-01')], [flag('2026-12-01', 'no_spend'), flag('2026-11-30', 'spend')], '2026-11-30', '2026-12-01', '2026-12-02', '2026-09-01');
    expect([...days]).toEqual(['2026-12-01']);
  });
  it('finds streaks of three or more, the current one, and the longest', () => {
    const days = new Set(['2026-11-10', '2026-11-11', '2026-11-20', '2026-11-21', '2026-11-22', '2026-11-23', '2026-11-30', '2026-12-01']);
    const s = streaks(days, '2026-12-02');
    expect(s.runs).toEqual([{ from: '2026-11-20', to: '2026-11-23', length: 4 }]);
    expect(s.longest).toBe(4);
    expect(s.current).toBe(2);
    expect(streakDates(s.runs).size).toBe(4);
  });
});

describe('reflections and notices', () => {
  const settings = { id: 'app', trackingStart: '2026-09-01', openingPreviousSavings: 0, createdAt: 1, updatedAt: 1 } as Settings;
  it('asks a month later, on the same day or the last day of a short month', () => {
    expect(reflectionDate('2026-10-15')).toBe('2026-11-15');
    expect(reflectionDate('2026-01-31')).toBe('2026-02-28');
  });
  it('asks only for large, old, unanswered expenses', () => {
    const big = tx({ type: 'expense', date: '2026-10-30' }, 5000);
    const txs = [big, tx({ type: 'expense', date: '2026-10-30' }, 500), tx({ type: 'expense', date: '2026-11-25' }, 5000), tx({ type: 'expense', date: '2026-10-30', reflection: 'worth_it' }, 5000)];
    expect(dueReflections(txs, settings, '2026-12-02').map((t) => t.id)).toEqual([big.id]);
    expect(dueReflections(txs, { ...settings, reflectionThreshold: rupees(6000) }, '2026-12-02')).toEqual([]);
  });
  it('raises a budget notice at 100% and honours dismissal, snooze and preferences', () => {
    const txs = [tx({ type: 'expense', date: '2026-12-01', categoryId: 'food', pool: 'bank' }, 3000)];
    const base = {
      ledger: buildLedger(txs),
      txs,
      budgets: [{ id: 'budget_2026-12', month: '2026-12', total: null, allocations: { food: rupees(3000) }, createdAt: 1, updatedAt: 1 }] as Budget[],
      categories: [{ id: 'food', name: 'Food', kind: 'expense' as const, color: '#fff', icon: 'x', sort: 1, createdAt: 1, updatedAt: 1 }],
      settings,
      states: [],
      today: '2026-12-02',
      now: 1000,
      money: (p: number) => `₹${p / 100}`,
    };
    const first = deriveNotices(base);
    expect(first).toHaveLength(1);
    expect(first[0].key).toBe('budget:2026-12:food');
    const key = first[0].key;
    expect(deriveNotices({ ...base, states: [{ id: 'n', key, state: 'dismissed', createdAt: 1, updatedAt: 1 }] })).toEqual([]);
    expect(deriveNotices({ ...base, states: [{ id: 'n', key, state: 'snoozed', until: 5000, createdAt: 1, updatedAt: 1 }] })).toEqual([]);
    expect(deriveNotices({ ...base, now: 9000, states: [{ id: 'n', key, state: 'snoozed', until: 5000, createdAt: 1, updatedAt: 1 }] })).toHaveLength(1);
    expect(deriveNotices({ ...base, settings: { ...settings, notifyBudget: false } })).toEqual([]);
  });
});
