import { DEFAULT_CATEGORIES, PACKED_FOOD_CATEGORY_ID, SALARY_CATEGORY_ID, SUBSCRIPTION_CATEGORY_ID } from '../domain/categories';
import { addDays, monthKeyOf } from '../domain/dates';
import { rupees } from '../domain/money-helpers';
import type { Category, Ipo, Liability, Settings, Transaction } from '../domain/types';
import { DEFAULT_LIABILITIES, IPO_ALLOTMENT_DAYS, POOLS } from '../domain/types';
import { getMeta, setMeta, type FinanceDB } from './db';

export const TRACKING_START = '2026-09-01';
/** Each pool starts at ₹10 so nothing begins at zero; the person edits these on day one. */
export const DEFAULT_OPENING = rupees(10);

const SEEDED_KEY = 'seeded';
const DEMO_VERSION_KEY = 'demoVersion';
const DEMO_MONTH_KEY = 'demoMonth';
/** Bump when the Demo Data changes shape, so a profile seeded by an older version is rebuilt. */
export const DEMO_VERSION = 4;

/** Demo Data: a ₹7,000 salary and ₹1,200 in savings. Every other pool starts at the ₹10 minimum. */
export const DEMO_SALARY = rupees(7000);
export const DEMO_SAVINGS = rupees(1200);

function categorySeed(): Category[] {
  // updatedAt = 0 on purpose: if another device already holds an edited version of the same
  // category, that version wins the next sync instead of being overwritten by this default.
  return DEFAULT_CATEGORIES.map((c, i) => ({ ...c, sort: i, createdAt: 0, updatedAt: 0 }));
}

function liabilitySeed(): Liability[] {
  return DEFAULT_LIABILITIES.map((l) => ({ ...l, createdAt: 0, updatedAt: 0 }));
}

function settingsSeed(): Settings {
  return { id: 'app', trackingStart: TRACKING_START, openingPreviousSavings: 0, createdAt: 0, updatedAt: 0 };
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

// ---- Demo Data ---------------------------------------------------------------------------------

export interface DummyData {
  txs: Transaction[];
  categories: Category[];
  settings: Settings;
  ipos: Ipo[];
  liabilities: Liability[];
}

/**
 * A small, fictional set for the Demo Data profile: a ₹7,000 salary, ₹1,200 in savings and just three ₹10
 * purchases, enough to show categories, colours, card flipping, split items and both calendar views.
 * No investments and no debts.
 * Every record is marked `demo`. The dates move with `today`, so the sample always looks current.
 */
export function generateDummyData(today: string, startDate: string = TRACKING_START): DummyData {
  const txs: Transaction[] = [];
  let n = 0;
  const add = (t: Omit<Transaction, 'id' | 'createdAt' | 'updatedAt' | 'status' | 'demo'> & { status?: Transaction['status'] }): string => {
    n += 1;
    const id = `demo_${String(n).padStart(3, '0')}`;
    txs.push({ status: 'posted', ...t, id, createdAt: 1, updatedAt: 1, demo: true } as Transaction);
    return id;
  };
  const day = (back: number): string => {
    const d = addDays(today, -back);
    return d < startDate ? startDate : d;
  };
  const month = monthKeyOf(today);

  for (const t of openingSeed({ bank: DEFAULT_OPENING, cash: DEFAULT_OPENING, savings: DEMO_SAVINGS, investments: DEFAULT_OPENING })) add({ ...t, date: startDate });

  add({ type: 'income', title: 'Salary', amount: DEMO_SALARY, date: `${month}-01` < startDate ? startDate : `${month}-01`, time: '09:30', categoryId: SALARY_CATEGORY_ID, pool: 'bank', incomeSource: 'Demo employer', paymentMethod: 'bank' });

  const expense = (
    back: number,
    time: string,
    title: string,
    method: Transaction['paymentMethod'],
    lines: { c: string; sub: string; item: string; amount: number }[],
    extra: Partial<Transaction> = {},
  ): string => {
    const amount = lines.reduce((sum, l) => sum + rupees(l.amount), 0);
    const one = lines.length === 1 ? lines[0]! : null;
    return add({
      type: 'expense',
      title,
      amount,
      date: day(back),
      time,
      paymentMethod: method,
      fundingSource: 'current_salary',
      pool: method === 'cash' ? 'cash' : 'bank',
      ...(one
        ? { categoryId: one.c, subcategory: one.sub, particular: one.item }
        : { categoryId: lines[0]!.c, splits: lines.map((l) => ({ categoryId: l.c, subcategory: l.sub, title: l.item, amount: rupees(l.amount) })) }),
      ...extra,
    });
  };

  expense(0, '13:10', 'Burger King', 'upi', [{ c: 'cat_food', sub: 'Burgers', item: 'Whopper Meal', amount: 10 }]);
  expense(1, '20:15', 'Zepto', 'upi', [
    { c: PACKED_FOOD_CATEGORY_ID, sub: 'Chips', item: 'Lay’s Spanish Tomato 52 g', amount: 10 },
    { c: 'cat_grocery', sub: 'Dairy', item: 'Milk 500 ml', amount: 10 },
  ]);
  expense(2, '09:00', 'Streaming Plus', 'card', [{ c: SUBSCRIPTION_CATEGORY_ID, sub: 'Streaming', item: 'Monthly plan', amount: 10 }]);

  const applied = day(IPO_ALLOTMENT_DAYS);
  const ipos: Ipo[] = [
    {
      id: 'ipo_demo_1',
      company: 'Demo Company Ltd',
      appliedDate: applied,
      amountBlocked: rupees(10),
      sharesApplied: 1,
      issuePrice: rupees(10),
      lotSize: 1,
      broker: 'Demo Broker',
      allotmentDue: addDays(applied, IPO_ALLOTMENT_DAYS),
      createdAt: 1,
      updatedAt: 1,
      demo: true,
    },
  ];

  const settings: Settings = { id: 'app', trackingStart: startDate, openingPreviousSavings: DEMO_SAVINGS, createdAt: 1, updatedAt: 1, demo: true };
  return {
    txs: txs.filter((t) => t.date <= today),
    categories: categorySeed().map((c) => ({ ...c, demo: true })),
    settings,
    ipos,
    // The empty debt headings, so the Debts page and credit-card entries work; no amounts owed.
    liabilities: liabilitySeed().map((l) => ({ ...l, createdAt: 1, updatedAt: 1, demo: true })),
  };
}

/** Rebuilds the Demo Data profile. It lives in its own database, so live records are never touched. */
export async function seedDummy(db: FinanceDB, today: string, force = false): Promise<void> {
  // Rebuilt when it was made by an older version, or in an earlier month, so the sample always looks current.
  const fresh = (await getMeta<boolean>(db, SEEDED_KEY)) && (await getMeta<number>(db, DEMO_VERSION_KEY)) === DEMO_VERSION && (await getMeta<string>(db, DEMO_MONTH_KEY)) === monthKeyOf(today);
  if (!force && fresh) return;
  const d = generateDummyData(today);
  const tables = [db.transactions, db.categories, db.settings, db.history, db.budgets, db.liabilities, db.investments, db.valuations, db.ipos, db.trips, db.planner, db.recurring, db.dayflags, db.notices, db.attachments, db.outbox, db.meta];
  await db.transaction('rw', tables, async () => {
    await Promise.all(tables.filter((t) => t.name !== 'meta').map((t) => t.clear()));
    await db.categories.bulkAdd(d.categories);
    await db.settings.add(d.settings);
    await db.transactions.bulkAdd(d.txs);
    await db.ipos.bulkAdd(d.ipos);
    await db.liabilities.bulkAdd(d.liabilities);
    await setMeta(db, SEEDED_KEY, true);
    await setMeta(db, DEMO_VERSION_KEY, DEMO_VERSION);
    await setMeta(db, DEMO_MONTH_KEY, monthKeyOf(today));
  });
}
