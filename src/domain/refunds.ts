import type { Paise } from './money';
import type { Transaction } from './types';

/** Refunds that point at an expense and count (posted, not deleted). */
export function refundsFor(expenseId: string, txs: Iterable<Transaction>): Transaction[] {
  const out: Transaction[] = [];
  for (const t of txs) if (t.type === 'refund' && t.linkedId === expenseId && !t.deletedAt && t.status === 'posted') out.push(t);
  return out;
}

export const refundedAmount = (expenseId: string, txs: Iterable<Transaction>): Paise =>
  refundsFor(expenseId, txs).reduce((sum, t) => sum + (t.amount ?? 0), 0);

/** What can still be refunded against an expense. Partial refunds are allowed, so this can be less than the amount. */
export function refundableAmount(expense: Transaction, txs: Iterable<Transaction>, ignoreRefundId?: string): Paise {
  if (typeof expense.amount !== 'number') return 0;
  const already = refundsFor(expense.id, txs)
    .filter((r) => r.id !== ignoreRefundId)
    .reduce((sum, t) => sum + (t.amount ?? 0), 0);
  return Math.max(0, expense.amount - already);
}

/** Null when the refund is fine, otherwise a sentence for the person. */
export function refundProblem(expense: Transaction, txs: Iterable<Transaction>, amount: Paise | null, ignoreRefundId?: string): string | null {
  if (expense.type !== 'expense') return 'Only an expense can be refunded.';
  if (amount === null || amount <= 0) return 'Enter the amount that came back.';
  const left = refundableAmount(expense, txs, ignoreRefundId);
  if (amount > left) return left === 0 ? 'This expense has already been refunded in full.' : 'That is more than what is left to refund.';
  return null;
}

/** A prefilled refund. It goes where the money first came from: the card's debt, or the same pool. */
export function refundDraft(expense: Transaction, amount: Paise, date: string, time: string) {
  const split = expense.splits && expense.splits.length > 0 ? [...expense.splits].sort((a, b) => b.amount - a.amount)[0] : null;
  return {
    type: 'refund' as const,
    title: `Refund: ${expense.title || 'expense'}`,
    amount,
    date,
    time,
    categoryId: split?.categoryId ?? expense.categoryId,
    paymentMethod: expense.paymentMethod,
    pool: expense.pool,
    liabilityId: expense.liabilityId,
    linkedId: expense.id,
  };
}
