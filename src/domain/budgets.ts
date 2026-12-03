import { addMonths } from './dates';
import type { Paise } from './money';
import type { Budget } from './types';

export interface BudgetRow {
  categoryId: string;
  allocated: Paise;
  spent: Paise;
  /** Negative when over. */
  remaining: Paise;
  /** Percent of the allocation used, rounded down. */
  percent: number;
  over: boolean;
}

export interface BudgetProgress {
  rows: BudgetRow[];
  /** Spending in categories that have no allocation. */
  unbudgetedSpent: Paise;
  allocatedTotal: Paise;
  /** The overall figure, when one was set. */
  total: Paise | null;
  /** Overall figure minus what is allocated to categories. Null without an overall figure. */
  unallocated: Paise | null;
  spentTotal: Paise;
  /** Share of the overall figure spent (or of the allocated total when there is none). */
  percent: number | null;
  overTotal: boolean;
}

const pct = (spent: Paise, of: Paise): number => (of > 0 ? Math.floor((spent * 100) / of) : spent > 0 ? 100 : 0);

export function budgetProgress(budget: Pick<Budget, 'total' | 'allocations'> | undefined, spentByCategory: Record<string, Paise>): BudgetProgress {
  const allocations = budget?.allocations ?? {};
  const rows: BudgetRow[] = Object.entries(allocations)
    .filter(([, amount]) => amount > 0)
    .map(([categoryId, allocated]) => {
      const spent = Math.max(0, spentByCategory[categoryId] ?? 0);
      return { categoryId, allocated, spent, remaining: allocated - spent, percent: pct(spent, allocated), over: spent > allocated };
    })
    .sort((a, b) => b.percent - a.percent || b.spent - a.spent);

  const allocatedTotal = rows.reduce((sum, r) => sum + r.allocated, 0);
  const spentTotal = Object.values(spentByCategory).reduce((sum, v) => sum + Math.max(0, v), 0);
  const budgeted = new Set(rows.map((r) => r.categoryId));
  const unbudgetedSpent = Object.entries(spentByCategory).reduce((sum, [id, v]) => (budgeted.has(id) ? sum : sum + Math.max(0, v)), 0);
  const total = budget?.total ?? null;
  const basis = total ?? (allocatedTotal > 0 ? allocatedTotal : null);
  return {
    rows,
    unbudgetedSpent,
    allocatedTotal,
    total,
    unallocated: total === null ? null : total - allocatedTotal,
    spentTotal,
    percent: basis === null ? null : pct(spentTotal, basis),
    overTotal: basis !== null && spentTotal > basis,
  };
}

/** Anything over an allocation, or over the overall figure, is worth telling the person about once it reaches 100%. */
export function budgetBreaches(progress: BudgetProgress): { categoryId: string | null; spent: Paise; limit: Paise }[] {
  const out: { categoryId: string | null; spent: Paise; limit: Paise }[] = [];
  for (const r of progress.rows) if (r.spent >= r.allocated && r.allocated > 0) out.push({ categoryId: r.categoryId, spent: r.spent, limit: r.allocated });
  const limit = progress.total ?? null;
  if (limit !== null && limit > 0 && progress.spentTotal >= limit) out.push({ categoryId: null, spent: progress.spentTotal, limit });
  return out;
}

export const budgetId = (month: string): string => `budget_${month}`;

/** The previous month's figures as a starting point for a month that has no budget yet. */
export function copyBudgetFrom(previous: Budget | undefined): { total: Paise | null; allocations: Record<string, Paise> } {
  return { total: previous?.total ?? null, allocations: { ...(previous?.allocations ?? {}) } };
}

export const previousMonth = (month: string): string => addMonths(month, -1);
