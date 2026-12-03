import { addDays, monthEnd, monthStart } from './dates';
import type { Posted } from './ledger';
import type { Paise } from './money';
import type { Transaction } from './types';

export interface DayCell {
  date: string;
  inMonth: boolean;
}

/** Rows of seven days covering the month. Weeks start on Monday unless told otherwise. */
export function monthGrid(month: string, weekStartsOn: 0 | 1 = 1): DayCell[][] {
  const first = monthStart(month);
  const last = monthEnd(month);
  const [y, m, d] = first.split('-').map(Number);
  const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  const lead = (dow - weekStartsOn + 7) % 7;
  const weeks: DayCell[][] = [];
  let cursor = addDays(first, -lead);
  while (cursor <= last || weeks.length === 0 || weeks[weeks.length - 1].length < 7) {
    const week: DayCell[] = [];
    for (let i = 0; i < 7; i += 1) {
      week.push({ date: cursor, inMonth: cursor >= first && cursor <= last });
      cursor = addDays(cursor, 1);
    }
    weeks.push(week);
    if (cursor > last) break;
  }
  return weeks;
}

export const weekdayHeaders = (weekStartsOn: 0 | 1 = 1): string[] => {
  const all = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  return [...all.slice(weekStartsOn), ...all.slice(0, weekStartsOn)];
};

export interface DayAggregate {
  date: string;
  income: Paise;
  spent: Paise;
  invested: Paise;
  /** Entries that count on this day. */
  count: number;
  /** Entries still waiting for confirmation. */
  pending: number;
}

const blank = (date: string): DayAggregate => ({ date, income: 0, spent: 0, invested: 0, count: 0, pending: 0 });

/** What happened on each day, from the same postings every other figure uses. */
export function dayAggregates(ledger: Posted[], all: Transaction[], from: string, to: string): Map<string, DayAggregate> {
  const map = new Map<string, DayAggregate>();
  const day = (date: string) => {
    let a = map.get(date);
    if (!a) map.set(date, (a = blank(date)));
    return a;
  };
  for (const { tx, postings } of ledger) {
    if (tx.date < from || tx.date > to) continue;
    const a = day(tx.date);
    a.count += 1;
    if (tx.type === 'investment_contribution') a.invested += tx.amount as Paise;
    for (const p of postings) {
      if (p.kind === 'income') a.income -= p.amount;
      else if (p.kind === 'expense') a.spent += p.amount;
    }
  }
  for (const t of all) {
    if (t.deletedAt || t.status !== 'pending' || t.date < from || t.date > to) continue;
    day(t.date).pending += 1;
  }
  return map;
}

export interface Bars {
  income: number;
  spent: number;
}

/** Bar heights as 0–1 of the busiest day in the month, so a quiet month doesn't look like a loud one. */
export function barScale(aggs: Iterable<DayAggregate>): (a: DayAggregate | undefined) => Bars {
  let max = 0;
  for (const a of aggs) max = Math.max(max, a.income, a.spent);
  return (a) => (a && max > 0 ? { income: a.income / max, spent: a.spent / max } : { income: 0, spent: 0 });
}

/** The twelve months of a year, for the 3×4 month picker. */
export const yearMonths = (year: number): string[] => Array.from({ length: 12 }, (_, i) => `${year}-${String(i + 1).padStart(2, '0')}`);
