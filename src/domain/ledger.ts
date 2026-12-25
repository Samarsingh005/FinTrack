import { UNCATEGORISED_ID } from './categories';
import { isPaise, type Paise } from './money';
import type { PoolId, Transaction } from './types';
import { POOLS } from './types';

/**
 * Every countable transaction becomes a balanced set of postings (a journal entry).
 * Convention: debits are positive, credits are negative, and each entry sums to zero.
 *   - assets and expenses are debit-normal
 *   - debts (liabilities), income and equity are credit-normal
 * Because every figure is derived from these postings, a single event can only ever
 * be counted once, and transfers, investments and repayments can't leak into income
 * or spending.
 */
export type AccountKind = 'asset' | 'liability' | 'income' | 'expense' | 'equity';

export interface Posting {
  account: string;
  kind: AccountKind;
  amount: Paise;
}

export interface Posted {
  tx: Transaction;
  postings: Posting[];
}

export const REALISED_ACCOUNT = 'equity:realised';

const asset = (pool: PoolId, amount: Paise): Posting => ({ account: `asset:${pool}`, kind: 'asset', amount });
const liability = (id: string, amount: Paise): Posting => ({ account: `liability:${id}`, kind: 'liability', amount });
const income = (categoryId: string | undefined, amount: Paise): Posting => ({
  account: `income:${categoryId || UNCATEGORISED_ID}`,
  kind: 'income',
  amount,
});
const expense = (categoryId: string | undefined, amount: Paise): Posting => ({
  account: `expense:${categoryId || UNCATEGORISED_ID}`,
  kind: 'expense',
  amount,
});
const equity = (name: string, amount: Paise): Posting => ({ account: `equity:${name}`, kind: 'equity', amount });

/** The pool a transaction touches by default: explicit choice, else cash for cash payments, else bank. */
export function primaryPool(tx: Transaction): PoolId {
  return tx.pool ?? (tx.paymentMethod === 'cash' ? 'cash' : 'bank');
}

/** A purchase or refund on a credit card moves the card's debt, not a pool. */
export const isCreditPurchase = (tx: Transaction): boolean =>
  (tx.type === 'expense' || tx.type === 'refund') && tx.paymentMethod === 'credit_card';

function validSplits(tx: Transaction) {
  if (!tx.splits || tx.splits.length === 0 || !isPaise(tx.amount)) return null;
  if (tx.splits.some((s) => !isPaise(s.amount) || s.amount <= 0)) return null;
  const total = tx.splits.reduce((sum, s) => sum + s.amount, 0);
  return total === tx.amount ? tx.splits : null;
}

/** Why a transaction is not part of any total, or null if it counts. Shown to the person, not hidden. */
export function exclusionReason(tx: Transaction): string | null {
  if (tx.deletedAt) return 'Deleted';
  if (tx.status === 'cancelled') return 'Cancelled or skipped';
  if (tx.status === 'reserved') return 'Funds are blocked, not spent yet';
  if (tx.status !== 'posted') return 'Not confirmed yet';
  if (tx.amount === null || tx.amount === undefined) return 'No amount yet';
  if (!isPaise(tx.amount)) return 'Amount isn’t valid';
  if (tx.type === 'adjustment') {
    if (tx.amount === 0) return 'No change to apply';
    if (!tx.pool) return 'Pick which pool to adjust';
  } else if (tx.amount <= 0) {
    return 'Amount is zero';
  }
  if (tx.type === 'transfer') {
    if (!tx.pool || !tx.toPool) return 'Pick both pools';
    if (tx.pool === tx.toPool) return 'Both pools are the same';
  }
  if (tx.type === 'investment_redemption') {
    if (!isPaise(tx.detail?.costBasis)) return 'Cost of what was sold is missing';
    const charges = tx.detail?.charges ?? 0;
    if (!isPaise(charges) || charges < 0 || charges > tx.amount) return 'Selling charges aren’t valid';
  }
  if (tx.type === 'opening' && !tx.pool && !tx.liabilityId) return 'Pick a pool or debt';
  return null;
}

/** Postings for one transaction, or null when it is excluded from calculations. */
export function postingsFor(tx: Transaction): Posting[] | null {
  if (exclusionReason(tx) !== null) return null;
  const amount = tx.amount as Paise;
  const pool = primaryPool(tx);

  switch (tx.type) {
    case 'expense': {
      const lines = validSplits(tx)?.map((s) => expense(s.categoryId, s.amount)) ?? [expense(tx.categoryId, amount)];
      const funding = isCreditPurchase(tx) ? liability(tx.liabilityId ?? 'credit_card', -amount) : asset(pool, -amount);
      return [...lines, funding];
    }
    case 'income':
      return [asset(pool, amount), income(tx.categoryId, -amount)];
    case 'investment_return':
      return [asset(pool, amount), income(tx.categoryId ?? 'inc_investment_returns', -amount)];
    case 'transfer':
      return [asset(tx.toPool as PoolId, amount), asset(tx.pool as PoolId, -amount)];
    case 'investment_contribution':
      return [asset('investments', amount), asset(pool, -amount)];
    case 'investment_redemption': {
      const costBasis = tx.detail!.costBasis as Paise;
      const received = amount - (tx.detail?.charges ?? 0);
      const realised = received - costBasis;
      const out = [asset(pool, received), asset('investments', -costBasis)];
      if (realised !== 0) out.push({ account: REALISED_ACCOUNT, kind: 'equity', amount: -realised });
      return out;
    }
    case 'refund': {
      const back = isCreditPurchase(tx) ? liability(tx.liabilityId ?? 'credit_card', amount) : asset(pool, amount);
      return [back, expense(tx.categoryId, -amount)];
    }
    case 'liability_create':
      return [asset(pool, amount), liability(tx.liabilityId ?? 'other', -amount)];
    case 'liability_repay':
      return [liability(tx.liabilityId ?? 'other', amount), asset(pool, -amount)];
    case 'adjustment':
      return [asset(tx.pool as PoolId, amount), equity('adjustment', -amount)];
    case 'opening':
      return tx.pool
        ? [asset(tx.pool, amount), equity('opening', -amount)]
        : [equity('opening', amount), liability(tx.liabilityId as string, -amount)];
    default:
      return null;
  }
}

export const isBalanced = (postings: Posting[]): boolean => postings.reduce((sum, p) => sum + p.amount, 0) === 0;

export function buildLedger(txs: Iterable<Transaction>): Posted[] {
  const out: Posted[] = [];
  for (const tx of txs) {
    const postings = postingsFor(tx);
    if (postings) out.push({ tx, postings });
  }
  return out;
}

function within(posted: Posted, asOf?: string): boolean {
  return asOf === undefined || posted.tx.date <= asOf;
}

/** Tracked balance of each pool. Only as accurate as the entries; it is not read from a bank. */
export function poolBalances(ledger: Posted[], asOf?: string): Record<PoolId, Paise> {
  const balances: Record<PoolId, Paise> = { bank: 0, cash: 0, savings: 0, investments: 0 };
  for (const p of ledger) {
    if (!within(p, asOf)) continue;
    for (const posting of p.postings) {
      if (posting.kind !== 'asset') continue;
      const pool = posting.account.slice('asset:'.length) as PoolId;
      balances[pool] += posting.amount;
    }
  }
  return balances;
}

/** Amount currently owed per debt (positive = you owe it). */
export function liabilityBalances(ledger: Posted[], asOf?: string): Record<string, Paise> {
  const balances: Record<string, Paise> = {};
  for (const p of ledger) {
    if (!within(p, asOf)) continue;
    for (const posting of p.postings) {
      if (posting.kind !== 'liability') continue;
      const id = posting.account.slice('liability:'.length);
      balances[id] = (balances[id] ?? 0) - posting.amount;
    }
  }
  return balances;
}

export interface NetWorth {
  pools: Record<PoolId, Paise>;
  liabilities: Record<string, Paise>;
  totalAssets: Paise;
  totalLiabilities: Paise;
  netWorth: Paise;
}

/**
 * Net worth = the total of the pools minus what is owed.
 * Investments are counted at cost until manual valuations exist (pass `investmentsValue`
 * to use current market value instead; the unrealised gain is never treated as income).
 */
export function netWorth(ledger: Posted[], options: { asOf?: string; investmentsValue?: Paise } = {}): NetWorth {
  const pools = poolBalances(ledger, options.asOf);
  const liabilities = liabilityBalances(ledger, options.asOf);
  const valuedPools = { ...pools };
  if (options.investmentsValue !== undefined) valuedPools.investments = options.investmentsValue;
  const totalAssets = POOLS.reduce((sum, p) => sum + valuedPools[p.id], 0);
  const totalLiabilities = Object.values(liabilities).reduce((sum, v) => sum + v, 0);
  return { pools: valuedPools, liabilities, totalAssets, totalLiabilities, netWorth: totalAssets - totalLiabilities };
}

export interface PeriodSummary {
  /** Money earned. Excludes sale proceeds, transfers and opening balances. */
  income: Paise;
  /** Net consumption spending (refunds reduce it). Excludes investments and transfers. */
  consumption: Paise;
  investmentContributions: Paise;
  /** Income minus consumption. A different measure from net worth. */
  netCashFlow: Paise;
  realisedGainLoss: Paise;
  byCategory: Record<string, Paise>;
  count: number;
}

export function summarizePeriod(ledger: Posted[], from: string, to: string): PeriodSummary {
  const s: PeriodSummary = {
    income: 0,
    consumption: 0,
    investmentContributions: 0,
    netCashFlow: 0,
    realisedGainLoss: 0,
    byCategory: {},
    count: 0,
  };
  for (const { tx, postings } of ledger) {
    if (tx.date < from || tx.date > to) continue;
    s.count += 1;
    if (tx.type === 'investment_contribution') s.investmentContributions += tx.amount as Paise;
    for (const p of postings) {
      if (p.kind === 'income') s.income -= p.amount;
      else if (p.kind === 'expense') {
        s.consumption += p.amount;
        const id = p.account.slice('expense:'.length);
        s.byCategory[id] = (s.byCategory[id] ?? 0) + p.amount;
      } else if (p.account === REALISED_ACCOUNT) s.realisedGainLoss -= p.amount;
    }
  }
  s.netCashFlow = s.income - s.consumption;
  return s;
}
