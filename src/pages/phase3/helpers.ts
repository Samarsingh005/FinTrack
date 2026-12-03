import type { Paise } from '../../domain/money';
import type { Liability, Transaction, TxType } from '../../domain/types';

/** Bar colour for a budget: calm until 90%, a warning colour from 90%, red once the limit is reached. */
export function budgetColor(percent: number): string {
  if (percent >= 100) return '#E16B72';
  if (percent >= 90) return '#D9A25E';
  return '#35C98A';
}

/** Bank money still free to spend while IPO applications hold some of it (can go negative if over-reserved). */
export const availableAfterReserved = (balance: Paise, reserved: Paise): Paise => balance - reserved;

/** What the adjustment would be if the person's actual balance replaces the tracked one. */
export const reconcileDifference = (tracked: Paise, actual: Paise): Paise => actual - tracked;

export function recentOfTypes(txs: Transaction[], types: TxType[], limit: number): Transaction[] {
  return txs
    .filter((t) => types.includes(t.type))
    .sort((a, b) => b.date.localeCompare(a.date) || b.time.localeCompare(a.time) || b.createdAt - a.createdAt)
    .slice(0, limit);
}

export interface DebtRow {
  liability: Liability;
  owed: Paise;
}

/** Open debts first (largest first), closed ones last. */
export function debtRows(liabilities: Liability[], balances: Record<string, Paise>): { open: DebtRow[]; closed: DebtRow[]; totalOwed: Paise } {
  const rows = liabilities.map((liability) => ({ liability, owed: balances[liability.id] ?? 0 }));
  const open = rows.filter((r) => !r.liability.closed).sort((a, b) => b.owed - a.owed || a.liability.name.localeCompare(b.liability.name));
  const closed = rows.filter((r) => r.liability.closed).sort((a, b) => a.liability.name.localeCompare(b.liability.name));
  return { open, closed, totalOwed: rows.reduce((sum, r) => sum + Math.max(0, r.owed), 0) };
}

/** A debt can be closed once nothing is owed on it. */
export const canCloseDebt = (owed: Paise): boolean => owed <= 0;

/** The refund amount to suggest: everything that can still come back. */
export const suggestedRefund = (refundable: Paise): Paise | null => (refundable > 0 ? refundable : null);

/** Months shown in the net worth history: up to twelve, but never before tracking began. */
export function historyStart(todayMonth: string, trackingMonth: string, addMonths: (m: string, d: number) => string): string {
  const back = addMonths(todayMonth, -11);
  return back < trackingMonth ? trackingMonth : back;
}
