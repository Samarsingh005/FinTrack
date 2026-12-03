import { addDays, dateLabel, monthKeyOf, weekdayShort } from '../../domain/dates';
import { noSpendDays, spendDates, streakDates, streaks } from '../../domain/nospend';
import type { DayFlag, Transaction } from '../../domain/types';

export type CellState = 'streak' | 'quiet' | 'spent' | 'before' | 'today';

export interface StripCell {
  date: string;
  state: CellState;
  label: string;
  /** Only finished days on or after the tracking start can be changed by hand. */
  tappable: boolean;
}

export interface NoSpendModel {
  cells: StripCell[];
  current: number;
  longest: number;
  monthCount: number;
  /** Whether anything has been spent today so far. */
  todaySpent: boolean;
  quiet: Set<string>;
}

export function buildNoSpend(input: { txs: Transaction[]; flags: DayFlag[]; today: string; trackingStart: string; days?: number }): NoSpendModel {
  const { txs, flags, today, trackingStart } = input;
  const days = input.days ?? 30;
  const quiet = noSpendDays(txs, flags, trackingStart, today, today, trackingStart);
  const run = streaks(quiet, today);
  const gold = streakDates(run.runs);
  const spent = spendDates(txs);

  const cells: StripCell[] = [];
  for (let i = days - 1; i >= 0; i -= 1) {
    const date = addDays(today, -i);
    const name = `${weekdayShort(date)} ${dateLabel(date)}`;
    let state: CellState;
    let label: string;
    if (date === today) {
      state = 'today';
      label = `${name}: today, ${spent.has(date) ? 'spending recorded so far' : 'nothing spent yet'}`;
    } else if (date < trackingStart) {
      state = 'before';
      label = `${name}: before tracking began`;
    } else if (gold.has(date)) {
      state = 'streak';
      label = `${name}: no spending, part of a run of 3 or more days`;
    } else if (quiet.has(date)) {
      state = 'quiet';
      label = `${name}: no spending`;
    } else {
      state = 'spent';
      label = `${name}: spending recorded`;
    }
    cells.push({ date, state, label, tappable: state !== 'today' && state !== 'before' });
  }

  const month = monthKeyOf(today);
  return {
    cells,
    current: run.current,
    longest: run.longest,
    monthCount: [...quiet].filter((d) => monthKeyOf(d) === month).length,
    todaySpent: spent.has(today),
    quiet,
  };
}
