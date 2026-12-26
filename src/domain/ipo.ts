import { addDays } from './dates';
import { replayHolding, SCALE, valueOf } from './investments';
import type { Paise } from './money';
import type { Ipo, IpoStage, Transaction } from './types';
import { IPO_ALLOTMENT_DAYS } from './types';

/** Shares are whole numbers; the holding engine counts units in 1/10,000ths. */
export const sharesToUnits = (shares: number): number => Math.round(shares * SCALE);
export const unitsToShares = (units: number): number => units / SCALE;
/** A price per share in paise, as the engine's scaled price (rupees × 10,000). */
export const paiseToScaledPrice = (paisePerShare: Paise): number => Math.round(paisePerShare * 100);

export const allotmentDueFrom = (appliedDate: string): string => addDays(appliedDate, IPO_ALLOTMENT_DAYS);

/** Days from `today` until `date`; negative once it has passed. */
export function daysUntil(today: string, date: string): number {
  const ms = Date.parse(`${date}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`);
  return Math.round(ms / 86_400_000);
}

/** The cost the application is expected to need: shares × price. */
export const expectedBlocked = (shares: number, pricePaise: Paise): Paise => Math.round(shares * pricePaise);

export interface IpoView {
  ipo: Ipo;
  stage: IpoStage;
  /** Money still blocked for this application. Never an expense. */
  blocked: Paise;
  sharesAllotted: number;
  sharesHeld: number;
  sharesSold: number;
  cost: Paise;
  /** Cost of the shares still held. */
  heldCost: Paise;
  proceeds: Paise;
  charges: Paise;
  /** Sale proceeds less the cost of what was sold, before charges. */
  grossPL: Paise;
  /** After charges. Realised only; the value of shares still held is kept apart. */
  netPL: Paise;
  /** Value of shares still held at the latest manual price, or null when none was entered. */
  unrealised: Paise | null;
  /** What the person is being asked now, if anything. */
  prompt: 'allotment' | 'sell' | null;
  /** Allotment countdown in days (negative once due); null after the outcome is known. */
  daysToAllotment: number | null;
}

export interface IpoContext {
  txs: Transaction[];
  today: string;
  /** Latest manual price per share in paise, by investment id. */
  prices?: Map<string, Paise>;
}

/** Transfers the person made to move this IPO's profit out of the Bank, newest last. */
export function profitMoves(ipoId: string, txs: Transaction[]): Transaction[] {
  return txs
    .filter((t) => t.type === 'transfer' && t.ipoId === ipoId && !t.deletedAt)
    .sort((a, b) => `${a.date}${a.time}`.localeCompare(`${b.date}${b.time}`));
}

/** Blocked while waiting for an answer, and for a non-allotted application until the refund truly arrived. */
export function blockedAmount(ipo: Ipo): Paise {
  if (ipo.deletedAt) return 0;
  if (!ipo.outcome) return ipo.amountBlocked;
  if (ipo.outcome === 'not_allotted' && !ipo.refundedDate) return ipo.amountBlocked;
  return 0;
}

export function viewIpo(ipo: Ipo, ctx: IpoContext): IpoView {
  const allotted = ipo.outcome === 'allotted';
  const holding = allotted && ipo.investmentId ? replayHolding(ipo.investmentId, ctx.txs).holding : null;
  const sharesAllotted = allotted ? (ipo.sharesAllotted ?? 0) : 0;
  const sharesHeld = holding ? Math.round(unitsToShares(holding.units)) : 0;
  const sharesSold = allotted ? Math.max(0, sharesAllotted - sharesHeld) : 0;
  const gross = holding ? holding.realised + holding.charges : 0;
  const price = ipo.investmentId ? ctx.prices?.get(ipo.investmentId) : undefined;
  const unrealised = holding && holding.units > 0 && price !== undefined ? valueOf(holding.units, paiseToScaledPrice(price)) - holding.cost : null;

  let stage: IpoStage;
  if (!ipo.outcome) stage = ctx.today >= ipo.allotmentDue ? 'allotment_pending' : 'applied';
  else if (ipo.outcome === 'not_allotted') stage = ipo.refundedDate ? 'refunded' : 'refund_pending';
  else if (sharesHeld === 0 && sharesSold > 0) stage = 'sold';
  else if (sharesSold > 0) stage = 'partially_sold';
  else if (ipo.plan === 'sell' && ipo.sellOn) stage = 'sell_scheduled';
  else if (ipo.plan === 'hold') stage = 'holding';
  else stage = 'allotted';

  let prompt: IpoView['prompt'] = null;
  if (!ipo.outcome && ctx.today >= ipo.allotmentDue) prompt = 'allotment';
  else if (allotted && sharesHeld > 0 && ipo.plan === 'sell' && ipo.sellOn && ipo.sellOn <= ctx.today) prompt = 'sell';

  return {
    ipo,
    stage,
    blocked: blockedAmount(ipo),
    sharesAllotted,
    sharesHeld,
    sharesSold,
    cost: allotted ? (ipo.allotCost ?? 0) : 0,
    heldCost: holding?.cost ?? 0,
    proceeds: holding?.proceeds ?? 0,
    charges: holding?.charges ?? 0,
    grossPL: gross,
    netPL: holding?.realised ?? 0,
    unrealised,
    prompt,
    daysToAllotment: ipo.outcome ? null : daysUntil(ctx.today, ipo.allotmentDue),
  };
}

export const STAGE_LABEL: Record<IpoStage, string> = {
  applied: 'Applied',
  allotment_pending: 'Allotment pending',
  allotted: 'Allotted',
  not_allotted: 'Not allotted',
  refund_pending: 'Refund pending',
  refunded: 'Refunded',
  holding: 'Holding',
  sell_scheduled: 'Sell scheduled',
  partially_sold: 'Partially sold',
  sold: 'Sold and closed',
};

export interface TimelineStep {
  stage: IpoStage;
  label: string;
  state: 'done' | 'current' | 'upcoming';
}

const MAIN: IpoStage[] = ['applied', 'allotment_pending'];
const ALLOTTED: IpoStage[] = ['allotted', 'holding', 'sell_scheduled', 'partially_sold', 'sold'];
const NOT_ALLOTTED: IpoStage[] = ['not_allotted', 'refund_pending', 'refunded'];

/**
 * The status timeline for one application. Before the outcome is known the two possible endings are
 * both shown as upcoming; afterwards only the branch that applies is drawn.
 */
export function timeline(view: IpoView): TimelineStep[] {
  const { stage, ipo } = view;
  const chain: IpoStage[] = !ipo.outcome ? [...MAIN, 'allotted', 'not_allotted'] : ipo.outcome === 'allotted' ? [...MAIN, ...ALLOTTED] : [...MAIN, ...NOT_ALLOTTED];

  // Where the application stands on the chain. Not allotted passes through its own first step.
  let at = chain.indexOf(stage);
  if (!ipo.outcome && (stage === 'applied' || stage === 'allotment_pending')) at = chain.indexOf(stage);
  if (ipo.outcome === 'not_allotted' && stage === 'refund_pending') at = chain.indexOf('refund_pending');

  const steps = chain.map((s, i): TimelineStep => {
    let state: TimelineStep['state'] = i < at ? 'done' : i === at ? 'current' : 'upcoming';
    // Branches that were skipped over (sell scheduled when the person just held) still read as passed.
    if (ipo.outcome === 'allotted' && s === 'sell_scheduled' && i < at && !ipo.sellOn && ipo.plan !== 'sell') state = 'done';
    if (stage === 'sold' && i === at) state = 'done';
    if (stage === 'refunded' && i === at) state = 'done';
    return { stage: s, label: STAGE_LABEL[s], state };
  });
  return steps;
}

export const isOpenIpo = (view: IpoView): boolean => view.stage !== 'sold' && view.stage !== 'refunded';

/** Total money currently blocked across all IPO applications. */
export const totalBlocked = (ipos: Ipo[]): Paise => ipos.reduce((sum, i) => sum + blockedAmount(i), 0);
