import { DEFAULT_CATEGORIES, SALARY_CATEGORY_ID } from '../domain/categories';
import { addDays, addMonths, daysInMonth, monthKeyOf, monthsBetween } from '../domain/dates';
import { rupees } from '../domain/money-helpers';
import type { Budget, Category, FundingSource, Investment, Liability, PaymentMethod, PlannerItem, RecurringTemplate, Settings, Transaction, Valuation } from '../domain/types';
import { DEFAULT_LIABILITIES, POOLS } from '../domain/types';
import { getMeta, setMeta, type FinanceDB } from './db';

export const TRACKING_START = '2026-09-01';
/** Each pool starts at ₹10 so nothing begins at zero; the person edits these on day one. */
export const DEFAULT_OPENING = rupees(10);

const SEEDED_KEY = 'seeded';

function categorySeed(): Category[] {
  // updatedAt = 0 on purpose: if another device already holds an edited version of the same
  // category, that version wins the next sync instead of being overwritten by this default.
  return DEFAULT_CATEGORIES.map((c, i) => ({ ...c, sort: i, createdAt: 0, updatedAt: 0 }));
}

function settingsSeed(): Settings {
  return { id: 'app', trackingStart: TRACKING_START, openingPreviousSavings: 0, createdAt: 0, updatedAt: 0 };
}

function liabilitySeed(): Liability[] {
  return DEFAULT_LIABILITIES.map((l) => ({ ...l, createdAt: 0, updatedAt: 0 }));
}

function openingSeed(amounts: Record<string, number>): Transaction[] {
  return POOLS.map((p) => ({
    id: `opening_${p.id}`,
    type: 'opening' as const,
    title: `Opening balance · ${p.name}`,
    amount: amounts[p.id],
    date: TRACKING_START,
    time: '00:00',
    pool: p.id,
    status: 'posted' as const,
    createdAt: 0,
    updatedAt: 0,
  }));
}

/** First run of Real mode: categories, tracking start and ₹10 openings. Safe to run on every device. */
export async function seedReal(db: FinanceDB, queue: boolean): Promise<void> {
  if (await getMeta<boolean>(db, SEEDED_KEY)) return;
  const txs = openingSeed({ bank: DEFAULT_OPENING, cash: DEFAULT_OPENING, savings: DEFAULT_OPENING, investments: DEFAULT_OPENING });
  const cats = categorySeed();
  const settings = settingsSeed();
  const liabilities = liabilitySeed();
  await db.transaction('rw', [db.transactions, db.categories, db.settings, db.liabilities, db.outbox, db.meta], async () => {
    await db.categories.bulkPut(cats);
    await db.liabilities.bulkPut(liabilities);
    await db.settings.put(settings);
    await db.transactions.bulkPut(txs);
    if (queue) {
      const at = Date.now();
      await db.outbox.bulkPut([
        ...cats.map((c) => ({ key: `categories:${c.id}`, collection: 'categories' as const, recordId: c.id, op: 'upsert' as const, at })),
        ...liabilities.map((l) => ({ key: `liabilities:${l.id}`, collection: 'liabilities' as const, recordId: l.id, op: 'upsert' as const, at })),
        { key: 'settings:app', collection: 'settings' as const, recordId: 'app', op: 'upsert' as const, at },
        ...txs.map((t) => ({ key: `transactions:${t.id}`, collection: 'transactions' as const, recordId: t.id, op: 'upsert' as const, at })),
      ]);
    }
    await setMeta(db, SEEDED_KEY, true);
  });
}

// ---- Dummy mode ------------------------------------------------------------------------------

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface Sample {
  title: string;
  category: string;
  min: number;
  max: number;
  method: PaymentMethod;
}

const SAMPLES: Sample[] = [
  { title: 'Masala dosa breakfast', category: 'cat_food', min: 90, max: 220, method: 'upi' },
  { title: 'Office lunch', category: 'cat_food', min: 140, max: 320, method: 'upi' },
  { title: 'Evening samosas', category: 'cat_junk_food', min: 40, max: 160, method: 'cash' },
  { title: 'Weekend pizza', category: 'cat_junk_food', min: 350, max: 780, method: 'card' },
  { title: 'Vegetables and fruit', category: 'cat_grocery', min: 220, max: 640, method: 'upi' },
  { title: 'Monthly groceries', category: 'cat_grocery', min: 1800, max: 3400, method: 'bank' },
  { title: 'Pharmacy', category: 'cat_health', min: 120, max: 780, method: 'upi' },
  { title: 'Badminton court', category: 'cat_sports', min: 200, max: 450, method: 'upi' },
  { title: 'Metro recharge', category: 'cat_transport', min: 200, max: 500, method: 'upi' },
  { title: 'Auto to station', category: 'cat_transport', min: 60, max: 180, method: 'cash' },
  { title: 'Running shoes', category: 'cat_shopping', min: 1800, max: 4200, method: 'credit_card' },
  { title: 'Cinema tickets', category: 'cat_entertainment', min: 380, max: 760, method: 'upi' },
  { title: 'Online course', category: 'cat_education', min: 499, max: 1999, method: 'card' },
  { title: 'Electricity bill', category: 'cat_bills', min: 900, max: 1800, method: 'bank' },
  { title: 'Phone recharge', category: 'cat_bills', min: 299, max: 599, method: 'upi' },
  { title: 'Haircut', category: 'cat_personal_care', min: 150, max: 400, method: 'cash' },
  { title: 'Weekend trip fuel', category: 'cat_travel', min: 600, max: 1800, method: 'upi' },
  { title: 'Gift for a friend', category: 'cat_misc', min: 300, max: 1200, method: 'upi' },
];

export interface DummyData {
  txs: Transaction[];
  categories: Category[];
  settings: Settings;
  liabilities: Liability[];
  investments: Investment[];
  valuations: Valuation[];
  budgets: Budget[];
  planner: PlannerItem[];
  recurring: RecurringTemplate[];
}

/** Rupees per unit and units are both scaled by 10,000; this is the whole-unit count for an amount. */
function unitsFor(amountPaise: number, priceScaled: number): number {
  return Math.round((amountPaise * 1_000_000) / priceScaled);
}
const priceOf = (rupeesPerUnit: number): number => Math.round(rupeesPerUnit * 10_000);

/**
 * Fictional sample data for Dummy mode, spread from the tracking start up to `today`.
 * Deterministic, so the sample looks the same every time it is generated.
 */
export function generateDummyData(today: string, startDate: string = TRACKING_START): DummyData {
  const rand = mulberry32(20260901);
  const pick = <T,>(items: T[]): T => items[Math.floor(rand() * items.length)];
  const between = (min: number, max: number): number => Math.round(min + rand() * (max - min));
  const txs: Transaction[] = [];
  let n = 0;
  const add = (t: Omit<Transaction, 'id' | 'createdAt' | 'updatedAt' | 'status'> & { status?: Transaction['status'] }): string => {
    n += 1;
    const id = `dummy_${String(n).padStart(4, '0')}`;
    txs.push({ status: 'posted', ...t, id, createdAt: 1, updatedAt: 1 } as Transaction);
    return id;
  };
  const time = () => `${String(between(8, 21)).padStart(2, '0')}:${String(between(0, 59)).padStart(2, '0')}`;
  const base = { createdAt: 1, updatedAt: 1 };

  const openings = { bank: rupees(25000), cash: rupees(3000), savings: rupees(40000), investments: rupees(60000) };
  for (const t of openingSeed(openings)) add({ ...t, date: startDate });
  add({ type: 'opening', title: 'Opening card dues', amount: rupees(4200), date: startDate, time: '00:00', liabilityId: 'credit_card' });
  add({ type: 'opening', title: 'Opening loan dues', amount: rupees(18000), date: startDate, time: '00:00', liabilityId: 'loan' });

  const investments: Investment[] = [
    { id: 'inv_index', kind: 'mutual_fund', name: 'Nifty index fund', note: 'Monthly SIP', ...base },
    { id: 'inv_stock', kind: 'stock', name: 'Harbor Steel Ltd', symbol: 'HRBR', ...base },
    { id: 'inv_ipo_done', kind: 'ipo', name: 'Meridian Foods IPO', ipo: { appliedAmount: rupees(15000), appliedDate: addDays(startDate, 40), status: 'allotted', allottedUnits: 60 * 10_000, allotPrice: priceOf(240), listingPrice: priceOf(268) }, ...base },
  ];
  const valuations: Valuation[] = [];
  const nav = (month: string) => 200 + monthsBetween(monthKeyOf(startDate), month).length * 3.4;

  const lastMonth = monthKeyOf(today);
  const months = monthsBetween(monthKeyOf(startDate), lastMonth);
  let stockBought = false;
  let stockSold = false;
  for (const month of months) {
    const first = `${month}-01`;
    const [y, m] = month.split('-').map(Number);
    const lastDay = month === lastMonth ? Number(today.slice(8, 10)) : daysInMonth(y, m);
    const dateOf = (day: number) => `${month}-${String(Math.min(day, lastDay)).padStart(2, '0')}`;

    if (first <= today) {
      add({ type: 'income', title: 'Salary', amount: rupees(65000), date: first, time: '09:30', categoryId: SALARY_CATEGORY_ID, pool: 'bank', incomeSource: 'Northwind Studio', paymentMethod: 'bank' });
    }
    if (lastDay >= 12) add({ type: 'income', title: 'Freelance logo work', amount: rupees(between(3000, 9000)), date: dateOf(12), time: '16:10', categoryId: 'inc_freelance', pool: 'bank' });
    if (lastDay >= 5) add({ type: 'transfer', title: 'Cash withdrawal', amount: rupees(2000), date: dateOf(5), time: '11:00', pool: 'bank', toPool: 'cash' });
    if (lastDay >= 7) add({ type: 'transfer', title: 'Set aside', amount: rupees(5000), date: dateOf(7), time: '10:15', pool: 'bank', toPool: 'savings' });
    if (lastDay >= 8) {
      const price = priceOf(nav(month));
      add({ type: 'investment_contribution', title: 'Index fund SIP', amount: rupees(5000), date: dateOf(8), time: '10:00', pool: 'bank', fundingSource: 'current_salary', investmentId: 'inv_index', units: unitsFor(rupees(5000), price) });
      valuations.push({ id: `val_index_${month}`, investmentId: 'inv_index', date: dateOf(8), price, ...base });
    }
    if (lastDay >= 16 && !stockBought && months.indexOf(month) >= 1) {
      stockBought = true;
      add({ type: 'investment_contribution', title: 'Bought Harbor Steel', amount: rupees(12000), date: dateOf(16), time: '11:20', pool: 'bank', fundingSource: 'previous_savings', investmentId: 'inv_stock', units: unitsFor(rupees(12000), priceOf(120)), detail: { fees: rupees(18) } });
      valuations.push({ id: `val_stock_${month}`, investmentId: 'inv_stock', date: dateOf(16), price: priceOf(120), ...base });
    } else if (lastDay >= 18 && stockBought && !stockSold && months.indexOf(month) >= 2) {
      stockSold = true;
      add({ type: 'investment_redemption', title: 'Sold some Harbor Steel', amount: rupees(3300), date: dateOf(18), time: '14:05', pool: 'bank', investmentId: 'inv_stock', units: unitsFor(rupees(3300), priceOf(132)), detail: { charges: rupees(45) } });
      valuations.push({ id: `val_stock_${month}`, investmentId: 'inv_stock', date: dateOf(18), price: priceOf(132), ...base });
    }
    if (lastDay >= 15 && months.indexOf(month) === 1) {
      // The allotted IPO: applied money was blocked, 60 units were allotted, the rest was released.
      add({ type: 'investment_contribution', title: 'Meridian Foods IPO allotment', amount: 60 * 240 * 100, date: dateOf(15), time: '10:30', pool: 'bank', fundingSource: 'current_salary', investmentId: 'inv_ipo_done', units: 60 * 10_000, detail: { appliedAmount: rupees(15000) } });
    }

    const count = month === lastMonth ? Math.max(3, Math.round(lastDay * 0.9)) : between(24, 30);
    for (let i = 0; i < count; i += 1) {
      const s = pick(SAMPLES);
      const day = between(1, lastDay);
      const funding: FundingSource = rand() < 0.14 ? 'previous_savings' : 'current_salary';
      const credit = s.method === 'credit_card';
      const amount = rupees(between(s.min, s.max));
      const date = dateOf(day);
      // Some older, larger purchases already have a reflection; the rest will be asked about.
      const old = date <= addDays(today, -31);
      add({
        type: 'expense',
        title: s.title,
        amount,
        date,
        time: time(),
        categoryId: s.category,
        paymentMethod: s.method,
        fundingSource: funding,
        pool: s.method === 'cash' ? 'cash' : 'bank',
        ...(credit ? { liabilityId: 'credit_card' } : {}),
        ...(rand() < 0.3 ? { description: 'Added from the sample data' } : {}),
        ...(old && amount >= 100000 && rand() < 0.5 ? { reflection: pick(['worth_it', 'worth_it', 'neutral', 'regret'] as const) } : {}),
      });
    }
    if (lastDay >= 20 && month !== lastMonth) {
      add({ type: 'liability_repay', title: 'Credit card bill', amount: rupees(between(2500, 5500)), date: dateOf(20), time: '18:00', liabilityId: 'credit_card', pool: 'bank' });
      add({ type: 'liability_repay', title: 'Loan instalment', amount: rupees(3000), date: dateOf(21), time: '09:10', liabilityId: 'loan', pool: 'bank' });
    }
  }

  // A partial refund against the first pair of shoes.
  const shoes = txs.find((t) => t.type === 'expense' && t.title === 'Running shoes');
  if (shoes && shoes.amount) {
    add({ type: 'refund', title: 'Refund: running shoes (wrong size)', amount: Math.round(shoes.amount / 2), date: addDays(shoes.date, 6) <= today ? addDays(shoes.date, 6) : shoes.date, time: '12:00', pool: 'bank', linkedId: shoes.id, categoryId: shoes.categoryId });
  }

  // An IPO application that is still waiting: the money is reserved, not yet an investment.
  const waiting = addDays(today, -1) > startDate ? addDays(today, -1) : today;
  investments.push({ id: 'inv_ipo_wait', kind: 'ipo', name: 'Bluewave Energy IPO', ipo: { appliedAmount: rupees(14800), appliedDate: waiting, status: 'applied' }, ...base });
  add({ type: 'investment_contribution', title: 'Bluewave Energy IPO application', amount: rupees(14800), date: waiting, time: '10:05', pool: 'bank', fundingSource: 'current_salary', investmentId: 'inv_ipo_wait', status: 'reserved', detail: { appliedAmount: rupees(14800) } });

  valuations.push({ id: 'val_index_now', investmentId: 'inv_index', date: today, price: priceOf(nav(lastMonth) + 2), ...base });
  if (stockBought) valuations.push({ id: 'val_stock_now', investmentId: 'inv_stock', date: today, price: priceOf(137.5), ...base });

  const budgets: Budget[] = months.slice(-3).map((month) => ({
    id: `budget_${month}`,
    month,
    total: rupees(32000),
    allocations: { cat_food: rupees(5000), cat_grocery: rupees(6500), cat_transport: rupees(2000), cat_bills: rupees(3000), cat_shopping: rupees(4000), cat_entertainment: rupees(1500), cat_junk_food: rupees(1500) },
    ...base,
  }));

  const planner: PlannerItem[] = [
    { id: 'plan_headphones', kind: 'purchase', title: 'Noise-cancelling headphones', status: 'open', estimate: rupees(8500), categoryId: 'cat_shopping', dueDate: addDays(today, 21), ...base },
    { id: 'plan_desk', kind: 'purchase', title: 'Standing desk', status: 'open', estimate: rupees(18000), categoryId: 'cat_shopping', ...base },
    { id: 'plan_emergency', kind: 'goal', title: 'Emergency fund', status: 'in_progress', targetAmount: rupees(100000), targetDate: addDays(today, 240), manualProgress: rupees(40000), ...base },
    { id: 'plan_trip', kind: 'savings_plan', title: 'Goa trip with friends', status: 'in_progress', targetAmount: rupees(25000), targetDate: addDays(today, 120), ...base },
    { id: 'plan_tax', kind: 'task', title: 'Collect investment proofs', status: 'open', dueDate: addDays(today, 12), ...base },
    { id: 'plan_match', kind: 'activity', title: 'Cricket night with the team', status: 'open', dueDate: addDays(today, 5), ...base },
  ];

  const nextMonth = `${addMonths(lastMonth, 1)}`;
  const recurring: RecurringTemplate[] = [
    { id: 'rec_salary', flow: 'income', title: 'Salary', amount: rupees(65000), categoryId: SALARY_CATEGORY_ID, frequency: 'monthly', nextDue: `${nextMonth}-01`, anchorDay: 1, incomeSource: 'Northwind Studio', status: 'active', ...base },
    { id: 'rec_sip', flow: 'investment', title: 'Index fund SIP', amount: rupees(5000), frequency: 'monthly', nextDue: `${today.slice(8, 10) < '08' ? lastMonth : nextMonth}-08`, anchorDay: 8, investmentId: 'inv_index', status: 'active', ...base },
    { id: 'rec_broadband', flow: 'expense', title: 'Broadband', amount: rupees(799), categoryId: 'cat_bills', frequency: 'monthly', nextDue: `${nextMonth}-05`, anchorDay: 5, paymentMethod: 'upi', status: 'active', ...base },
    { id: 'rec_stream', flow: 'expense', title: 'Streaming subscription', amount: rupees(499), categoryId: 'cat_entertainment', frequency: 'monthly', nextDue: `${nextMonth}-14`, anchorDay: 14, paymentMethod: 'credit_card', status: 'active', ...base },
  ];

  const settings: Settings = { id: 'app', trackingStart: startDate, openingPreviousSavings: 0, createdAt: 1, updatedAt: 1 };
  return {
    txs: txs.filter((t) => t.date <= today),
    categories: categorySeed(),
    settings,
    liabilities: liabilitySeed().map((l) => ({ ...l, createdAt: 1, updatedAt: 1 })),
    investments: investments.filter((i) => !i.ipo || i.ipo.appliedDate <= today),
    valuations: valuations.filter((v) => v.date <= today),
    budgets,
    planner,
    recurring,
  };
}

export async function seedDummy(db: FinanceDB, today: string, force = false): Promise<void> {
  if (!force && (await getMeta<boolean>(db, SEEDED_KEY))) return;
  const d = generateDummyData(today);
  const tables = [db.transactions, db.categories, db.settings, db.history, db.budgets, db.liabilities, db.investments, db.valuations, db.planner, db.recurring, db.dayflags, db.notices, db.attachments, db.outbox, db.meta];
  await db.transaction('rw', tables, async () => {
    await Promise.all([db.transactions, db.categories, db.settings, db.history, db.budgets, db.liabilities, db.investments, db.valuations, db.planner, db.recurring, db.dayflags, db.notices, db.attachments, db.outbox].map((t) => t.clear()));
    await db.categories.bulkAdd(d.categories);
    await db.settings.add(d.settings);
    await db.transactions.bulkAdd(d.txs);
    await db.liabilities.bulkAdd(d.liabilities);
    await db.investments.bulkAdd(d.investments);
    await db.valuations.bulkAdd(d.valuations);
    await db.budgets.bulkAdd(d.budgets);
    await db.planner.bulkAdd(d.planner);
    await db.recurring.bulkAdd(d.recurring);
    await setMeta(db, SEEDED_KEY, true);
  });
}
