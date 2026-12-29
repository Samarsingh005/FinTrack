import { addDays, addMonths, monthKeyOf } from './dates';
import type { Paise } from './money';
import type { Settings, Transaction } from './types';
import { DEFAULT_REFLECTION_THRESHOLD } from './types';

export const reflectionThreshold = (settings: Pick<Settings, 'reflectionThreshold'> | undefined): Paise =>
  settings?.reflectionThreshold ?? DEFAULT_REFLECTION_THRESHOLD;

/** The date a purchase made on `date` is first asked about: one month later, on the same day (or the month's last day). */
export function reflectionDate(date: string): string {
  const month = addMonths(monthKeyOf(date), 1);
  const day = Number(date.slice(8, 10));
  const [y, m] = month.split('-').map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return `${month}-${String(Math.min(day, last)).padStart(2, '0')}`;
}

/** Expenses at or above the threshold, a month old, that nobody has reflected on yet. Oldest first. */
export function dueReflections(txs: Iterable<Transaction>, settings: Settings | undefined, today: string): Transaction[] {
  const threshold = reflectionThreshold(settings);
  const out: Transaction[] = [];
  for (const t of txs) {
    if (t.type !== 'expense' || t.deletedAt || t.status !== 'posted' || t.reflection) continue;
    if (typeof t.amount !== 'number' || t.amount < threshold) continue;
    if (reflectionDate(t.date) > today) continue;
    out.push(t);
  }
  return out.sort((a, b) => a.date.localeCompare(b.date) || a.time.localeCompare(b.time));
}

export interface ReflectionSummary {
  worthIt: { count: number; amount: Paise };
  regret: { count: number; amount: Paise };
  neutral: { count: number; amount: Paise };
}

export function reflectionSummary(txs: Iterable<Transaction>, from: string, to: string): ReflectionSummary {
  const s: ReflectionSummary = { worthIt: { count: 0, amount: 0 }, regret: { count: 0, amount: 0 }, neutral: { count: 0, amount: 0 } };
  for (const t of txs) {
    if (!t.reflection || t.deletedAt || t.status !== 'posted' || t.date < from || t.date > to) continue;
    const bucket = t.reflection === 'worth_it' ? s.worthIt : t.reflection === 'regret' ? s.regret : s.neutral;
    bucket.count += 1;
    bucket.amount += t.amount ?? 0;
  }
  return s;
}

export const snoozeUntil = (now: number, days: number): number => now + days * 86_400_000;
export const daysAgo = (today: string, days: number): string => addDays(today, -days);
