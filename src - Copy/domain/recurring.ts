import { addDays, addMonths, daysInMonth, monthKeyOf } from './dates';
import type { Frequency, RecurringTemplate, Transaction } from './types';
import type { TransactionInput } from './transactions';

export const MAX_CATCH_UP = 24;

/** The same day in another month, clamped: a "31st" template falls on the 30th (or 28th) where it must. */
export function dateInMonth(month: string, day: number): string {
  const [y, m] = month.split('-').map(Number);
  return `${month}-${String(Math.min(day, daysInMonth(y, m))).padStart(2, '0')}`;
}

export function nextOccurrence(due: string, frequency: Frequency, anchorDay: number): string {
  if (frequency === 'weekly') return addDays(due, 7);
  const step = frequency === 'monthly' ? 1 : frequency === 'quarterly' ? 3 : 12;
  return dateInMonth(addMonths(monthKeyOf(due), step), anchorDay);
}

/** Stable id, so generating the same occurrence twice (two devices, a retry) can never create two. */
export const occurrenceId = (templateId: string, due: string): string => `rec_${templateId}_${due}`;

/** Every date the template is due on or before `today`, oldest first. Capped, so a template left for years can't flood the list. */
export function dueDates(template: RecurringTemplate, today: string): { dates: string[]; nextDue: string; completed: boolean } {
  const dates: string[] = [];
  let next = template.nextDue;
  let completed = false;
  if (template.status !== 'active') return { dates, nextDue: next, completed };
  while (next <= today && dates.length < MAX_CATCH_UP) {
    if (template.endDate && next > template.endDate) {
      completed = true;
      break;
    }
    dates.push(next);
    next = nextOccurrence(next, template.frequency, template.anchorDay);
  }
  if (template.endDate && next > template.endDate) completed = true;
  return { dates, nextDue: next, completed };
}

/** The pending record that stands for one occurrence. Expenses may auto-record; income and investments always wait for confirmation. */
export function buildOccurrence(template: RecurringTemplate, due: string): TransactionInput & { id: string } {
  const auto = template.flow === 'expense' && template.autoRecord === true && typeof template.amount === 'number' && template.amount > 0;
  const type = template.flow === 'income' ? 'income' : template.flow === 'investment' ? 'investment_contribution' : 'expense';
  return {
    id: occurrenceId(template.id, due),
    type,
    title: template.title,
    amount: template.amount ?? null,
    date: due,
    time: '09:00',
    categoryId: template.categoryId,
    paymentMethod: template.paymentMethod,
    fundingSource: template.fundingSource,
    description: template.description,
    investmentId: template.investmentId,
    incomeSource: template.incomeSource,
    recurringId: template.id,
    dueDate: due,
    status: auto ? 'posted' : 'pending',
  };
}

export const isOccurrence = (t: Transaction): boolean => Boolean(t.recurringId && t.dueDate);

export const FREQUENCY_DAYS: Record<Frequency, number> = { weekly: 7, monthly: 30, quarterly: 91, yearly: 365 };
