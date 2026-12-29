import { addDays } from './dates';
import type { Paise } from './money';
import type { PlannerItem, Transaction } from './types';
import type { TransactionInput } from './transactions';

/** One purchase can become at most one expense, so the id is derived from the plan. */
export const plannedExpenseId = (itemId: string): string => `planned_${itemId}`;

export function purchaseDraft(item: PlannerItem, actual: Paise | null, date: string, time: string): TransactionInput & { id: string } {
  return {
    id: plannedExpenseId(item.id),
    type: 'expense',
    title: item.title,
    amount: actual ?? item.estimate ?? null,
    date,
    time,
    categoryId: item.categoryId,
    plannerId: item.id,
    description: item.notes,
    detail: item.estimate !== undefined ? { estimated: item.estimate } : undefined,
    status: 'posted',
  };
}

export interface GoalProgress {
  saved: Paise;
  target: Paise;
  remaining: Paise;
  /** 0–100, rounded down, capped at 100. */
  percent: number;
  reached: boolean;
  /** Money still needed per month until the target date, when there is one. */
  perMonthNeeded: Paise | null;
}

/** Progress is what was entered by hand plus every contribution linked to the goal. */
export function goalProgress(item: PlannerItem, txs: Iterable<Transaction>, today: string): GoalProgress {
  let linked = 0;
  for (const t of txs) {
    if (t.goalId !== item.id || t.deletedAt || t.status !== 'posted' || typeof t.amount !== 'number') continue;
    linked += t.amount;
  }
  const saved = (item.manualProgress ?? 0) + linked;
  const target = item.targetAmount ?? 0;
  const remaining = Math.max(0, target - saved);
  let perMonthNeeded: Paise | null = null;
  if (item.targetDate && remaining > 0 && item.targetDate > today) {
    const days = Math.max(1, daysBetween(today, item.targetDate));
    perMonthNeeded = Math.ceil((remaining * 30) / days);
  }
  return { saved, target, remaining, percent: target > 0 ? Math.min(100, Math.floor((saved * 100) / target)) : 0, reached: target > 0 && saved >= target, perMonthNeeded };
}

export function daysBetween(from: string, to: string): number {
  const [fy, fm, fd] = from.split('-').map(Number);
  const [ty, tm, td] = to.split('-').map(Number);
  return Math.round((Date.UTC(ty, tm - 1, td) - Date.UTC(fy, fm - 1, fd)) / 86_400_000);
}

/** The date an item is placed on in the calendar view. */
export const plannerDate = (item: PlannerItem): string | undefined => item.dueDate ?? item.targetDate;

export const isOverdue = (item: PlannerItem, today: string): boolean => {
  const d = plannerDate(item);
  return Boolean(d && d < today && (item.status === 'open' || item.status === 'in_progress'));
};

export const isClosed = (item: PlannerItem): boolean => item.status === 'done' || item.status === 'purchased';

/** Open items first (soonest date first, undated last), then closed ones. */
export function sortPlanner(items: PlannerItem[]): PlannerItem[] {
  return [...items].sort((a, b) => {
    const ca = isClosed(a) ? 1 : 0;
    const cb = isClosed(b) ? 1 : 0;
    if (ca !== cb) return ca - cb;
    const da = plannerDate(a) ?? '9999-12-31';
    const db = plannerDate(b) ?? '9999-12-31';
    return da.localeCompare(db) || a.title.localeCompare(b.title);
  });
}

/** Items due within the next `days` days (inclusive of today), for a "coming up" strip. */
export const comingUp = (items: PlannerItem[], today: string, days: number): PlannerItem[] =>
  sortPlanner(items.filter((i) => !isClosed(i) && (plannerDate(i) ?? '') >= today && (plannerDate(i) ?? '') <= addDays(today, days)));
