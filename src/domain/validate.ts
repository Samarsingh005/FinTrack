import { isValidDate, isValidMonthKey, isValidTime } from './dates';
import { isPaise } from './money';
import type { Transaction } from './types';

export interface FieldIssue {
  field: string;
  message: string;
}

/**
 * Only values that are *wrong* are errors. A record that is merely incomplete
 * (no amount, no category, no title) is allowed and handled by `exclusionReason`.
 */
export function validateTransaction(tx: Partial<Transaction> & { type: Transaction['type'] }): FieldIssue[] {
  const issues: FieldIssue[] = [];

  if (tx.date !== undefined && !isValidDate(tx.date)) {
    issues.push({ field: 'date', message: 'Use a real calendar date.' });
  }
  if (tx.time !== undefined && !isValidTime(tx.time)) {
    issues.push({ field: 'time', message: 'Use a time like 14:30.' });
  }
  if (tx.salaryMonth !== undefined && !isValidMonthKey(tx.salaryMonth)) {
    issues.push({ field: 'salaryMonth', message: 'Use a month like 2026-12.' });
  }

  if (tx.amount !== undefined && tx.amount !== null) {
    if (!isPaise(tx.amount)) {
      issues.push({ field: 'amount', message: 'Enter an amount like 1,250 or 99.50.' });
    } else if (tx.type !== 'adjustment' && tx.amount < 0) {
      issues.push({ field: 'amount', message: 'Amounts can’t be negative. Pick the right type instead.' });
    }
  }

  // A correction to a balance must say why. The reason and every later edit stay in the history.
  if (tx.type === 'adjustment' && isPaise(tx.amount) && tx.amount !== 0 && !(tx.description ?? '').trim()) {
    issues.push({ field: 'description', message: 'Say why the balance is being adjusted.' });
  }

  if (tx.type === 'transfer' && tx.pool && tx.toPool && tx.pool === tx.toPool) {
    issues.push({ field: 'toPool', message: 'Pick two different pools.' });
  }

  if (tx.splits && tx.splits.length > 0 && isPaise(tx.amount)) {
    const total = tx.splits.reduce((sum, s) => sum + s.amount, 0);
    if (tx.splits.some((s) => !isPaise(s.amount) || s.amount <= 0)) {
      issues.push({ field: 'splits', message: 'Each category amount must be above zero.' });
    } else if (total !== tx.amount) {
      issues.push({ field: 'splits', message: 'Category amounts must add up to the total.' });
    }
  }

  return issues;
}

export class ValidationError extends Error {
  constructor(public readonly issues: FieldIssue[]) {
    super(issues.map((i) => i.message).join(' '));
    this.name = 'ValidationError';
  }
}
