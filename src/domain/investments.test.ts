import { describe, expect, it } from 'vitest';
import { tx, rupees } from '../test/builders';
import { allotIpo, formatScaled, investmentsPoolValue, mulDivRound, parseScaled, priceFor, releaseIpo, replayHolding, reservedAmount, resolveInvestmentTxs, summarizePortfolio, unitsFor, valueOf } from './investments';
import { buildLedger, postingsFor, isBalanced, netWorth } from './ledger';
import type { Investment, Valuation } from './types';

const inv = (id: string, over: Partial<Investment> = {}): Investment => ({ id, kind: 'stock', name: id, createdAt: 1, updatedAt: 1, ...over });
const val = (investmentId: string, date: string, rs: number): Valuation => ({ id: `v${investmentId}${date}`, investmentId, date, price: Math.round(rs * 10_000), createdAt: 1, updatedAt: 1 });
const buy = (id: string, units: number, rs: number, date = '2026-10-01') => tx({ type: 'investment_contribution', investmentId: id, units: units * 10_000, pool: 'bank', date }, rs);
const sell = (id: string, units: number, rs: number, over = {}) => tx({ type: 'investment_redemption', investmentId: id, units: units * 10_000, pool: 'bank', date: '2026-11-01', ...over }, rs);

describe('scaled numbers', () => {
  it('rounds half away from zero without floating point', () => {
    expect(mulDivRound(1, 1, 2)).toBe(1);
    expect(mulDivRound(-1, 1, 2)).toBe(-1);
    expect(mulDivRound(10, 1, 3)).toBe(3);
    expect(mulDivRound(9_007_199_254_740_991, 3, 3)).toBe(9_007_199_254_740_991);
  });
  it('parses and prints up to four decimals', () => {
    expect(parseScaled('12.5')).toBe(125_000);
    expect(parseScaled('0.0001')).toBe(1);
    expect(parseScaled('1.23456')).toBeNull();
    expect(parseScaled('abc')).toBeNull();
    expect(formatScaled(125_000)).toBe('12.5');
    expect(formatScaled(1_234_560_000)).toBe('1,23,456');
  });
  it('relates units, price and value', () => {
    const price = parseScaled('250')!;
    const units = unitsFor(rupees(5000), price);
    expect(units).toBe(20 * 10_000);
    expect(valueOf(units, price)).toBe(rupees(5000));
    expect(priceFor(rupees(5000), units)).toBe(price);
  });
});

describe('weighted-average cost', () => {
  it('averages purchases and carries the cost of what remains', () => {
    const txs = [buy('a', 10, 1000, '2026-10-01'), buy('a', 10, 1400, '2026-10-02'), sell('a', 5, 700)];
    const { holding, costBasis } = replayHolding('a', txs);
    expect(holding.units).toBe(15 * 10_000);
    expect(costBasis.get(txs[2].id)).toBe(rupees(600)); // average 120 per unit × 5
    expect(holding.cost).toBe(rupees(1800));
    expect(holding.realised).toBe(rupees(100));
  });
  it('selling charges reduce the realised profit', () => {
    const txs = [buy('a', 10, 1000), sell('a', 10, 1500, { detail: { charges: rupees(50) } })];
    const { holding } = replayHolding('a', txs);
    expect(holding.realised).toBe(rupees(450));
    expect(holding.units).toBe(0);
    expect(holding.cost).toBe(0);
  });
  it('a back-dated purchase corrects the cost of later sales', () => {
    const sale = sell('a', 5, 600, { date: '2026-11-10' });
    const first = replayHolding('a', [buy('a', 10, 1000, '2026-11-01'), sale]).costBasis.get(sale.id);
    const later = replayHolding('a', [buy('a', 10, 1000, '2026-11-01'), buy('a', 10, 2000, '2026-11-05'), sale]).costBasis.get(sale.id);
    expect(first).toBe(rupees(500));
    expect(later).toBe(rupees(750));
  });
  it('flags a sale larger than the holding instead of going negative', () => {
    const { holding } = replayHolding('a', [buy('a', 2, 200), sell('a', 5, 500)]);
    expect(holding.oversold).toBe(true);
    expect(holding.units).toBe(0);
  });
  it('reserved IPO bids and deleted trades are not trades', () => {
    const txs = [buy('a', 2, 200), tx({ type: 'investment_contribution', investmentId: 'a', status: 'reserved', units: 10_000 }, 100), { ...buy('a', 1, 100), deletedAt: 5 }];
    expect(replayHolding('a', txs).holding.units).toBe(2 * 10_000);
  });
  it('rounds the cost of a fractional sale to the paisa', () => {
    const { costBasis } = replayHolding('a', [buy('a', 3, 100), sell('a', 1, 40)]);
    expect([...costBasis.values()][0]).toBe(3333);
  });
});

describe('posting sales through the ledger', () => {
  it('a resolved sale is balanced and moves realised profit to equity', () => {
    const txs = resolveInvestmentTxs([buy('a', 10, 1000), sell('a', 5, 700)]);
    const posted = postingsFor(txs[1])!;
    expect(isBalanced(posted)).toBe(true);
    expect(posted.find((p) => p.account === 'equity:realised')?.amount).toBe(-rupees(200));
  });
  it('a sale without a resolved basis stays out of the totals', () => {
    expect(postingsFor(sell('a', 1, 10))).toBeNull();
  });
});

describe('portfolio and net worth', () => {
  const investments = [inv('a'), inv('b', { kind: 'mutual_fund' })];
  it('values holdings at the latest price on or before a date, else the last trade', () => {
    const txs = [buy('a', 10, 1000, '2026-10-01'), buy('b', 4, 400, '2026-10-01')];
    const vals = [val('a', '2026-10-15', 120), val('a', '2026-12-01', 150)];
    const p = summarizePortfolio(investments, txs, vals, '2026-11-01');
    expect(p.holdings.find((h) => h.investmentId === 'a')!.value).toBe(rupees(1200));
    expect(p.holdings.find((h) => h.investmentId === 'b')!.quote.source).toBe('trade');
    expect(p.unrealised).toBe(rupees(200));
    const now = summarizePortfolio(investments, txs, vals);
    expect(now.value).toBe(rupees(1500 + 400));
    expect(now.allocation[0].investmentId).toBe('a');
  });
  it('net worth counts the pool plus unrealised gain, never as income', () => {
    const txs = [tx({ type: 'opening', pool: 'bank' }, 5000), buy('a', 10, 1000)];
    const vals = [val('a', '2026-10-15', 130)];
    const resolved = resolveInvestmentTxs(txs);
    const ledger = buildLedger(resolved);
    const value = investmentsPoolValue(ledger, investments, resolved, vals);
    expect(value).toBe(rupees(1300));
    expect(netWorth(ledger, { investmentsValue: value }).netWorth).toBe(rupees(5000 + 300));
  });
});

describe('IPO', () => {
  const ipo = inv('ipo', { kind: 'ipo', ipo: { appliedAmount: rupees(15000), appliedDate: '2026-11-20', status: 'applied' } });
  const app = tx({ type: 'investment_contribution', investmentId: 'ipo', status: 'reserved', pool: 'bank', detail: { appliedAmount: rupees(15000) } }, 15000);
  it('reserved money is tracked but not counted', () => {
    expect(reservedAmount([app])).toBe(rupees(15000));
    expect(postingsFor(app)).toBeNull();
  });
  it('allotment turns the bid into an investment of the allotted size', () => {
    const s = allotIpo(app, ipo, 60 * 10_000, 240 * 10_000);
    const after = { ...app, ...s.tx };
    expect(after.amount).toBe(rupees(14400));
    expect(after.status).toBe('posted');
    expect(postingsFor(after)).not.toBeNull();
    expect(reservedAmount([after])).toBe(0);
    expect(s.investment.ipo?.status).toBe('allotted');
  });
  it('no allotment releases the money', () => {
    const s = releaseIpo(app, ipo);
    expect(s.tx.status).toBe('cancelled');
    expect(postingsFor({ ...app, ...s.tx } as typeof app)).toBeNull();
    expect(s.investment.ipo?.status).toBe('not_allotted');
  });
});
