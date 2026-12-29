import { SCALE } from '../domain/investments';
import { allotmentDueFrom, expectedBlocked, paiseToScaledPrice, sharesToUnits, unitsToShares } from '../domain/ipo';
import { replayHolding } from '../domain/investments';
import type { Paise } from '../domain/money';
import { isPaise } from '../domain/money';
import { isValidDate } from '../domain/dates';
import type { ChargeBreakdown, Investment, Ipo, Transaction } from '../domain/types';
import { sumCharges } from '../domain/types';
import { ValidationError } from '../domain/validate';
import type { Repo } from './repo';

/**
 * Everything that changes an IPO application. Nothing here happens on its own: the person
 * confirms each step (allotted or not, refund received, sold or not), and each money-moving step
 * is written under a fixed id so a retry or a second device can never record it twice.
 */

export interface ApplyInput {
  company: string;
  appliedDate: string;
  amountBlocked?: Paise;
  sharesApplied: number;
  issuePrice: Paise;
  lotSize?: number;
  broker?: string;
  reference?: string;
  notes?: string;
}

function problem(field: string, message: string): never {
  throw new ValidationError([{ field, message }]);
}

export function checkApplication(input: ApplyInput): void {
  if (!input.company.trim()) problem('company', 'Enter the company name.');
  if (!isValidDate(input.appliedDate)) problem('appliedDate', 'Use a real application date.');
  if (!Number.isInteger(input.sharesApplied) || input.sharesApplied <= 0) problem('sharesApplied', 'Shares applied must be a whole number above zero.');
  if (!isPaise(input.issuePrice) || input.issuePrice <= 0) problem('issuePrice', 'Enter the issue price per share.');
  if (input.amountBlocked !== undefined && (!isPaise(input.amountBlocked) || input.amountBlocked <= 0)) problem('amountBlocked', 'Enter the amount that was blocked.');
  if (input.lotSize !== undefined && (!Number.isInteger(input.lotSize) || input.lotSize <= 0)) problem('lotSize', 'Lot size must be a whole number.');
}

export async function applyIpo(repo: Repo, input: ApplyInput): Promise<Ipo> {
  checkApplication(input);
  return repo.createRecord<Ipo>('ipos', {
    company: input.company.trim(),
    appliedDate: input.appliedDate,
    amountBlocked: input.amountBlocked ?? expectedBlocked(input.sharesApplied, input.issuePrice),
    sharesApplied: input.sharesApplied,
    issuePrice: input.issuePrice,
    lotSize: input.lotSize,
    broker: input.broker?.trim() || undefined,
    reference: input.reference?.trim() || undefined,
    notes: input.notes?.trim() || undefined,
    allotmentDue: allotmentDueFrom(input.appliedDate),
  });
}

export async function editIpo(repo: Repo, id: string, input: ApplyInput): Promise<Ipo> {
  checkApplication(input);
  const before = (await repo.db.ipos.get(id)) as Ipo | undefined;
  if (!before) throw new Error('That application no longer exists.');
  return repo.saveRecord<Ipo>('ipos', id, {
    company: input.company.trim(),
    appliedDate: input.appliedDate,
    amountBlocked: input.amountBlocked ?? expectedBlocked(input.sharesApplied, input.issuePrice),
    sharesApplied: input.sharesApplied,
    issuePrice: input.issuePrice,
    lotSize: input.lotSize,
    broker: input.broker?.trim() || undefined,
    reference: input.reference?.trim() || undefined,
    notes: input.notes?.trim() || undefined,
    // Moving the application date moves the countdown, unless the person had already answered.
    allotmentDue: before.outcome ? before.allotmentDue : allotmentDueFrom(input.appliedDate),
  });
}

/** Postpone the allotment question (the person has not heard yet). */
export async function postponeAllotment(repo: Repo, id: string, date: string): Promise<Ipo> {
  if (!isValidDate(date)) problem('date', 'Use a real date.');
  return repo.saveRecord<Ipo>('ipos', id, { allotmentDue: date });
}

const allotTxId = (ipoId: string): string => `ipoallot_${ipoId}`;

export interface AllotInput {
  sharesAllotted: number;
  allotPrice: Paise;
  totalCost: Paise;
  date: string;
  time: string;
  plan?: 'hold' | 'sell';
  sellOn?: string;
}

/** The person confirms the shares were allotted: they become a holding and the cost leaves the bank. */
export async function recordAllotment(repo: Repo, id: string, input: AllotInput): Promise<Ipo> {
  const ipo = (await repo.db.ipos.get(id)) as Ipo | undefined;
  if (!ipo) throw new Error('That application no longer exists.');
  if (ipo.outcome === 'allotted') throw new Error('This application already has its allotment recorded.');
  if (!Number.isInteger(input.sharesAllotted) || input.sharesAllotted <= 0) problem('sharesAllotted', 'Enter how many shares were allotted.');
  if (input.sharesAllotted > ipo.sharesApplied) problem('sharesAllotted', 'More shares were allotted than were applied for.');
  if (!isPaise(input.allotPrice) || input.allotPrice <= 0) problem('allotPrice', 'Enter the allotment price per share.');
  if (!isPaise(input.totalCost) || input.totalCost <= 0) problem('totalCost', 'Enter the total cost.');
  if (!isValidDate(input.date)) problem('date', 'Use a real date.');
  if (input.plan === 'sell' && input.sellOn && !isValidDate(input.sellOn)) problem('sellOn', 'Use a real date for the reminder.');

  // The holding keeps the shares, so cost, charges and profit use the same average-cost engine as any trade.
  const investmentId = ipo.investmentId ?? `inv_ipo_${ipo.id}`;
  const existing = await repo.db.investments.get(investmentId);
  if (!existing) {
    await repo.createRecord<Investment>('investments', { id: investmentId, kind: 'ipo', name: ipo.company });
  } else if (existing.deletedAt) {
    await repo.saveRecord<Investment>('investments', investmentId, { deletedAt: null });
  }

  const { tx } = await repo.addTransactionOnce({
    id: allotTxId(ipo.id),
    type: 'investment_contribution',
    title: `${ipo.company} IPO allotment`,
    amount: input.totalCost,
    date: input.date,
    time: input.time,
    pool: 'bank',
    investmentId,
    ipoId: ipo.id,
    units: sharesToUnits(input.sharesAllotted),
    notes: ipo.reference ? `Reference ${ipo.reference}` : undefined,
  });
  // A retry after the person deleted the entry brings it back rather than leaving the holding empty.
  if (tx.deletedAt) await repo.restoreTransaction(tx.id);

  return repo.saveRecord<Ipo>('ipos', id, {
    outcome: 'allotted',
    outcomeDate: input.date,
    sharesAllotted: input.sharesAllotted,
    allotPrice: input.allotPrice,
    allotCost: input.totalCost,
    investmentId,
    allotTxId: tx.id,
    plan: input.plan,
    sellOn: input.plan === 'sell' ? input.sellOn : undefined,
  });
}

/** The person confirms the application was not allotted. The money stays "blocked" until they say it came back. */
export async function recordNotAllotted(repo: Repo, id: string, date: string): Promise<Ipo> {
  if (!isValidDate(date)) problem('date', 'Use a real date.');
  return repo.saveRecord<Ipo>('ipos', id, { outcome: 'not_allotted', outcomeDate: date, refundedDate: undefined });
}

export async function recordRefundReceived(repo: Repo, id: string, date: string): Promise<Ipo> {
  if (!isValidDate(date)) problem('date', 'Use a real date.');
  const ipo = (await repo.db.ipos.get(id)) as Ipo | undefined;
  if (ipo?.outcome !== 'not_allotted') problem('date', 'Only a non-allotted application has a refund to record.');
  return repo.saveRecord<Ipo>('ipos', id, { refundedDate: date });
}

/** Undo a wrong answer. An allotment with sales recorded can't be undone: delete the sales first. */
export async function reopenIpo(repo: Repo, id: string): Promise<Ipo> {
  const ipo = (await repo.db.ipos.get(id)) as Ipo | undefined;
  if (!ipo) throw new Error('That application no longer exists.');
  if (ipo.outcome === 'allotted' && ipo.investmentId) {
    const sales = (await repo.db.transactions.where('type').equals('investment_redemption').toArray()).filter((t) => t.investmentId === ipo.investmentId && !t.deletedAt);
    if (sales.length > 0) problem('outcome', 'Delete the recorded sales first, then the allotment can be undone.');
    if (ipo.allotTxId) await repo.deleteTransaction(ipo.allotTxId);
  }
  return repo.saveRecord<Ipo>('ipos', id, {
    outcome: undefined,
    outcomeDate: undefined,
    refundedDate: undefined,
    sharesAllotted: undefined,
    allotPrice: undefined,
    allotCost: undefined,
    allotTxId: undefined,
    plan: undefined,
    sellOn: undefined,
  });
}

/** Hold, or sell on a date (a reminder: nothing is sold until the person records the sale). */
export async function setPlan(repo: Repo, id: string, plan: 'hold' | 'sell', sellOn?: string): Promise<Ipo> {
  if (plan === 'sell' && (!sellOn || !isValidDate(sellOn))) problem('sellOn', 'Pick the day to be reminded.');
  return repo.saveRecord<Ipo>('ipos', id, { plan, sellOn: plan === 'sell' ? sellOn : undefined });
}

export interface SaleInput {
  shares: number;
  /** Sale price per share, in paise. */
  price: Paise;
  date: string;
  time: string;
  charges: ChargeBreakdown;
  notes?: string;
}

/** Whole shares held on a date (after every sale before it, optionally ignoring one sale being edited). */
export async function sharesHeldOn(repo: Repo, investmentId: string, date: string, ignoreTxId?: string): Promise<number> {
  const all = (await repo.db.transactions.toArray()).filter((t) => t.id !== ignoreTxId);
  return Math.round(unitsToShares(replayHolding(investmentId, all, date).holding.units));
}

export function checkSale(input: SaleInput, held: number): void {
  if (!Number.isInteger(input.shares) || input.shares <= 0) problem('shares', 'Enter how many shares were sold.');
  if (input.shares > held) problem('shares', `Only ${held} share${held === 1 ? ' is' : 's are'} held on that date.`);
  if (!isPaise(input.price) || input.price <= 0) problem('price', 'Enter the sale price per share.');
  if (!isValidDate(input.date)) problem('date', 'Use a real sale date.');
  for (const [key, value] of Object.entries(input.charges)) {
    if (value !== undefined && (!isPaise(value) || value < 0)) problem(key, 'Charges can’t be negative.');
  }
  const gross = Math.round(input.shares * input.price);
  if (sumCharges(input.charges) > gross) problem('charges', 'The charges are more than the sale amount.');
}

/** A partial sale of an allotted IPO: the actual date, price and quantity, with every charge itemised. */
export async function recordSale(repo: Repo, ipoId: string, input: SaleInput, editingTxId?: string): Promise<Transaction> {
  const ipo = (await repo.db.ipos.get(ipoId)) as Ipo | undefined;
  if (!ipo || ipo.outcome !== 'allotted' || !ipo.investmentId) throw new Error('Record the allotment before recording a sale.');
  const held = await sharesHeldOn(repo, ipo.investmentId, input.date, editingTxId);
  checkSale(input, held);
  const total = sumCharges(input.charges);
  const patch = {
    title: `Sold ${input.shares} ${ipo.company}`,
    amount: Math.round(input.shares * input.price),
    date: input.date,
    time: input.time,
    pool: 'bank' as const,
    investmentId: ipo.investmentId,
    ipoId: ipo.id,
    units: sharesToUnits(input.shares),
    notes: input.notes?.trim() || undefined,
    detail: { charges: total, chargeBreakdown: total > 0 ? input.charges : undefined },
  };
  const tx = editingTxId ? await repo.updateTransaction(editingTxId, patch) : await repo.addTransaction({ type: 'investment_redemption', ...patch });
  // The sale answers a pending "were the shares sold?" question.
  if (ipo.sellOn && ipo.sellOn <= input.date) await repo.saveRecord<Ipo>('ipos', ipo.id, { sellOn: undefined });
  return tx;
}

/** Moves some of an IPO's profit from the Bank to Savings or Cash, remembered against that IPO. */
export async function moveIpoProfit(repo: Repo, ipoId: string, input: { amount: Paise; toPool: 'savings' | 'cash'; date: string; time: string }): Promise<Transaction> {
  const ipo = (await repo.db.ipos.get(ipoId)) as Ipo | undefined;
  if (!ipo) throw new Error('That application was not found.');
  if (!isPaise(input.amount) || input.amount <= 0) problem('amount', 'Enter how much of the profit to move.');
  if (!isValidDate(input.date)) problem('date', 'Use a real date.');
  return repo.addTransaction({
    type: 'transfer',
    title: `${ipo.company} profit to ${input.toPool === 'savings' ? 'Savings' : 'Cash'}`,
    amount: input.amount,
    pool: 'bank',
    toPool: input.toPool,
    ipoId: ipo.id,
    date: input.date,
    time: input.time,
  });
}

export { SCALE, paiseToScaledPrice };
