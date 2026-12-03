import { describe, expect, it } from 'vitest';
import { rupees, tx } from '../test/builders';
import { SALARY_CATEGORY_ID } from './categories';
import {
  buildLedger,
  exclusionReason,
  isBalanced,
  liabilityBalances,
  netWorth,
  poolBalances,
  postingsFor,
  summarizePeriod,
} from './ledger';
import { makeDuplicateDraft } from './transactions';
import { validateTransaction } from './validate';

const open = (pool: 'bank' | 'cash' | 'savings' | 'investments', r: number) =>
  tx({ type: 'opening', pool, date: '2026-09-01' }, r);

describe('pool balances (spec 5.3 example)', () => {
  it('reflects each event exactly once', () => {
    const ledger = buildLedger([
      open('bank', 50000),
      tx({ type: 'income', categoryId: SALARY_CATEGORY_ID, pool: 'bank' }, 65000),
      tx({ type: 'transfer', pool: 'bank', toPool: 'cash' }, 2000),
      tx({ type: 'expense', categoryId: 'cat_food', pool: 'cash' }, 500),
      tx({ type: 'transfer', pool: 'bank', toPool: 'savings' }, 5000),
    ]);
    const pools = poolBalances(ledger);
    expect(pools.bank).toBe(rupees(50000 + 65000 - 2000 - 5000));
    expect(pools.cash).toBe(rupees(2000 - 500));
    expect(pools.savings).toBe(rupees(5000));
    expect(pools.investments).toBe(0);
  });

  it('can be read as of an earlier date', () => {
    const ledger = buildLedger([
      open('bank', 1000),
      tx({ type: 'income', date: '2026-10-05' }, 500),
      tx({ type: 'income', date: '2026-11-05' }, 700),
    ]);
    expect(poolBalances(ledger, '2026-10-31').bank).toBe(rupees(1500));
    expect(poolBalances(ledger).bank).toBe(rupees(2200));
  });
});

describe('double entry is always balanced', () => {
  const samples = [
    tx({ type: 'expense', categoryId: 'cat_food' }, 120),
    tx({ type: 'expense', paymentMethod: 'credit_card' }, 900),
    tx({ type: 'income', categoryId: SALARY_CATEGORY_ID }, 65000),
    tx({ type: 'transfer', pool: 'bank', toPool: 'savings' }, 10),
    tx({ type: 'investment_contribution' }, 10000),
    tx({ type: 'investment_redemption', detail: { costBasis: rupees(10000), charges: rupees(15) } }, 12000),
    tx({ type: 'investment_redemption', detail: { costBasis: rupees(10000) } }, 8000),
    tx({ type: 'investment_return' }, 300),
    tx({ type: 'refund', categoryId: 'cat_shopping' }, 250),
    tx({ type: 'liability_create', liabilityId: 'personal' }, 5000),
    tx({ type: 'liability_repay', liabilityId: 'personal' }, 2000),
    tx({ type: 'adjustment', pool: 'cash' }, -40),
    tx({ type: 'opening', pool: 'bank' }, 10),
    tx({ type: 'opening', liabilityId: 'loan' }, 5000),
  ];
  it.each(samples.map((s) => [s.type, s] as const))('%s sums to zero', (_type, t) => {
    const postings = postingsFor(t);
    expect(postings).not.toBeNull();
    expect(isBalanced(postings!)).toBe(true);
  });
});

describe('incomplete records (AC-01)', () => {
  it('are kept but excluded from totals', () => {
    const noAmount = tx({ type: 'expense', title: 'Coffee' }, null);
    expect(exclusionReason(noAmount)).toBe('No amount yet');
    const ledger = buildLedger([noAmount, tx({ type: 'expense' }, 100)]);
    expect(ledger).toHaveLength(1);
    expect(summarizePeriod(ledger, '2026-12-01', '2026-12-31').consumption).toBe(rupees(100));
  });

  it('are valid to save without title, category, amount, notes or image', () => {
    expect(validateTransaction({ type: 'expense' })).toEqual([]);
    expect(validateTransaction({ type: 'income', amount: null })).toEqual([]);
  });

  it('puts missing categories under Uncategorised', () => {
    const ledger = buildLedger([tx({ type: 'expense' }, 80)]);
    expect(summarizePeriod(ledger, '2026-12-01', '2026-12-31').byCategory).toEqual({ cat_uncategorised: rupees(80) });
  });

  it('skips deleted, pending and reserved records', () => {
    expect(exclusionReason(tx({ type: 'expense', deletedAt: 5 }, 100))).toBe('Deleted');
    expect(exclusionReason(tx({ type: 'income', status: 'pending' }, 100))).toBe('Not confirmed yet');
    expect(exclusionReason(tx({ type: 'investment_contribution', status: 'reserved' }, 100))).toMatch(/reserved/);
  });

  it('rejects genuinely wrong values', () => {
    expect(validateTransaction({ type: 'expense', amount: -5 }).map((i) => i.field)).toEqual(['amount']);
    expect(validateTransaction({ type: 'expense', date: '2026-02-30' }).map((i) => i.field)).toEqual(['date']);
    expect(validateTransaction({ type: 'transfer', pool: 'bank', toPool: 'bank' }).map((i) => i.field)).toEqual(['toPool']);
  });
});

describe('transfers (AC-08)', () => {
  it('never touch income, spending or net worth', () => {
    const base = [open('bank', 10000), open('savings', 5000)];
    const before = netWorth(buildLedger(base));
    const ledger = buildLedger([...base, tx({ type: 'transfer', pool: 'savings', toPool: 'bank' }, 3000)]);
    const after = netWorth(ledger);
    const s = summarizePeriod(ledger, '2026-12-01', '2026-12-31');
    expect(after.netWorth).toBe(before.netWorth);
    expect(after.pools.bank).toBe(rupees(13000));
    expect(s.income).toBe(0);
    expect(s.consumption).toBe(0);
  });

  it('are excluded until both pools are chosen and different', () => {
    expect(exclusionReason(tx({ type: 'transfer', pool: 'bank' }, 100))).toBe('Pick both pools');
    expect(exclusionReason(tx({ type: 'transfer', pool: 'bank', toPool: 'bank' }, 100))).toBe('Both pools are the same');
  });
});

describe('borrowing and repayment (AC-09)', () => {
  it('borrowing raises assets and liabilities equally and is not income', () => {
    const base = [open('bank', 1000)];
    const before = netWorth(buildLedger(base));
    const ledger = buildLedger([...base, tx({ type: 'liability_create', liabilityId: 'personal' }, 5000)]);
    const after = netWorth(ledger);
    expect(after.pools.bank).toBe(rupees(6000));
    expect(after.liabilities.personal).toBe(rupees(5000));
    expect(after.netWorth).toBe(before.netWorth);
    expect(summarizePeriod(ledger, '2026-12-01', '2026-12-31').income).toBe(0);
  });

  it('repaying the principal lowers both and is not an expense', () => {
    const ledger = buildLedger([
      open('bank', 1000),
      tx({ type: 'liability_create', liabilityId: 'personal' }, 5000),
      tx({ type: 'liability_repay', liabilityId: 'personal' }, 2000),
    ]);
    expect(poolBalances(ledger).bank).toBe(rupees(4000));
    expect(liabilityBalances(ledger).personal).toBe(rupees(3000));
    expect(summarizePeriod(ledger, '2026-12-01', '2026-12-31').consumption).toBe(0);
  });
});

describe('credit card (AC-10)', () => {
  it('a purchase is one expense plus a liability; the bill payment is not a second expense', () => {
    const base = [open('bank', 20000)];
    const purchase = tx({ type: 'expense', categoryId: 'cat_shopping', paymentMethod: 'credit_card' }, 3000);
    const afterPurchase = buildLedger([...base, purchase]);
    expect(poolBalances(afterPurchase).bank).toBe(rupees(20000));
    expect(liabilityBalances(afterPurchase).credit_card).toBe(rupees(3000));
    expect(summarizePeriod(afterPurchase, '2026-12-01', '2026-12-31').consumption).toBe(rupees(3000));

    const afterPayment = buildLedger([...base, purchase, tx({ type: 'liability_repay', liabilityId: 'credit_card' }, 3000)]);
    expect(poolBalances(afterPayment).bank).toBe(rupees(17000));
    expect(liabilityBalances(afterPayment).credit_card).toBe(0);
    expect(summarizePeriod(afterPayment, '2026-12-01', '2026-12-31').consumption).toBe(rupees(3000));
  });
});

describe('investments (AC-07, AC-11)', () => {
  it('a contribution moves money to Investments and is not consumption', () => {
    const ledger = buildLedger([open('bank', 50000), tx({ type: 'investment_contribution' }, 10000)]);
    const s = summarizePeriod(ledger, '2026-12-01', '2026-12-31');
    expect(poolBalances(ledger).bank).toBe(rupees(40000));
    expect(poolBalances(ledger).investments).toBe(rupees(10000));
    expect(s.consumption).toBe(0);
    expect(s.investmentContributions).toBe(rupees(10000));
  });

  it('a profitable sale returns cost as capital and only the gain as performance', () => {
    const ledger = buildLedger([
      open('bank', 10000),
      tx({ type: 'investment_contribution' }, 10000),
      tx({ type: 'investment_redemption', detail: { costBasis: rupees(10000) } }, 12000),
    ]);
    const s = summarizePeriod(ledger, '2026-12-01', '2026-12-31');
    expect(poolBalances(ledger).bank).toBe(rupees(12000));
    expect(poolBalances(ledger).investments).toBe(0);
    expect(s.realisedGainLoss).toBe(rupees(2000));
    expect(s.income).toBe(0); // the 12,000 is not new income
  });

  it('a loss is realised as a loss', () => {
    const ledger = buildLedger([
      tx({ type: 'investment_contribution' }, 10000),
      tx({ type: 'investment_redemption', detail: { costBasis: rupees(10000) } }, 8000),
    ]);
    expect(summarizePeriod(ledger, '2026-12-01', '2026-12-31').realisedGainLoss).toBe(rupees(-2000));
  });

  it('selling charges reduce the realised profit', () => {
    const ledger = buildLedger([
      tx({ type: 'investment_redemption', detail: { costBasis: rupees(10000), charges: rupees(50) } }, 12000),
    ]);
    const s = summarizePeriod(ledger, '2026-12-01', '2026-12-31');
    expect(s.realisedGainLoss).toBe(rupees(1950));
    expect(poolBalances(ledger).bank).toBe(rupees(11950));
  });

  it('a partial sale leaves the rest invested', () => {
    const ledger = buildLedger([
      tx({ type: 'investment_contribution' }, 10000),
      tx({ type: 'investment_redemption', detail: { costBasis: rupees(4000) } }, 5000),
    ]);
    expect(poolBalances(ledger).investments).toBe(rupees(6000));
    expect(summarizePeriod(ledger, '2026-12-01', '2026-12-31').realisedGainLoss).toBe(rupees(1000));
  });

  it('dividends and interest are income', () => {
    const ledger = buildLedger([tx({ type: 'investment_return' }, 400)]);
    expect(summarizePeriod(ledger, '2026-12-01', '2026-12-31').income).toBe(rupees(400));
  });
});

describe('net worth (AC-12)', () => {
  it('equals assets minus liabilities (spec 13 example)', () => {
    const ledger = buildLedger([
      open('bank', 25000),
      open('cash', 3000),
      open('savings', 40000),
      open('investments', 60000),
      tx({ type: 'opening', liabilityId: 'credit_card' }, 5000),
      tx({ type: 'opening', liabilityId: 'loan' }, 5000),
    ]);
    const nw = netWorth(ledger);
    expect(nw.totalAssets).toBe(rupees(128000));
    expect(nw.totalLiabilities).toBe(rupees(10000));
    expect(nw.netWorth).toBe(rupees(118000));
  });

  it('uses current market value for investments, without treating the gain as income', () => {
    const ledger = buildLedger([open('bank', 5000), tx({ type: 'investment_contribution' }, 20000)]);
    const nw = netWorth(ledger, { investmentsValue: rupees(23000) });
    expect(nw.pools.investments).toBe(rupees(23000));
    expect(nw.totalAssets).toBe(rupees(5000 - 20000 + 23000));
    expect(summarizePeriod(ledger, '2026-12-01', '2026-12-31').income).toBe(0);
  });

  it('falls when something is spent', () => {
    const base = buildLedger([open('bank', 1000)]);
    const after = buildLedger([open('bank', 1000), tx({ type: 'expense', categoryId: 'cat_food' }, 300)]);
    expect(netWorth(after).netWorth).toBe(netWorth(base).netWorth - rupees(300));
  });
});

describe('refunds', () => {
  it('reduce net spending and return money to the pool', () => {
    const ledger = buildLedger([
      open('bank', 1000),
      tx({ type: 'expense', categoryId: 'cat_shopping' }, 800),
      tx({ type: 'refund', categoryId: 'cat_shopping' }, 300),
    ]);
    expect(summarizePeriod(ledger, '2026-12-01', '2026-12-31').byCategory.cat_shopping).toBe(rupees(500));
    expect(poolBalances(ledger).bank).toBe(rupees(1000 - 800 + 300));
  });
});

describe('split categories', () => {
  it('assign each part of one purchase to its own category', () => {
    const t = tx(
      { type: 'expense', splits: [{ categoryId: 'cat_grocery', amount: rupees(700) }, { categoryId: 'cat_health', amount: rupees(300) }] },
      1000,
    );
    const s = summarizePeriod(buildLedger([t]), '2026-12-01', '2026-12-31');
    expect(s.byCategory).toEqual({ cat_grocery: rupees(700), cat_health: rupees(300) });
    expect(s.consumption).toBe(rupees(1000));
  });

  it('fall back to the single category when the parts do not add up', () => {
    const t = tx({ type: 'expense', categoryId: 'cat_food', splits: [{ categoryId: 'cat_grocery', amount: rupees(100) }] }, 1000);
    expect(summarizePeriod(buildLedger([t]), '2026-12-01', '2026-12-31').byCategory).toEqual({ cat_food: rupees(1000) });
    expect(validateTransaction(t).map((i) => i.field)).toEqual(['splits']);
  });
});

describe('period summary', () => {
  it('respects the date range and ignores sale proceeds, transfers and opening balances', () => {
    const ledger = buildLedger([
      open('bank', 9999),
      tx({ type: 'income', date: '2026-11-30' }, 100),
      tx({ type: 'income', date: '2026-12-01' }, 200),
      tx({ type: 'expense', date: '2026-12-31' }, 50),
      tx({ type: 'expense', date: '2027-01-01' }, 70),
      tx({ type: 'transfer', pool: 'bank', toPool: 'cash', date: '2026-12-10' }, 500),
    ]);
    const s = summarizePeriod(ledger, '2026-12-01', '2026-12-31');
    expect(s.income).toBe(rupees(200));
    expect(s.consumption).toBe(rupees(50));
    expect(s.netCashFlow).toBe(rupees(150));
  });
});

describe('duplicate (AC-03)', () => {
  it('produces an unsaved draft with no id and the current date and time', () => {
    const original = tx({ type: 'expense', title: 'Lunch', categoryId: 'cat_food', date: '2026-10-02', time: '13:05', paymentMethod: 'upi' }, 250);
    const draft = makeDuplicateDraft(original, Date.UTC(2026, 11, 1, 6, 30), 'Asia/Kolkata');
    expect('id' in draft).toBe(false);
    expect(draft.title).toBe('Lunch');
    expect(draft.amount).toBe(rupees(250));
    expect(draft.date).toBe('2026-12-01');
    expect(draft.time).toBe('12:00');
  });
});
