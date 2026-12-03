import { SALARY_CATEGORY_ID } from './categories';
import { addMonths, monthKeyOf, monthsBetween } from './dates';
import { exclusionReason } from './ledger';
import type { Paise } from './money';
import type { Transaction } from './types';

export interface SalaryMonth {
  month: string;
  /** Salary credits that belong to this month (see `salaryMonth` on the credit). */
  received: Paise;
  /** Consumption expenses (net of refunds) funded from Current Salary, by expense date. */
  spent: Paise;
  /** Investment contributions funded from Current Salary, by contribution date. */
  invested: Paise;
  /** received − spent − invested. An allocation figure, not a bank balance. */
  remaining: Paise;
}

const empty = (month: string): SalaryMonth => ({ month, received: 0, spent: 0, invested: 0, remaining: 0 });

/** Salary allocation for every calendar month from `fromMonth` to `toMonth`, computed in one pass. */
export function salaryMonths(txs: Iterable<Transaction>, fromMonth: string, toMonth: string): Map<string, SalaryMonth> {
  const map = new Map<string, SalaryMonth>();
  for (const m of monthsBetween(fromMonth, toMonth)) map.set(m, empty(m));

  for (const tx of txs) {
    if (exclusionReason(tx) !== null) continue;
    const amount = tx.amount as Paise;

    if (tx.type === 'income' && tx.categoryId === SALARY_CATEGORY_ID) {
      const row = map.get(tx.salaryMonth ?? monthKeyOf(tx.date));
      if (row) row.received += amount;
      continue;
    }
    if (tx.fundingSource !== 'current_salary') continue;
    const row = map.get(monthKeyOf(tx.date));
    if (!row) continue;
    if (tx.type === 'expense') row.spent += amount;
    else if (tx.type === 'refund') row.spent -= amount;
    else if (tx.type === 'investment_contribution') row.invested += amount;
  }

  for (const row of map.values()) row.remaining = row.received - row.spent - row.invested;
  return map;
}

export function salaryForMonth(txs: Iterable<Transaction>, month: string): SalaryMonth {
  return salaryMonths(txs, month, month).get(month)!;
}

export interface SalaryPolicy {
  trackingStart: string;
  openingPreviousSavings: Paise;
}

/**
 * Previous Savings available during `month`.
 *
 * Month-end close is derived rather than performed: whatever salary was left over in each
 * earlier month (since tracking began) rolls into Previous Savings, and spending funded from
 * Previous Savings draws it down. A month where more salary was spent than received carries
 * a negative remainder, which correctly eats into Previous Savings. Because nothing is
 * moved or stored, back-dated entries and edits can never leave a stale balance behind.
 */
export function previousSavingsAt(txs: Iterable<Transaction>, month: string, policy: SalaryPolicy): Paise {
  const list = Array.from(txs);
  const startMonth = monthKeyOf(policy.trackingStart);
  let balance = policy.openingPreviousSavings;

  if (month > startMonth) {
    const rows = salaryMonths(list, startMonth, addMonths(month, -1));
    for (const row of rows.values()) balance += row.remaining;
  }

  for (const tx of list) {
    if (tx.fundingSource !== 'previous_savings' || exclusionReason(tx) !== null) continue;
    if (tx.date < policy.trackingStart || monthKeyOf(tx.date) > month) continue;
    const amount = tx.amount as Paise;
    if (tx.type === 'expense' || tx.type === 'investment_contribution') balance -= amount;
    else if (tx.type === 'refund') balance += amount;
  }
  return balance;
}
