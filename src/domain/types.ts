import type { Paise } from './money';

export type Mode = 'dummy' | 'real';

export type PoolId = 'bank' | 'cash' | 'savings' | 'investments';

export type TxType =
  | 'expense'
  | 'income'
  | 'investment_contribution'
  | 'investment_redemption'
  | 'investment_return'
  | 'transfer'
  | 'refund'
  | 'liability_create'
  | 'liability_repay'
  | 'adjustment'
  | 'opening';

export type PaymentMethod = 'upi' | 'card' | 'credit_card' | 'cash' | 'bank' | 'other';

export type FundingSource =
  | 'current_salary'
  | 'previous_savings'
  | 'investment_proceeds'
  | 'ipo_proceeds'
  | 'gift'
  | 'other';

/**
 * posted    counted in every total
 * pending   expected but not confirmed yet (recurring items, expected income)
 * reserved  funds blocked, e.g. an IPO bid, not yet an investment
 * cancelled skipped or released (an unallotted IPO bid, a skipped recurring item)
 */
export type TxStatus = 'posted' | 'pending' | 'reserved' | 'cancelled';

export type Reflection = 'worth_it' | 'regret' | 'neutral';

export interface Base {
  /** Stable hidden identity. Never changes when a record is edited. */
  id: string;
  createdAt: number;
  updatedAt: number;
  /** Set when soft-deleted; the record is kept so the deletion can sync and be undone. */
  deletedAt?: number | null;
}

export interface CategorySplit {
  categoryId: string;
  amount: Paise;
}

export interface TxDetail {
  /** Investment redemption: cost basis of what was sold (derived from the holding's history). */
  costBasis?: Paise;
  /** Investment redemption: selling charges that reduce realised profit. */
  charges?: Paise;
  /** Investment purchase: fees already included in the amount. */
  fees?: Paise;
  /** Planned purchase: what the plan estimated, kept beside the real amount. */
  estimated?: Paise;
  /** IPO: the amount that was blocked when applying. */
  appliedAmount?: Paise;
}

export interface Transaction extends Base {
  type: TxType;
  title?: string;
  /** Always a positive magnitude (adjustments may be signed). null = not entered yet. */
  amount: Paise | null;
  date: string;
  time: string;
  categoryId?: string;
  /** Optional per-category amounts. When present they must add up to `amount`. */
  splits?: CategorySplit[];
  paymentMethod?: PaymentMethod;
  fundingSource?: FundingSource;
  /** The pool money leaves (expense, transfer, contribution) or arrives in (income, redemption). */
  pool?: PoolId;
  /** Transfers only: the pool money arrives in. */
  toPool?: PoolId;
  /** Liability events, credit-card purchases and opening liability balances. */
  liabilityId?: string;
  incomeSource?: string;
  /** Salary credits: the month this salary pays for (defaults to the month received). */
  salaryMonth?: string;
  /** e.g. a refund pointing at the expense it reverses. */
  linkedId?: string;
  /** Investment events: which holding this belongs to. */
  investmentId?: string;
  /** Investment events: units bought or sold, as a whole number of 1/10,000ths of a unit. */
  units?: number;
  /** Recurring occurrences: the template and the due date this item stands for. */
  recurringId?: string;
  dueDate?: string;
  /** Contribution counted toward a goal (a record counts toward one goal at most). */
  goalId?: string;
  /** Created from a planner item. */
  plannerId?: string;
  detail?: TxDetail;
  description?: string;
  notes?: string;
  /** Id of a locally stored (and synced) photo. */
  imageRef?: string;
  /** A link to a picture on the web, shown as a small thumbnail. */
  imageUrl?: string;
  reflection?: Reflection;
  status: TxStatus;
}

export interface Category extends Base {
  name: string;
  kind: 'expense' | 'income';
  color: string;
  icon: string;
  disabled?: boolean;
  sort: number;
}

export interface Settings extends Base {
  /** Always "app". */
  id: 'app';
  /** First day of tracking; months before it are ignored for salary carry-over. */
  trackingStart: string;
  /** Previous Savings that already existed on the tracking start date. */
  openingPreviousSavings: Paise;
  /** Purchases at or above this are asked about after a month. Default ₹1,000. */
  reflectionThreshold?: Paise;
  notifyBudget?: boolean;
  notifyReflection?: boolean;
}

export const DEFAULT_REFLECTION_THRESHOLD: Paise = 100000;

export interface HistoryEntry extends Base {
  collection: string;
  recordId: string;
  at: number;
  reason: 'edit' | 'delete' | 'restore' | 'conflict' | 'import';
  before: unknown;
  after: unknown;
}

// ---- Budgets ------------------------------------------------------------------------------------

export interface Budget extends Base {
  /** `budget_${month}` */
  month: string;
  /** Optional overall figure. Anything not given to a category stays unallocated. */
  total: Paise | null;
  allocations: Record<string, Paise>;
}

// ---- Liabilities --------------------------------------------------------------------------------

export type LiabilityKind = 'credit_card' | 'loan' | 'borrowed' | 'other';

export interface Liability extends Base {
  name: string;
  kind: LiabilityKind;
  note?: string;
  closed?: boolean;
}

export const DEFAULT_LIABILITIES: { id: string; name: string; kind: LiabilityKind }[] = [
  { id: 'credit_card', name: 'Credit card', kind: 'credit_card' },
  { id: 'loan', name: 'Loan', kind: 'loan' },
  { id: 'personal', name: 'Borrowed from people', kind: 'borrowed' },
  { id: 'other', name: 'Other debt', kind: 'other' },
];

export const LIABILITY_KINDS: { id: LiabilityKind; name: string }[] = [
  { id: 'credit_card', name: 'Credit card' },
  { id: 'loan', name: 'Loan' },
  { id: 'borrowed', name: 'Borrowed from friends or family' },
  { id: 'other', name: 'Other debt' },
];

// ---- Investments --------------------------------------------------------------------------------

export type InvestmentKind = 'ipo' | 'stock' | 'mutual_fund' | 'sip' | 'other';

export interface IpoInfo {
  appliedAmount: Paise;
  appliedDate: string;
  status: 'applied' | 'allotted' | 'not_allotted';
  /** Scaled 1/10,000 (units and prices). */
  allottedUnits?: number;
  allotPrice?: number;
  listingPrice?: number;
}

export interface Investment extends Base {
  kind: InvestmentKind;
  name: string;
  symbol?: string;
  note?: string;
  ipo?: IpoInfo;
  closed?: boolean;
}

export const INVESTMENT_KINDS: { id: InvestmentKind; name: string }[] = [
  { id: 'stock', name: 'Stock' },
  { id: 'mutual_fund', name: 'Mutual fund' },
  { id: 'sip', name: 'SIP' },
  { id: 'ipo', name: 'IPO' },
  { id: 'other', name: 'Other' },
];

/** A dated manual price (or NAV). `price` is rupees per unit, scaled by 10,000. */
export interface Valuation extends Base {
  investmentId: string;
  date: string;
  price: number;
}

// ---- Planner ------------------------------------------------------------------------------------

export type PlannerKind = 'purchase' | 'goal' | 'savings_plan' | 'task' | 'activity';
export type PlannerStatus = 'open' | 'in_progress' | 'done' | 'purchased';

export interface PlannerItem extends Base {
  kind: PlannerKind;
  title: string;
  status: PlannerStatus;
  /** Purchases: what it is expected to cost. */
  estimate?: Paise;
  /** Purchases: what it really cost once bought. */
  actual?: Paise;
  /** Goals and savings plans. */
  targetAmount?: Paise;
  targetDate?: string;
  /** Tasks and activities. */
  dueDate?: string;
  categoryId?: string;
  notes?: string;
  /** The single expense created when a purchase was marked bought. */
  expenseId?: string;
  /** Goals: progress entered by hand, on top of linked contributions. */
  manualProgress?: Paise;
}

export const PLANNER_KINDS: { id: PlannerKind; name: string }[] = [
  { id: 'purchase', name: 'Purchase' },
  { id: 'goal', name: 'Financial goal' },
  { id: 'savings_plan', name: 'Savings plan' },
  { id: 'task', name: 'Task' },
  { id: 'activity', name: 'Activity or event' },
];

// ---- Recurring ----------------------------------------------------------------------------------

export type RecurringFlow = 'expense' | 'income' | 'investment';
export type Frequency = 'weekly' | 'monthly' | 'quarterly' | 'yearly';

export interface RecurringTemplate extends Base {
  flow: RecurringFlow;
  title?: string;
  amount?: Paise | null;
  categoryId?: string;
  frequency: Frequency;
  /** The next date an occurrence is due. */
  nextDue: string;
  /** Day of the month the template was started on, so "31st" stays the 31st where the month allows. */
  anchorDay: number;
  endDate?: string;
  paymentMethod?: PaymentMethod;
  fundingSource?: FundingSource;
  description?: string;
  investmentId?: string;
  incomeSource?: string;
  status: 'active' | 'paused' | 'completed';
  /** Expenses only: record automatically instead of waiting for confirmation. */
  autoRecord?: boolean;
}

export const FREQUENCIES: { id: Frequency; name: string }[] = [
  { id: 'weekly', name: 'Every week' },
  { id: 'monthly', name: 'Every month' },
  { id: 'quarterly', name: 'Every 3 months' },
  { id: 'yearly', name: 'Every year' },
];

// ---- No-spend days, notices ---------------------------------------------------------------------

/** The person's own word on a day: "I did spend" overrides detection, "no spend" confirms it. */
export interface DayFlag extends Base {
  /** `day_${date}` */
  date: string;
  kind: 'spend' | 'no_spend';
}

/** A dismissed or snoozed prompt, so the same one is never raised twice. */
export interface NoticeState extends Base {
  key: string;
  state: 'dismissed' | 'snoozed';
  until?: number;
}

// ---- Constants ----------------------------------------------------------------------------------

export const POOLS: { id: PoolId; name: string }[] = [
  { id: 'bank', name: 'Bank' },
  { id: 'cash', name: 'Cash' },
  { id: 'savings', name: 'Savings' },
  { id: 'investments', name: 'Investments' },
];

export const PAYMENT_METHODS: { id: PaymentMethod; name: string }[] = [
  { id: 'upi', name: 'UPI' },
  { id: 'card', name: 'Debit card' },
  { id: 'credit_card', name: 'Credit card' },
  { id: 'cash', name: 'Cash' },
  { id: 'bank', name: 'Bank transfer' },
  { id: 'other', name: 'Other' },
];

export const FUNDING_SOURCES: { id: FundingSource; name: string }[] = [
  { id: 'current_salary', name: 'Current salary' },
  { id: 'previous_savings', name: 'Previous savings' },
  { id: 'investment_proceeds', name: 'Investment proceeds' },
  { id: 'ipo_proceeds', name: 'IPO proceeds' },
  { id: 'gift', name: 'Gift' },
  { id: 'other', name: 'Other' },
];

export const REFLECTIONS: { id: Reflection; name: string; hint: string }[] = [
  { id: 'worth_it', name: 'Worth it', hint: 'Good purchase' },
  { id: 'neutral', name: 'Undecided', hint: 'Neutral' },
  { id: 'regret', name: 'Regret', hint: 'Unnecessary or impulsive' },
];
