import { localDateOf, localTimeOf } from './dates';
import type { Transaction, TxType } from './types';

/** What a form hands over when saving. Everything but the type is optional. */
export type TransactionInput = Partial<Omit<Transaction, 'createdAt' | 'updatedAt'>> & { type: TxType };

export type TransactionDraft = Omit<TransactionInput, 'id' | 'deletedAt'>;

/**
 * Duplicate = a prefilled, *unsaved* form. It carries the content of the original but no id,
 * and the date and time reset to now. A new record (with a new id) exists only after Save.
 */
export function makeDuplicateDraft(tx: Transaction, now: number, tz: string): TransactionDraft {
  const { id: _id, createdAt: _c, updatedAt: _u, deletedAt: _d, ...content } = tx;
  void _id;
  void _c;
  void _u;
  void _d;
  return {
    ...content,
    date: localDateOf(now, tz),
    time: localTimeOf(now, tz),
    status: 'posted',
    salaryMonth: undefined,
    splits: tx.splits ? tx.splits.map((s) => ({ ...s })) : undefined,
    detail: tx.detail ? { ...tx.detail } : undefined,
  };
}

export const isDeleted = (tx: Transaction): boolean => Boolean(tx.deletedAt);
