import type { Transaction } from '../domain/types';

let counter = 0;

/** Build a posted transaction for tests. Amounts are given in rupees for readability. */
export function tx(overrides: Partial<Transaction> & { type: Transaction['type'] }, rupees?: number | null): Transaction {
  counter += 1;
  return {
    id: `t${counter}`,
    createdAt: 1,
    updatedAt: 1,
    date: '2026-12-01',
    time: '12:00',
    status: 'posted',
    amount: rupees === undefined ? (overrides.amount ?? null) : rupees === null ? null : Math.round(rupees * 100),
    ...overrides,
  } as Transaction;
}

export const rupees = (n: number): number => Math.round(n * 100);
