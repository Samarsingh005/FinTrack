import { dateInMonth } from '../../domain/recurring';
import { addMonths, monthKeyOf } from '../../domain/dates';
import { mulDivRound, priceFor, replayHolding, valueOf, formatScaled } from '../../domain/investments';
import type { Paise } from '../../domain/money';
import type { Transaction } from '../../domain/types';

export type Basis = 'price' | 'total';
export type TradeMode = 'buy' | 'sell';

/** Given units and either a price or a total, work out the other one. The total is kept exactly as typed. */
export function resolveAmounts(units: number | null, basis: Basis, price: number | null, total: Paise | null): { price: number | null; amount: Paise | null } {
  if (basis === 'price') {
    if (price === null || price <= 0) return { price: null, amount: null };
    return { price, amount: units && units > 0 ? valueOf(units, price) : null };
  }
  if (total === null || total <= 0) return { price: null, amount: null };
  return { price: units && units > 0 ? priceFor(total, units) : null, amount: total };
}

/** Rupees per unit, e.g. ₹1,234.50 (up to four decimals when needed). */
export function formatPrice(price: number | null | undefined): string {
  if (price === null || price === undefined) return '—';
  const whole = Math.trunc(Math.abs(price) / 10_000);
  const frac = String(Math.abs(price) % 10_000).padStart(4, '0').replace(/0{1,2}$/, '');
  const decimals = frac.length < 2 ? frac.padEnd(2, '0') : frac;
  return `${price < 0 ? '−' : ''}₹${whole.toLocaleString('en-IN')}.${decimals}`;
}

/** 1250 → "+12.50%". */
export function formatBps(bps: number | null | undefined): string {
  if (bps === null || bps === undefined) return '—';
  return `${bps > 0 ? '+' : bps < 0 ? '−' : ''}${(Math.abs(bps) / 100).toFixed(2)}%`;
}

/** What this holding looked like just before a trade at (date, time), leaving out the trade being edited. */
export function holdingBefore(txs: Transaction[], investmentId: string, date: string, time: string, ignoreId?: string) {
  const earlier = txs.filter((t) => t.id !== ignoreId && (t.date < date || (t.date === date && t.time <= time)));
  return replayHolding(investmentId, earlier).holding;
}

export interface SellPreview {
  held: number;
  costBasis: Paise;
  received: Paise;
  realised: Paise;
}

export function sellPreview(txs: Transaction[], investmentId: string, date: string, time: string, units: number | null, proceeds: Paise | null, charges: Paise | null, ignoreId?: string): SellPreview {
  const h = holdingBefore(txs, investmentId, date, time, ignoreId);
  const sold = Math.min(units ?? 0, h.units);
  const costBasis = sold === 0 ? 0 : sold === h.units ? h.cost : mulDivRound(h.cost, sold, h.units);
  const received = (proceeds ?? 0) - (charges ?? 0);
  return { held: h.units, costBasis, received, realised: proceeds === null ? 0 : received - costBasis };
}

export interface TradeCheck {
  mode: TradeMode;
  units: number | null;
  amount: Paise | null;
  held: number;
  charges?: Paise | null;
  fees?: Paise | null;
}

/** Messages keyed by field. Empty when the trade can be saved. */
export function checkTrade(t: TradeCheck): Record<string, string> {
  const out: Record<string, string> = {};
  if (t.units === null || t.units <= 0) out.units = 'Enter how many units, up to four decimals.';
  if (t.amount === null || t.amount <= 0) out.amount = 'Enter the price per unit or the total amount.';
  if (t.mode === 'sell' && t.units && t.units > t.held) out.units = t.held === 0 ? 'You hold no units on that date.' : `You hold only ${formatScaled(t.held)} units on that date.`;
  if (t.mode === 'sell' && t.amount && t.charges && t.charges > t.amount) out.charges = 'Charges can’t be more than the money received.';
  if (t.mode === 'buy' && t.amount && t.fees && t.fees > t.amount) out.fees = 'Fees can’t be more than the amount paid.';
  return out;
}

/** The next monthly due date on or after `today` that falls on the chosen day of the month. */
export function nextMonthlyDue(today: string, day: number): string {
  const month = monthKeyOf(today);
  const this_ = dateInMonth(month, day);
  return this_ >= today ? this_ : dateInMonth(addMonths(month, 1), day);
}
