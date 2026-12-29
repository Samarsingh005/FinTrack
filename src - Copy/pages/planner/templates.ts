import { nextOccurrence } from '../../domain/recurring';
import type { RecurringTemplate } from '../../domain/types';

/** The day of the month a template is anchored to, taken from its first due date. */
export const anchorDayOf = (date: string): number => Number(date.slice(8, 10));

/**
 * When a paused or ended template is switched back on, skip the dates that passed meanwhile,
 * so resuming never floods the list with items for the time it was off.
 */
export function resumeNextDue(template: Pick<RecurringTemplate, 'nextDue' | 'frequency' | 'anchorDay'>, today: string): string {
  let due = template.nextDue;
  for (let i = 0; due < today && i < 600; i += 1) due = nextOccurrence(due, template.frequency, template.anchorDay);
  return due;
}
