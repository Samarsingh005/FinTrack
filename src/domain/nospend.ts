import { addDays } from './dates';
import type { DayFlag, Transaction } from './types';

/** Days on which at least one counted expense was recorded. Transfers, investments and repayments are not spending. */
export function spendDates(txs: Iterable<Transaction>): Set<string> {
  const out = new Set<string>();
  for (const t of txs) {
    if (t.type === 'expense' && !t.deletedAt && t.status === 'posted' && typeof t.amount === 'number' && t.amount > 0) out.add(t.date);
  }
  return out;
}

/**
 * A day is a no-spend day when it is over and nothing was spent, unless the person says otherwise:
 * "I did spend" removes it, "no spend" confirms it (even if a stray entry exists).
 * Today never counts until it is over, and days before tracking started are unknown, not empty.
 */
export function noSpendDays(txs: Iterable<Transaction>, flags: Iterable<DayFlag>, from: string, to: string, today: string, trackingStart: string): Set<string> {
  const spent = spendDates(txs);
  const said = new Map<string, DayFlag['kind']>();
  for (const f of flags) if (!f.deletedAt) said.set(f.date, f.kind);
  const out = new Set<string>();
  const first = from < trackingStart ? trackingStart : from;
  for (let d = first; d <= to; d = addDays(d, 1)) {
    if (d >= today) break;
    const flag = said.get(d);
    if (flag === 'spend') continue;
    if (flag === 'no_spend' || !spent.has(d)) out.add(d);
  }
  return out;
}

export const MIN_STREAK = 3;

export interface Streaks {
  /** Run of no-spend days ending yesterday (0 if yesterday had spending). */
  current: number;
  longest: number;
  /** Every run of MIN_STREAK days or more, as inclusive date ranges. */
  runs: { from: string; to: string; length: number }[];
  total: number;
}

export function streaks(days: Set<string>, today: string): Streaks {
  const sorted = [...days].sort();
  const runs: Streaks['runs'] = [];
  let start = '';
  let prev = '';
  let length = 0;
  const flush = () => {
    if (length >= MIN_STREAK) runs.push({ from: start, to: prev, length });
  };
  for (const d of sorted) {
    if (prev && addDays(prev, 1) === d) length += 1;
    else {
      flush();
      start = d;
      length = 1;
    }
    prev = d;
  }
  if (sorted.length) flush();

  let current = 0;
  for (let d = addDays(today, -1); days.has(d); d = addDays(d, -1)) current += 1;
  const longest = allRunLengths(sorted).reduce((a, b) => Math.max(a, b), 0);
  return { current, longest, runs, total: sorted.length };
}

function allRunLengths(sorted: string[]): number[] {
  const lengths: number[] = [];
  let length = 0;
  let prev = '';
  for (const d of sorted) {
    length = prev && addDays(prev, 1) === d ? length + 1 : 1;
    lengths.push(length);
    prev = d;
  }
  return lengths;
}

/** The set of dates that belong to a highlighted run, for the gold marker. */
export function streakDates(runs: Streaks['runs']): Set<string> {
  const out = new Set<string>();
  for (const r of runs) for (let d = r.from; d <= r.to; d = addDays(d, 1)) out.add(d);
  return out;
}
