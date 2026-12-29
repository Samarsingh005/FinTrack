import { dateLabel } from '../../domain/dates';
import type { Paise } from '../../domain/money';
import { plannerDate, sortPlanner, type GoalProgress } from '../../domain/planner';
import type { PlannerItem, PlannerStatus } from '../../domain/types';

export type BoardColumn = 'open' | 'in_progress' | 'done';

export const BOARD_COLUMNS: { id: BoardColumn; label: string }[] = [
  { id: 'open', label: 'Open' },
  { id: 'in_progress', label: 'In progress' },
  { id: 'done', label: 'Done' },
];

export const columnOf = (item: PlannerItem): BoardColumn => (item.status === 'done' || item.status === 'purchased' ? 'done' : item.status === 'in_progress' ? 'in_progress' : 'open');

/** Items split into the three board columns, each in the usual planner order. */
export function boardColumns(items: PlannerItem[]): Record<BoardColumn, PlannerItem[]> {
  const out: Record<BoardColumn, PlannerItem[]> = { open: [], in_progress: [], done: [] };
  for (const item of sortPlanner(items)) out[columnOf(item)].push(item);
  return out;
}

/** Items grouped by the day they are placed on in the calendar. Undated items are left out. */
export function itemsByDate(items: PlannerItem[]): Map<string, PlannerItem[]> {
  const map = new Map<string, PlannerItem[]>();
  for (const item of sortPlanner(items)) {
    const date = plannerDate(item);
    if (!date) continue;
    map.set(date, [...(map.get(date) ?? []), item]);
  }
  return map;
}

export interface Move {
  label: string;
  to: PlannerStatus;
  /** A purchase is finished by recording what it cost, not by flipping a flag. */
  buy?: boolean;
}

/** The status changes offered on a card. A bought item stays bought: its expense already exists. */
export function statusMoves(item: PlannerItem): Move[] {
  if (item.status === 'purchased') return [];
  const finish: Move = item.kind === 'purchase' ? { label: 'Mark as bought', to: 'purchased', buy: true } : { label: 'Mark done', to: 'done' };
  if (item.status === 'open') return [{ label: 'Start', to: 'in_progress' }, finish];
  if (item.status === 'in_progress') return [{ label: 'Back to open', to: 'open' }, finish];
  return [{ label: 'Reopen', to: 'open' }];
}

export const isGoalKind = (item: PlannerItem): boolean => item.kind === 'goal' || item.kind === 'savings_plan';

/** One plain sentence about where a goal stands. */
export function goalLine(p: GoalProgress, targetDate: string | undefined, money: (v: Paise) => string): string {
  if (p.target <= 0) return `${money(p.saved)} saved so far.`;
  if (p.reached) return `Reached: ${money(p.saved)} saved.`;
  const base = `${money(p.remaining)} to go`;
  if (p.perMonthNeeded !== null && targetDate) return `${base}. About ${money(p.perMonthNeeded)} a month gets you there by ${dateLabel(targetDate)}.`;
  return `${base}.`;
}
