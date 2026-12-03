import { addDays, monthLabel } from '../../domain/dates';
import { topCategories, type MonthPoint } from '../../domain/reports';
import type { Paise } from '../../domain/money';

export const OTHER_ID = '__other';
export const OTHER_COLOR = '#4A525D';

export interface Slice {
  id: string;
  name: string;
  color: string;
  amount: Paise;
  /** Basis points of total spending (1% = 100). */
  bps: number;
}

/** Top categories plus one "Other" slice for the rest. Each category keeps its own colour everywhere. */
export function buildSlices(byCategory: Record<string, Paise>, limit: number, nameOf: (id: string) => string, colorOf: (id: string) => string): { slices: Slice[]; total: Paise } {
  const { top, other, total } = topCategories(byCategory, limit);
  const slices: Slice[] = top.map((t) => ({ id: t.categoryId, name: nameOf(t.categoryId), color: colorOf(t.categoryId), amount: t.amount, bps: t.bps }));
  if (other > 0) slices.push({ id: OTHER_ID, name: 'Other', color: OTHER_COLOR, amount: other, bps: total > 0 ? 10_000 - slices.reduce((s, x) => s + x.bps, 0) : 0 });
  return { slices, total };
}

export interface TrendPoint {
  /** 1-based day of the period. */
  day: number;
  date: string;
  current: Paise | null;
  previousDate: string | null;
  previous: Paise | null;
}

/** Lines the two periods up by day number, so "day 12" of each can be compared. */
export function buildTrend(current: { date: string; total: Paise }[], previous: { date: string; total: Paise }[], currentEnd: string): TrendPoint[] {
  const length = Math.max(current.length, previous.length);
  const out: TrendPoint[] = [];
  for (let i = 0; i < length; i += 1) {
    const c = current[i];
    const p = previous[i];
    out.push({
      day: i + 1,
      date: c?.date ?? (current.length ? addDays(current[0].date, i) : ''),
      current: c && c.date <= currentEnd ? c.total : null,
      previousDate: p?.date ?? null,
      previous: p?.total ?? null,
    });
  }
  return out;
}

/** At most the last 12 months, with short labels for the axis. */
export function monthBars(series: MonthPoint[]): (MonthPoint & { label: string })[] {
  return series.slice(-12).map((m) => ({ ...m, label: monthLabel(m.month, false).slice(0, 3) }));
}
