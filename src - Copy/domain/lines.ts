import { UNCATEGORISED_ID } from './categories';
import { exclusionReason } from './ledger';
import type { Paise } from './money';
import type { Category, Transaction } from './types';

/**
 * One purchased item. A purchase with several lines yields one line each; a single-line purchase
 * yields one. The merchant is the purchase's own title (Burger King, Zepto), so "burgers across
 * Burger King and McDonald's" is just the Burgers subcategory grouped by merchant.
 */
export interface Line {
  txId: string;
  date: string;
  merchant: string;
  categoryId: string;
  category: string;
  subcategory: string;
  item: string;
  amount: Paise;
}

const NONE = '';

/** The lines of one counted expense. Lines always add up to the purchase total. */
export function linesOf(tx: Transaction, categoryById: Map<string, Category>): Line[] {
  if (tx.type !== 'expense' || exclusionReason(tx) !== null) return [];
  const total = tx.amount as Paise;
  const merchant = (tx.title ?? '').trim();
  const name = (id: string | undefined) => categoryById.get(id || UNCATEGORISED_ID)?.name ?? 'Uncategorised';
  const base = { txId: tx.id, date: tx.date, merchant };

  const splits = tx.splits && tx.splits.length > 0 && tx.splits.reduce((sum, s) => sum + s.amount, 0) === total ? tx.splits : null;
  if (splits) {
    return splits.map((s) => ({
      ...base,
      categoryId: s.categoryId || UNCATEGORISED_ID,
      category: name(s.categoryId),
      subcategory: (s.subcategory ?? NONE).trim(),
      item: (s.title ?? NONE).trim(),
      amount: s.amount,
    }));
  }
  return [
    {
      ...base,
      categoryId: tx.categoryId || UNCATEGORISED_ID,
      category: name(tx.categoryId),
      subcategory: (tx.subcategory ?? NONE).trim(),
      item: (tx.particular ?? NONE).trim(),
      amount: total,
    },
  ];
}

export function allLines(txs: Iterable<Transaction>, categoryById: Map<string, Category>): Line[] {
  const out: Line[] = [];
  for (const tx of txs) out.push(...linesOf(tx, categoryById));
  return out;
}

export type GroupBy = 'category' | 'subcategory' | 'merchant' | 'item';

export interface LineFilter {
  from?: string;
  to?: string;
  categoryId?: string;
  subcategory?: string;
  merchant?: string;
  /** Matches the item, merchant and subcategory, ignoring case. */
  q?: string;
}

export function filterLines(lines: Line[], f: LineFilter): Line[] {
  const q = f.q?.trim().toLowerCase();
  return lines.filter((l) => {
    if (f.from && l.date < f.from) return false;
    if (f.to && l.date > f.to) return false;
    if (f.categoryId && l.categoryId !== f.categoryId) return false;
    if (f.subcategory && l.subcategory.toLowerCase() !== f.subcategory.toLowerCase()) return false;
    if (f.merchant && l.merchant.toLowerCase() !== f.merchant.toLowerCase()) return false;
    if (q && !`${l.item} ${l.merchant} ${l.subcategory} ${l.category}`.toLowerCase().includes(q)) return false;
    return true;
  });
}

export interface Group {
  key: string;
  label: string;
  total: Paise;
  count: number;
  average: Paise;
  /** Share of the grouped total, in basis points. */
  bps: number;
}

const keyOf = (l: Line, by: GroupBy): string => (by === 'category' ? l.category : by === 'subcategory' ? l.subcategory : by === 'merchant' ? l.merchant : l.item);

/** Totals by category, subcategory, merchant or item, biggest first. Lines with no value for the grouping are gathered under "Not specified". */
export function groupLines(lines: Line[], by: GroupBy): Group[] {
  const map = new Map<string, { label: string; total: Paise; count: number }>();
  for (const l of lines) {
    const raw = keyOf(l, by);
    const key = raw.toLowerCase();
    const row = map.get(key) ?? { label: raw || 'Not specified', total: 0, count: 0 };
    row.total += l.amount;
    row.count += 1;
    map.set(key, row);
  }
  const grand = Array.from(map.values()).reduce((sum, r) => sum + r.total, 0);
  return Array.from(map.entries())
    .map(([key, r]) => ({ key, label: r.label, total: r.total, count: r.count, average: Math.round(r.total / r.count), bps: grand > 0 ? Math.round((r.total * 10_000) / grand) : 0 }))
    .sort((a, b) => b.total - a.total || a.label.localeCompare(b.label));
}

/** Names already used, for suggestions: merchants and subcategories of the person's own history. */
export function knownValues(lines: Line[], pick: 'merchant' | 'subcategory' | 'item', categoryId?: string): string[] {
  const seen = new Map<string, string>();
  for (const l of lines) {
    if (categoryId && l.categoryId !== categoryId) continue;
    const v = l[pick];
    if (v && !seen.has(v.toLowerCase())) seen.set(v.toLowerCase(), v);
  }
  return Array.from(seen.values()).sort((a, b) => a.localeCompare(b));
}
