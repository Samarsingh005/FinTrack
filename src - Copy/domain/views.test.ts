import { describe, expect, it } from 'vitest';
import { tx, rupees } from '../test/builders';
import { applyFilter, emptyFilter, filterToParams, parseFilter, activeFilterCount, sortNewestFirst } from './filters';
import { barScale, dayAggregates, monthGrid, yearMonths } from './calendar';
import { buildInsights, buildReportTable, cumulativeSpend, financialYearOf, monthlySeries, netWorthSeries, periodFor, previousPeriod, topCategories, DEFAULT_REPORT_COLUMNS } from './reports';
import { buildLedger } from './ledger';
import type { Category } from './types';

const cats = new Map<string, Category>([
  ['food', { id: 'food', name: 'Food & Dining', kind: 'expense', color: '#0f0', icon: 'x', sort: 1, createdAt: 1, updatedAt: 1 }],
  ['fun', { id: 'fun', name: 'Entertainment', kind: 'expense', color: '#f00', icon: 'x', sort: 2, createdAt: 1, updatedAt: 1 }],
]);

describe('filters', () => {
  const a = tx({ type: 'expense', title: 'Masala dosa', categoryId: 'food', paymentMethod: 'upi', date: '2026-12-01' }, 1250);
  const b = tx({ type: 'expense', title: 'Cinema', categoryId: 'fun', paymentMethod: 'card', date: '2026-11-20', notes: 'with Ravi' }, 600);
  const c = tx({ type: 'income', title: 'Salary', date: '2026-12-01', imageRef: 'img1' }, 65000);
  const all = [a, b, c];
  it('round-trips through the address bar', () => {
    const f = { ...emptyFilter(), q: 'dosa', types: ['expense' as const], categories: ['food'], from: '2026-11-01', min: rupees(100), hasImage: false };
    const back = parseFilter(filterToParams(f));
    expect(back).toEqual(f);
    expect(activeFilterCount(back)).toBe(5);
  });
  it('ignores junk in the address', () => {
    const f = parseFilter(new URLSearchParams('type=expense,bogus&from=tomorrow&min=abc&pm=upi,zzz'));
    expect(f.types).toEqual(['expense']);
    expect(f.from).toBeUndefined();
    expect(f.min).toBeUndefined();
    expect(f.methods).toEqual(['upi']);
  });
  it('searches titles, notes, category names and amounts, ignoring case and accents', () => {
    const find = (q: string) => applyFilter(all, { ...emptyFilter(), q }, cats).map((t) => t.id);
    expect(find('DOSA')).toEqual([a.id]);
    expect(find('ravi')).toEqual([b.id]);
    expect(find('dining')).toEqual([a.id]);
    expect(find('1250')).toEqual([a.id]);
    expect(find('1,250')).toEqual([a.id]);
    expect(find('food dosa')).toEqual([a.id]);
    expect(find('nothing here')).toEqual([]);
  });
  it('combines filters and matches split categories for drill-down', () => {
    const split = tx({ type: 'expense', title: 'Mall', splits: [{ categoryId: 'food', amount: rupees(100) }, { categoryId: 'fun', amount: rupees(200) }] }, 300);
    expect(applyFilter([split, b], { ...emptyFilter(), categories: ['food'] }, cats)).toEqual([split]);
    expect(applyFilter(all, { ...emptyFilter(), types: ['expense'], from: '2026-12-01' }, cats)).toEqual([a]);
    expect(applyFilter(all, { ...emptyFilter(), min: rupees(1000), max: rupees(2000) }, cats)).toEqual([a]);
    expect(applyFilter(all, { ...emptyFilter(), hasImage: true }, cats)).toEqual([c]);
  });
  it('sorts newest first, breaking ties by the later entry', () => {
    const late = tx({ type: 'expense', date: '2026-12-01', time: '18:00' }, 1);
    const early = tx({ type: 'expense', date: '2026-12-01', time: '08:00' }, 1);
    const old = tx({ type: 'expense', date: '2026-11-30', time: '23:00' }, 1);
    expect(sortNewestFirst([old, early, late]).map((t) => t.id)).toEqual([late.id, early.id, old.id]);
  });
});

describe('calendar', () => {
  it('builds whole weeks that contain the month', () => {
    const g = monthGrid('2026-12');
    expect(g.every((w) => w.length === 7)).toBe(true);
    expect(g[0][0].date).toBe('2026-11-30'); // 1 Dec 2026 is a Tuesday; weeks start on Monday
    expect(g.flat().filter((d) => d.inMonth)).toHaveLength(31);
    expect(monthGrid('2026-12', 0)[0][0].date).toBe('2026-11-29');
    expect(monthGrid('2026-02').flat().filter((d) => d.inMonth)).toHaveLength(28);
  });
  it('summarises each day from the ledger and counts pending items separately', () => {
    const txs = [
      tx({ type: 'expense', date: '2026-12-01', pool: 'bank' }, 100),
      tx({ type: 'expense', date: '2026-12-01', pool: 'bank' }, 50),
      tx({ type: 'income', date: '2026-12-01', pool: 'bank' }, 1000),
      tx({ type: 'investment_contribution', date: '2026-12-02', pool: 'bank' }, 500),
      tx({ type: 'expense', date: '2026-12-03', status: 'pending' }, 70),
    ];
    const m = dayAggregates(buildLedger(txs), txs, '2026-12-01', '2026-12-31');
    expect(m.get('2026-12-01')).toMatchObject({ income: rupees(1000), spent: rupees(150), count: 3 });
    expect(m.get('2026-12-02')?.invested).toBe(rupees(500));
    expect(m.get('2026-12-03')).toMatchObject({ pending: 1, count: 0 });
    const scale = barScale(m.values());
    expect(scale(m.get('2026-12-01'))).toEqual({ income: 1, spent: 0.15 });
    expect(scale(undefined)).toEqual({ income: 0, spent: 0 });
  });
  it('lists twelve months for the picker', () => {
    expect(yearMonths(2026)).toHaveLength(12);
    expect(yearMonths(2026)[8]).toBe('2026-09');
  });
});

describe('reports', () => {
  it('knows the Indian financial year and the usual periods', () => {
    expect(financialYearOf('2027-02-10')).toMatchObject({ from: '2026-04-01', to: '2027-03-31' });
    expect(financialYearOf('2026-04-01').from).toBe('2026-04-01');
    expect(periodFor('last_month', '2026-01-15')).toMatchObject({ from: '2025-12-01', to: '2025-12-31' });
    expect(periodFor('last_3_months', '2026-12-02')).toMatchObject({ from: '2026-10-01', to: '2026-12-31' });
    const prev = previousPeriod(periodFor('this_month', '2026-12-02'));
    expect(prev).toMatchObject({ from: '2026-10-31', to: '2026-11-30' });
  });
  const txs = [
    tx({ type: 'income', date: '2026-11-01', pool: 'bank', title: 'Salary' }, 60000),
    tx({ type: 'expense', date: '2026-11-10', categoryId: 'food', pool: 'bank', title: 'Dinner' }, 2000),
    tx({ type: 'expense', date: '2026-12-02', categoryId: 'food', pool: 'bank', title: 'Lunch' }, 3000),
    tx({ type: 'expense', date: '2026-12-03', categoryId: 'fun', pool: 'bank', title: 'Film', notes: 'private' }, 1000),
  ];
  const ledger = buildLedger(txs);
  it('builds monthly and cumulative series', () => {
    const series = monthlySeries(ledger, '2026-11-01', '2026-12-31');
    expect(series).toEqual([
      { month: '2026-11', income: rupees(60000), spent: rupees(2000), invested: 0 },
      { month: '2026-12', income: 0, spent: rupees(4000), invested: 0 },
    ]);
    const cum = cumulativeSpend(ledger, '2026-12-01', '2026-12-04');
    expect(cum.map((p) => p.total)).toEqual([0, rupees(3000), rupees(4000), rupees(4000)]);
  });
  it('ranks categories and folds the rest into other', () => {
    const r = topCategories({ a: 500, b: 300, c: 100, d: 100 }, 2);
    expect(r.top.map((t) => t.categoryId)).toEqual(['a', 'b']);
    expect(r.top[0].bps).toBe(5000);
    expect(r.other).toBe(200);
  });
  it('writes plain observations without scores', () => {
    const out = buildInsights({ ledger, period: periodFor('this_month', '2026-12-02'), today: '2026-12-02', categoryName: (id) => cats.get(id)?.name ?? id, noSpendCount: 2 });
    const text = out.map((i) => i.text).join(' | ');
    expect(text).toMatch(/Food & Dining took the largest share/);
    expect(text).toMatch(/higher than the previous month/);
    expect(text).toMatch(/2 days with no spending/);
    expect(text).not.toMatch(/score|health/i);
  });
  it('report tables leave out ids, pictures and notes unless asked', () => {
    const t = buildReportTable(txs, cats, DEFAULT_REPORT_COLUMNS, ledger, '2026-11-01', '2026-12-31');
    expect(t.headers).toEqual(['Date', 'Type', 'Title', 'Category', 'Subcategory', 'Item bought', 'Amount (INR)', 'Payment method']);
    expect(JSON.stringify(t.rows)).not.toMatch(/private|img|"t\d+"/);
    expect(t.totals).toMatchObject({ income: rupees(60000), spent: rupees(6000), count: 4 });
    expect(t.rows[1][6]).toBe(2000);
  });
  it('net worth history uses the latest price known at each month end', () => {
    const rows = [
      tx({ type: 'opening', pool: 'bank', date: '2026-09-01' }, 10000),
      tx({ type: 'investment_contribution', investmentId: 'a', units: 100_000, pool: 'bank', date: '2026-10-05' }, 1000),
    ];
    const inv = [{ id: 'a', kind: 'stock' as const, name: 'A', createdAt: 1, updatedAt: 1 }];
    const vals = [{ id: 'v', investmentId: 'a', date: '2026-11-15', price: 150 * 10_000, createdAt: 1, updatedAt: 1 }];
    const s = netWorthSeries(rows, inv, vals, '2026-10-01', '2026-12-01', '2026-12-02');
    expect(s.map((p) => p.netWorth)).toEqual([rupees(10000), rupees(10500), rupees(10500)]);
  });
});
