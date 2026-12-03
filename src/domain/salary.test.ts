import { describe, expect, it } from 'vitest';
import { tx } from '../test/builders';
import { SALARY_CATEGORY_ID } from './categories';
import { buildLedger, summarizePeriod } from './ledger';
import { previousSavingsAt, salaryForMonth, salaryMonths } from './salary';

const salary = (rupees: number, date: string, salaryMonth?: string) =>
  tx({ type: 'income', categoryId: SALARY_CATEGORY_ID, date, salaryMonth }, rupees);
const spend = (rupees: number, date: string, fundingSource: 'current_salary' | 'previous_savings' | 'gift' = 'current_salary') =>
  tx({ type: 'expense', categoryId: 'cat_food', date, fundingSource }, rupees);

describe('salary remaining (AC-06)', () => {
  it('matches the spec example: 65,000 − 14,000 − 10,000 = 41,000', () => {
    const txs = [
      salary(65000, '2026-12-01'),
      spend(9000, '2026-12-03'),
      spend(5000, '2026-12-10'),
      tx({ type: 'investment_contribution', date: '2026-12-07', fundingSource: 'current_salary' }, 10000),
    ];
    const m = salaryForMonth(txs, '2026-12');
    expect(m.received).toBe(6500000);
    expect(m.spent).toBe(1400000);
    expect(m.invested).toBe(1000000);
    expect(m.remaining).toBe(4100000);
  });

  it('is only reduced by things funded from Current Salary', () => {
    const txs = [salary(10000, '2026-12-01'), spend(1000, '2026-12-02', 'previous_savings'), spend(500, '2026-12-03', 'gift'), spend(200, '2026-12-04')];
    expect(salaryForMonth(txs, '2026-12').remaining).toBe(980000 - 0);
  });

  it('is not changed by transfers or by spending with no funding source', () => {
    const txs = [
      salary(10000, '2026-12-01'),
      tx({ type: 'transfer', pool: 'bank', toPool: 'savings', fundingSource: 'current_salary', date: '2026-12-02' }, 4000),
      tx({ type: 'expense', date: '2026-12-02' }, 300),
    ];
    expect(salaryForMonth(txs, '2026-12').remaining).toBe(1000000);
  });

  it('resets with each calendar month', () => {
    const txs = [salary(65000, '2026-11-01'), spend(20000, '2026-11-10'), salary(65000, '2026-12-01')];
    expect(salaryForMonth(txs, '2026-11').remaining).toBe(4500000);
    expect(salaryForMonth(txs, '2026-12').remaining).toBe(6500000);
  });

  it('lets a credit that arrives early count toward the month it pays for', () => {
    const txs = [salary(65000, '2026-11-28', '2026-12')];
    expect(salaryForMonth(txs, '2026-11').received).toBe(0);
    expect(salaryForMonth(txs, '2026-12').received).toBe(6500000);
  });

  it('adds up several salary credits in one month', () => {
    const txs = [salary(40000, '2026-12-01'), salary(25000, '2026-12-15')];
    expect(salaryForMonth(txs, '2026-12').received).toBe(6500000);
  });

  it('gives a refund of a salary-funded expense back to the salary', () => {
    const txs = [
      salary(10000, '2026-12-01'),
      spend(1000, '2026-12-02'),
      tx({ type: 'refund', categoryId: 'cat_food', fundingSource: 'current_salary', date: '2026-12-05' }, 400),
    ];
    expect(salaryForMonth(txs, '2026-12').remaining).toBe(940000);
  });

  it('ignores incomplete records', () => {
    const txs = [salary(10000, '2026-12-01'), tx({ type: 'expense', fundingSource: 'current_salary', date: '2026-12-02' }, null)];
    expect(salaryForMonth(txs, '2026-12').remaining).toBe(1000000);
  });

  it('keeps every month in range, even empty ones', () => {
    const rows = salaryMonths([], '2026-09', '2026-12');
    expect([...rows.keys()]).toEqual(['2026-09', '2026-10', '2026-11', '2026-12']);
  });
});

describe('previous savings', () => {
  const policy = { trackingStart: '2026-09-01', openingPreviousSavings: 0 };

  it('receives the unspent salary of each earlier month, derived rather than moved', () => {
    const txs = [salary(65000, '2026-11-01'), spend(24000, '2026-11-12'), salary(65000, '2026-12-01')];
    expect(previousSavingsAt(txs, '2026-12', policy)).toBe(4100000);
    // not yet closed while still in November
    expect(previousSavingsAt(txs, '2026-11', policy)).toBe(0);
  });

  it('is drawn down by spending funded from Previous Savings', () => {
    const txs = [salary(65000, '2026-11-01'), spend(24000, '2026-11-12'), spend(5000, '2026-12-04', 'previous_savings')];
    expect(previousSavingsAt(txs, '2026-12', policy)).toBe(4100000 - 500000);
  });

  it('starts from the opening amount and ignores months before tracking began', () => {
    const txs = [salary(50000, '2026-08-01'), salary(60000, '2026-09-01'), spend(10000, '2026-09-05')];
    expect(previousSavingsAt(txs, '2026-10', { trackingStart: '2026-09-01', openingPreviousSavings: 2500000 })).toBe(2500000 + 5000000);
  });

  it('is not disturbed by a back-dated entry', () => {
    const txs = [salary(65000, '2026-10-01'), salary(65000, '2026-12-01')];
    const before = previousSavingsAt(txs, '2026-12', policy);
    const withBackdated = [...txs, spend(8000, '2026-10-20')];
    expect(previousSavingsAt(withBackdated, '2026-12', policy)).toBe(before - 800000);
  });

  it('absorbs an overspent month instead of hiding it', () => {
    const txs = [salary(10000, '2026-10-01'), spend(12000, '2026-10-05')];
    expect(previousSavingsAt(txs, '2026-11', policy)).toBe(-200000);
  });
});

describe('budgets and funding source (AC-07)', () => {
  it('a purchase from Previous Savings still counts as consumption for its category', () => {
    const txs = [spend(700, '2026-12-02', 'previous_savings'), spend(300, '2026-12-03', 'current_salary')];
    const s = summarizePeriod(buildLedger(txs), '2026-12-01', '2026-12-31');
    expect(s.byCategory.cat_food).toBe(100000);
  });
});
