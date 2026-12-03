import { poolBalances, type Posted } from './ledger';
import type { Paise } from './money';
import type { Investment, Transaction, Valuation } from './types';

/**
 * Units and prices are whole numbers scaled by 10,000 (four decimals), like money is held in paise.
 * Nothing here uses floating-point for amounts: products go through BigInt and round half away from zero.
 */
export const SCALE = 10_000;

export function mulDivRound(a: number, b: number, c: number): number {
  if (c === 0) return 0;
  const num = BigInt(Math.trunc(a)) * BigInt(Math.trunc(b));
  const den = BigInt(Math.trunc(c));
  const negative = num < 0n !== den < 0n;
  const absNum = num < 0n ? -num : num;
  const absDen = den < 0n ? -den : den;
  const q = (absNum * 2n + absDen) / (absDen * 2n);
  return Number(negative ? -q : q);
}

/** "12.5" → 125000. Up to four decimals; anything else is not a quantity. */
export function parseScaled(input: string | number | null | undefined): number | null {
  if (input === null || input === undefined) return null;
  const text = String(input).replace(/,/g, '').trim();
  if (!/^\d+(\.\d{1,4})?$/.test(text)) return null;
  const [whole, frac = ''] = text.split('.');
  const value = Number(whole) * SCALE + Number(frac.padEnd(4, '0'));
  return Number.isSafeInteger(value) ? value : null;
}

export function formatScaled(value: number | null | undefined, maxDecimals = 4): string {
  if (value === null || value === undefined) return '';
  const negative = value < 0;
  const abs = Math.abs(Math.round(value));
  const whole = Math.floor(abs / SCALE);
  let frac = String(abs % SCALE).padStart(4, '0').slice(0, maxDecimals);
  frac = frac.replace(/0+$/, '');
  const grouped = whole.toLocaleString('en-IN');
  return `${negative ? '-' : ''}${grouped}${frac ? `.${frac}` : ''}`;
}

/** What `units` are worth at `price` (rupees per unit, scaled), in paise. */
export const valueOf = (units: number, price: number): Paise => mulDivRound(units, price, 1_000_000);

/** The price per unit (scaled) that an amount in paise paid for `units`. */
export const priceFor = (amount: Paise, units: number): number => (units === 0 ? 0 : mulDivRound(amount, 1_000_000, units));

/** How many units (scaled) an amount in paise buys at `price` (scaled). */
export const unitsFor = (amount: Paise, price: number): number => (price === 0 ? 0 : mulDivRound(amount, 1_000_000, price));

// ---- Weighted-average cost ----------------------------------------------------------------------

export interface Holding {
  investmentId: string;
  /** Units still held (scaled). */
  units: number;
  /** What the units still held originally cost, in paise. */
  cost: Paise;
  /** Average cost per unit (scaled price). */
  averageCost: number;
  /** Everything ever paid in (fees included). */
  invested: Paise;
  /** Everything ever received from sales, before charges. */
  proceeds: Paise;
  charges: Paise;
  /** Profit or loss already booked by selling, after charges. */
  realised: Paise;
  /** True when a sale was recorded for more units than were held. */
  oversold: boolean;
  lastTradePrice: number | null;
  lastTradeDate: string | null;
}

export function emptyHolding(investmentId: string): Holding {
  return { investmentId, units: 0, cost: 0, averageCost: 0, invested: 0, proceeds: 0, charges: 0, realised: 0, oversold: false, lastTradePrice: null, lastTradeDate: null };
}

const byTime = (a: Transaction, b: Transaction): number =>
  a.date.localeCompare(b.date) || a.time.localeCompare(b.time) || a.createdAt - b.createdAt || a.id.localeCompare(b.id);

/** Purchases and sales that count: posted, with an amount, not deleted. Reserved IPO bids are not trades yet. */
export function tradesOf(txs: Iterable<Transaction>, investmentId?: string): Transaction[] {
  const out: Transaction[] = [];
  for (const t of txs) {
    if (t.type !== 'investment_contribution' && t.type !== 'investment_redemption') continue;
    if (!t.investmentId || (investmentId && t.investmentId !== investmentId)) continue;
    if (t.deletedAt || t.status !== 'posted' || typeof t.amount !== 'number' || t.amount <= 0) continue;
    out.push(t);
  }
  return out.sort(byTime);
}

/**
 * Replays one holding's purchases and sales in order using weighted-average cost.
 * Returns the holding and the cost basis that belongs to each sale.
 */
export function replayHolding(investmentId: string, txs: Iterable<Transaction>, asOf?: string): { holding: Holding; costBasis: Map<string, Paise> } {
  const holding = emptyHolding(investmentId);
  const costBasis = new Map<string, Paise>();
  for (const t of tradesOf(txs, investmentId)) {
    if (asOf !== undefined && t.date > asOf) break;
    const amount = t.amount as Paise;
    const units = typeof t.units === 'number' && t.units > 0 ? t.units : null;
    if (t.type === 'investment_contribution') {
      const bought = units ?? SCALE; // an amount-only purchase counts as one unit of that value
      holding.units += bought;
      holding.cost += amount;
      holding.invested += amount;
      holding.lastTradePrice = priceFor(amount, bought);
      holding.lastTradeDate = t.date;
    } else {
      let sold = units ?? holding.units;
      if (sold > holding.units) {
        holding.oversold = true;
        sold = holding.units;
      }
      const basis = sold === holding.units ? holding.cost : mulDivRound(holding.cost, sold, holding.units);
      costBasis.set(t.id, basis);
      const charges = t.detail?.charges ?? 0;
      holding.proceeds += amount;
      holding.charges += charges;
      holding.realised += amount - charges - basis;
      holding.units -= sold;
      holding.cost -= basis;
      if (units && units > 0) {
        holding.lastTradePrice = priceFor(amount, units);
        holding.lastTradeDate = t.date;
      }
    }
  }
  holding.averageCost = holding.units > 0 ? priceFor(holding.cost, holding.units) : 0;
  return { holding, costBasis };
}

/** Group trades by holding so each holding is replayed once. */
function groupByInvestment(txs: Iterable<Transaction>): Map<string, Transaction[]> {
  const map = new Map<string, Transaction[]>();
  for (const t of tradesOf(txs)) {
    const list = map.get(t.investmentId as string) ?? [];
    list.push(t);
    map.set(t.investmentId as string, list);
  }
  return map;
}

/**
 * Sales need their cost basis before they can be posted. It is worked out from the holding's own
 * history, so editing or back-dating a purchase corrects every later sale automatically.
 */
export function resolveInvestmentTxs(txs: Transaction[]): Transaction[] {
  const basis = new Map<string, Paise>();
  for (const [id, list] of groupByInvestment(txs)) {
    for (const [txId, value] of replayHolding(id, list).costBasis) basis.set(txId, value);
  }
  return txs.map((t) => {
    if (t.type !== 'investment_redemption') return t;
    const value = basis.get(t.id);
    if (value === undefined) return t;
    return { ...t, detail: { ...t.detail, costBasis: value } };
  });
}

// ---- Valuations and portfolio -------------------------------------------------------------------

export type PriceSource = 'valuation' | 'trade' | 'none';

export interface PriceQuote {
  price: number | null;
  source: PriceSource;
  date: string | null;
}

/** Latest manual price on or before `asOf`; otherwise the last price actually traded at. */
export function quoteFor(valuations: Valuation[], holding: Holding, asOf?: string): PriceQuote {
  let best: Valuation | undefined;
  for (const v of valuations) {
    if (v.deletedAt || v.investmentId !== holding.investmentId) continue;
    if (asOf !== undefined && v.date > asOf) continue;
    if (!best || v.date > best.date || (v.date === best.date && v.updatedAt > best.updatedAt)) best = v;
  }
  if (best) return { price: best.price, source: 'valuation', date: best.date };
  if (holding.lastTradePrice !== null) return { price: holding.lastTradePrice, source: 'trade', date: holding.lastTradeDate };
  return { price: null, source: 'none', date: null };
}

export interface HoldingSummary extends Holding {
  investment: Investment;
  quote: PriceQuote;
  /** Current value of what is held, or its cost when no price is known. */
  value: Paise;
  unrealised: Paise;
  /** Unrealised gain as a share of cost, in basis points (1% = 100). Null when nothing is held. */
  unrealisedBps: number | null;
}

export function summarizeHolding(investment: Investment, txs: Transaction[], valuations: Valuation[], asOf?: string): HoldingSummary {
  const scoped = replayHolding(investment.id, txs, asOf).holding;
  const quote = quoteFor(valuations, scoped, asOf);
  const value = quote.price === null || scoped.units === 0 ? scoped.cost : valueOf(scoped.units, quote.price);
  const unrealised = scoped.units === 0 ? 0 : value - scoped.cost;
  const unrealisedBps = scoped.cost > 0 && scoped.units > 0 ? mulDivRound(unrealised, 10_000, scoped.cost) : null;
  return { ...scoped, investment, quote, value, unrealised, unrealisedBps };
}

export interface Portfolio {
  holdings: HoldingSummary[];
  open: HoldingSummary[];
  cost: Paise;
  value: Paise;
  unrealised: Paise;
  realised: Paise;
  charges: Paise;
  invested: Paise;
  /** Share of current value per holding, in basis points. */
  allocation: { investmentId: string; name: string; bps: number; value: Paise }[];
}

export function summarizePortfolio(investments: Investment[], txs: Transaction[], valuations: Valuation[], asOf?: string): Portfolio {
  const holdings = investments
    .filter((i) => !i.deletedAt)
    .map((i) => summarizeHolding(i, txs, valuations, asOf))
    .filter((h) => h.invested > 0 || h.units > 0);
  const open = holdings.filter((h) => h.units > 0);
  const sum = (pick: (h: HoldingSummary) => number) => holdings.reduce((total, h) => total + pick(h), 0);
  const value = open.reduce((total, h) => total + h.value, 0);
  return {
    holdings,
    open,
    cost: open.reduce((total, h) => total + h.cost, 0),
    value,
    unrealised: open.reduce((total, h) => total + h.unrealised, 0),
    realised: sum((h) => h.realised),
    charges: sum((h) => h.charges),
    invested: sum((h) => h.invested),
    allocation: open
      .map((h) => ({ investmentId: h.investmentId, name: h.investment.name, value: h.value, bps: value > 0 ? mulDivRound(h.value, 10_000, value) : 0 }))
      .sort((a, b) => b.value - a.value),
  };
}

/**
 * What the Investments pool is worth for net worth: the amount tracked in the pool
 * (which includes any opening balance) plus the unrealised gain or loss on priced holdings.
 */
export function investmentsPoolValue(ledger: Posted[], investments: Investment[], txs: Transaction[], valuations: Valuation[], asOf?: string): Paise {
  const pool = poolBalances(ledger, asOf).investments;
  const portfolio = summarizePortfolio(investments, txs, valuations, asOf);
  return pool + portfolio.unrealised;
}

// ---- IPO ----------------------------------------------------------------------------------------

/** Money held back by IPO applications that haven't been settled yet. */
export function reservedAmount(txs: Iterable<Transaction>): Paise {
  let total = 0;
  for (const t of txs) {
    if (t.deletedAt || t.status !== 'reserved' || typeof t.amount !== 'number') continue;
    total += t.amount;
  }
  return total;
}

export interface IpoSettlement {
  tx: Partial<Transaction>;
  investment: Partial<Investment>;
}

/** Allotted: the reserved money becomes an investment at the allotted size; the rest is released. */
export function allotIpo(application: Transaction, investment: Investment, allottedUnits: number, allotPrice: number): IpoSettlement {
  const applied = application.detail?.appliedAmount ?? application.amount ?? 0;
  const cost = valueOf(allottedUnits, allotPrice);
  return {
    tx: { status: 'posted', amount: cost, units: allottedUnits, detail: { ...application.detail, appliedAmount: applied } },
    investment: { ipo: { ...(investment.ipo as NonNullable<Investment['ipo']>), status: 'allotted', allottedUnits, allotPrice } },
  };
}

/** Not allotted: the reserved money is simply released back. */
export function releaseIpo(application: Transaction, investment: Investment): IpoSettlement {
  void application;
  return {
    tx: { status: 'cancelled' },
    investment: { ipo: { ...(investment.ipo as NonNullable<Investment['ipo']>), status: 'not_allotted' }, closed: true },
  };
}

export const ipoGainOnListing = (units: number, allotPrice: number, listingPrice: number): Paise => valueOf(units, listingPrice) - valueOf(units, allotPrice);

/** The most recent purchase date of a holding, used to offer a sensible default date. */
export const lastTradeDay = (txs: Transaction[], investmentId: string): string | null => {
  const t = tradesOf(txs, investmentId);
  return t.length ? t[t.length - 1].date : null;
};

/** A sale is only valid when the units exist on that date; used to guide the form. */
export function unitsHeldOn(txs: Transaction[], investmentId: string, date: string): number {
  return replayHolding(investmentId, txs, date).holding.units;
}
