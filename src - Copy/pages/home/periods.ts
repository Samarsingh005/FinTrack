import { isValidDate, monthStart } from '../../domain/dates';
import { periodFor, type Period } from '../../domain/reports';

export type PeriodChoice = 'this_month' | 'last_month' | 'last_3_months' | 'financial_year' | 'custom';

export const PERIOD_OPTIONS: { id: PeriodChoice; label: string }[] = [
  { id: 'this_month', label: 'This month' },
  { id: 'last_month', label: 'Last month' },
  { id: 'last_3_months', label: 'Last 3 months' },
  { id: 'financial_year', label: 'Financial year' },
  { id: 'custom', label: 'Custom' },
];

export interface DateRange {
  from: string;
  to: string;
}

/** A usable range from whatever is typed: missing or invalid dates fall back, and reversed dates are swapped. */
export function normalizeRange(from: string, to: string, today: string): DateRange {
  const a = isValidDate(from) ? from : monthStart(today.slice(0, 7));
  const b = isValidDate(to) ? to : today;
  return a <= b ? { from: a, to: b } : { from: b, to: a };
}

export function resolvePeriod(choice: PeriodChoice, today: string, custom?: Partial<DateRange>): Period {
  if (choice === 'custom') {
    const r = normalizeRange(custom?.from ?? '', custom?.to ?? '', today);
    return periodFor('custom', today, r);
  }
  return periodFor(choice, today);
}

/** The last day worth drawing: a running total doesn't carry on into days that haven't happened. */
export const visibleEnd = (period: Period, today: string): string => (period.to > today ? today : period.from > today ? period.from : period.to);
