import { addDays, addMonths, monthEnd, monthKeyOf, monthLabel, monthStart, monthsBetween, dateLabel } from './dates';
import { buildLedger, netWorth, summarizePeriod, type Posted } from './ledger';
import { investmentsPoolValue, resolveInvestmentTxs } from './investments';
import { formatINR, type Paise } from './money';
import type { Category, Investment, Transaction, TxType, Valuation } from './types';

export type PeriodKind = 'this_month' | 'last_month' | 'last_3_months' | 'this_year' | 'financial_year' | 'custom';

export interface Period {
  kind: PeriodKind;
  from: string;
  to: string;
  label: string;
}

/** Financial year as used in India: 1 April to 31 March. */
export function financialYearOf(date: string): { from: string; to: string; label: string } {
  const y = Number(date.slice(0, 4));
  const m = Number(date.slice(5, 7));
  const start = m >= 4 ? y : y - 1;
  return { from: `${start}-04-01`, to: `${start + 1}-03-31`, label: `FY ${start}–${String(start + 1).slice(2)}` };
}

export function periodFor(kind: PeriodKind, today: string, custom?: { from: string; to: string }): Period {
  const month = monthKeyOf(today);
  switch (kind) {
    case 'this_month':
      return { kind, from: monthStart(month), to: monthEnd(month), label: monthLabel(month) };
    case 'last_month': {
      const m = addMonths(month, -1);
      return { kind, from: monthStart(m), to: monthEnd(m), label: monthLabel(m) };
    }
    case 'last_3_months':
      return { kind, from: monthStart(addMonths(month, -2)), to: monthEnd(month), label: 'Last 3 months' };
    case 'this_year':
      return { kind, from: `${today.slice(0, 4)}-01-01`, to: `${today.slice(0, 4)}-12-31`, label: today.slice(0, 4) };
    case 'financial_year': {
      const fy = financialYearOf(today);
      return { kind, ...fy };
    }
    default: {
      const from = custom?.from ?? monthStart(month);
      const to = custom?.to ?? today;
      return { kind: 'custom', from, to, label: `${dateLabel(from)} – ${dateLabel(to)}` };
    }
  }
}

/** The period of the same length that ended just before this one. */
export function previousPeriod(p: Period): Period {
  const [fy, fm, fd] = p.from.split('-').map(Number);
  const [ty, tm, td] = p.to.split('-').map(Number);
  const days = Math.round((Date.UTC(ty, tm - 1, td) - Date.UTC(fy, fm - 1, fd)) / 86_400_000) + 1;
  const to = addDays(p.from, -1);
  return { kind: 'custom', from: addDays(to, -(days - 1)), to, label: 'Previous period' };
}

export interface MonthPoint {
  month: string;
  income: Paise;
  spent: Paise;
  invested: Paise;
}

export function monthlySeries(ledger: Posted[], from: string, to: string): MonthPoint[] {
  return monthsBetween(monthKeyOf(from), monthKeyOf(to)).map((month) => {
    const s = summarizePeriod(ledger, monthStart(month), monthEnd(month));
    return { month, income: s.income, spent: s.consumption, invested: s.investmentContributions };
  });
}

/** Running spend through the days of a period, for the trend line. */
export function cumulativeSpend(ledger: Posted[], from: string, to: string): { date: string; total: Paise }[] {
  const perDay = new Map<string, Paise>();
  for (const { tx, postings } of ledger) {
    if (tx.date < from || tx.date > to) continue;
    for (const p of postings) if (p.kind === 'expense') perDay.set(tx.date, (perDay.get(tx.date) ?? 0) + p.amount);
  }
  const out: { date: string; total: Paise }[] = [];
  let running = 0;
  for (let d = from; d <= to; d = addDays(d, 1)) {
    running += perDay.get(d) ?? 0;
    out.push({ date: d, total: running });
  }
  return out;
}

export interface CategoryShare {
  categoryId: string;
  amount: Paise;
  /** Share of total spending in basis points (1% = 100). */
  bps: number;
}

export function topCategories(byCategory: Record<string, Paise>, limit = 5): { top: CategoryShare[]; other: Paise; total: Paise } {
  const entries = Object.entries(byCategory).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]);
  const total = entries.reduce((sum, [, v]) => sum + v, 0);
  const share = ([categoryId, amount]: [string, number]): CategoryShare => ({ categoryId, amount, bps: total > 0 ? Math.round((amount * 10_000) / total) : 0 });
  const top = entries.slice(0, limit).map(share);
  return { top, other: entries.slice(limit).reduce((sum, [, v]) => sum + v, 0), total };
}

export interface Insight {
  id: string;
  text: string;
}

/** Plain observations from the figures. Facts, not scores or advice. */
export function buildInsights(input: {
  ledger: Posted[];
  period: Period;
  today: string;
  categoryName: (id: string) => string;
  noSpendCount: number;
  money?: (p: Paise) => string;
}): Insight[] {
  const { ledger, period, categoryName, noSpendCount } = input;
  const money = input.money ?? ((p: Paise) => formatINR(p));
  const now = summarizePeriod(ledger, period.from, period.to);
  const before = previousPeriod(period);
  const prev = summarizePeriod(ledger, before.from, before.to);
  const out: Insight[] = [];

  const { top } = topCategories(now.byCategory, 1);
  if (top[0]) out.push({ id: 'top', text: `${categoryName(top[0].categoryId)} took the largest share of spending: ${money(top[0].amount)}, ${(top[0].bps / 100).toFixed(0)}% of the total.` });

  if (prev.consumption > 0 && now.consumption > 0) {
    const change = Math.round(((now.consumption - prev.consumption) * 100) / prev.consumption);
    if (change !== 0) out.push({ id: 'change', text: `Spending is ${Math.abs(change)}% ${change > 0 ? 'higher' : 'lower'} than the previous ${period.kind === 'this_month' || period.kind === 'last_month' ? 'month' : 'period'} (${money(prev.consumption)}).` });
  }

  let biggest: Posted | undefined;
  for (const p of ledger) {
    if (p.tx.type !== 'expense' || p.tx.date < period.from || p.tx.date > period.to) continue;
    if (!biggest || (p.tx.amount as number) > (biggest.tx.amount as number)) biggest = p;
  }
  if (biggest) out.push({ id: 'biggest', text: `The biggest single expense was ${biggest.tx.title || 'an entry'} on ${dateLabel(biggest.tx.date)}: ${money(biggest.tx.amount as number)}.` });

  if (now.income > 0) {
    const kept = now.income - now.consumption;
    out.push({ id: 'kept', text: kept >= 0 ? `Income exceeded spending by ${money(kept)}.` : `Spending exceeded income by ${money(-kept)}.` });
  }
  if (noSpendCount > 0) out.push({ id: 'nospend', text: `${noSpendCount} day${noSpendCount === 1 ? '' : 's'} with no spending.` });
  return out.slice(0, 5);
}

export interface NetWorthPoint {
  month: string;
  netWorth: Paise;
}

/** Net worth at the end of each month (or today, for the current one). Investments at the latest known price on that date. */
export function netWorthSeries(txs: Transaction[], investments: Investment[], valuations: Valuation[], from: string, to: string, today: string): NetWorthPoint[] {
  const live = txs.filter((t) => !t.deletedAt);
  const resolved = resolveInvestmentTxs(live);
  const ledger = buildLedger(resolved);
  return monthsBetween(monthKeyOf(from), monthKeyOf(to)).map((month) => {
    const end = monthEnd(month);
    const asOf = end > today ? today : end;
    const value = investmentsPoolValue(ledger, investments, resolved, valuations, asOf);
    const nw = netWorth(ledger, { asOf, investmentsValue: value });
    return { month, netWorth: nw.netWorth };
  });
}

// ---- Report rows (preview and exports) ----------------------------------------------------------

export const REPORT_COLUMNS = [
  { key: 'date', label: 'Date' },
  { key: 'time', label: 'Time' },
  { key: 'type', label: 'Type' },
  { key: 'title', label: 'Title' },
  { key: 'category', label: 'Category' },
  { key: 'subcategory', label: 'Subcategory' },
  { key: 'item', label: 'Item bought' },
  { key: 'amount', label: 'Amount (INR)' },
  { key: 'method', label: 'Payment method' },
  { key: 'pool', label: 'Pool' },
  { key: 'funding', label: 'Funding source' },
  { key: 'description', label: 'Description' },
  { key: 'notes', label: 'Notes' },
] as const;

export type ReportColumn = (typeof REPORT_COLUMNS)[number]['key'];

/** Ids, picture references and notes are not in a report unless the person asks for them. */
export const DEFAULT_REPORT_COLUMNS: ReportColumn[] = ['date', 'type', 'title', 'category', 'subcategory', 'item', 'amount', 'method'];

export const TYPE_NAMES: Record<TxType, string> = {
  expense: 'Expense',
  income: 'Income',
  investment_contribution: 'Investment purchase',
  investment_redemption: 'Investment sale',
  investment_return: 'Investment return',
  transfer: 'Transfer',
  refund: 'Refund',
  liability_create: 'Borrowed',
  liability_repay: 'Repayment',
  adjustment: 'Adjustment',
  opening: 'Opening balance',
};

const METHOD_NAMES: Record<string, string> = { upi: 'UPI', card: 'Debit card', credit_card: 'Credit card', cash: 'Cash', bank: 'Bank transfer', other: 'Other' };
const POOL_NAMES: Record<string, string> = { bank: 'Bank', cash: 'Cash', savings: 'Savings', investments: 'Investments' };
const FUNDING_NAMES: Record<string, string> = { current_salary: 'Salary', previous_savings: 'Previous savings', investment_proceeds: 'Investment proceeds', ipo_proceeds: 'IPO proceeds', gift: 'Gift', other: 'Other' };

export interface ReportTable {
  headers: string[];
  /** Plain values: text, or a number of rupees for the amount column. */
  rows: (string | number)[][];
  totals: { income: Paise; spent: Paise; invested: Paise; count: number };
}

export function buildReportTable(txs: Transaction[], categoryById: Map<string, Category>, columns: ReportColumn[], ledger: Posted[], from: string, to: string): ReportTable {
  const chosen = REPORT_COLUMNS.filter((c) => columns.includes(c.key));
  const rows = [...txs]
    .sort((a, b) => a.date.localeCompare(b.date) || a.time.localeCompare(b.time) || a.createdAt - b.createdAt)
    .map((t) => {
      const cats = t.splits && t.splits.length > 0 ? t.splits.map((s) => categoryById.get(s.categoryId)?.name ?? 'Uncategorised').join(' + ') : t.categoryId ? (categoryById.get(t.categoryId)?.name ?? 'Uncategorised') : '';
      const cell: Record<ReportColumn, string | number> = {
        date: t.date,
        time: t.time,
        type: TYPE_NAMES[t.type],
        title: t.title ?? '',
        category: cats,
        subcategory: t.splits && t.splits.length > 0 ? t.splits.map((x) => x.subcategory ?? '').filter(Boolean).join(' + ') : (t.subcategory ?? ''),
        item: t.splits && t.splits.length > 0 ? t.splits.map((x) => x.title ?? '').filter(Boolean).join(' + ') : (t.particular ?? ''),
        amount: typeof t.amount === 'number' ? t.amount / 100 : '',
        method: t.paymentMethod ? METHOD_NAMES[t.paymentMethod] : '',
        pool: t.pool ? `${POOL_NAMES[t.pool]}${t.toPool ? ` → ${POOL_NAMES[t.toPool]}` : ''}` : '',
        funding: t.fundingSource ? FUNDING_NAMES[t.fundingSource] : '',
        description: t.description ?? '',
        notes: t.notes ?? '',
      };
      return chosen.map((c) => cell[c.key]);
    });
  const s = summarizePeriod(ledger, from, to);
  return { headers: chosen.map((c) => c.label), rows, totals: { income: s.income, spent: s.consumption, invested: s.investmentContributions, count: rows.length } };
}
