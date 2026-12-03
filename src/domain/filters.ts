import { formatINR, parseRupees, paiseToInput, type Paise } from './money';
import type { Category, FundingSource, PaymentMethod, PoolId, Reflection, Transaction, TxStatus, TxType } from './types';
import { FUNDING_SOURCES, PAYMENT_METHODS, POOLS, REFLECTIONS } from './types';

export interface TxFilter {
  q: string;
  types: TxType[];
  categories: string[];
  methods: PaymentMethod[];
  pools: PoolId[];
  funding: FundingSource[];
  reflection: Reflection[];
  statuses: TxStatus[];
  from?: string;
  to?: string;
  min?: Paise;
  max?: Paise;
  hasImage: boolean;
}

export const emptyFilter = (): TxFilter => ({ q: '', types: [], categories: [], methods: [], pools: [], funding: [], reflection: [], statuses: [], hasImage: false });

const TYPES: TxType[] = ['expense', 'income', 'investment_contribution', 'investment_redemption', 'investment_return', 'transfer', 'refund', 'liability_create', 'liability_repay', 'adjustment', 'opening'];
const STATUSES: TxStatus[] = ['posted', 'pending', 'reserved', 'cancelled'];
const DATE = /^\d{4}-\d{2}-\d{2}$/;

const list = <T extends string>(raw: string | null, allowed: readonly T[]): T[] =>
  raw ? ([...new Set(raw.split(',').map((s) => s.trim()))].filter((s): s is T => (allowed as readonly string[]).includes(s)) as T[]) : [];

/** The filter lives in the address, so going back from a detail view returns to the same results. */
export function parseFilter(params: URLSearchParams): TxFilter {
  const f = emptyFilter();
  f.q = (params.get('q') ?? '').slice(0, 120);
  f.types = list(params.get('type'), TYPES);
  f.categories = (params.get('cat') ?? '').split(',').map((s) => s.trim()).filter(Boolean).slice(0, 40);
  f.methods = list(params.get('pm'), PAYMENT_METHODS.map((m) => m.id));
  f.pools = list(params.get('pool'), POOLS.map((p) => p.id));
  f.funding = list(params.get('fs'), FUNDING_SOURCES.map((x) => x.id));
  f.reflection = list(params.get('ref'), REFLECTIONS.map((r) => r.id));
  f.statuses = list(params.get('st'), STATUSES);
  const from = params.get('from');
  const to = params.get('to');
  if (from && DATE.test(from)) f.from = from;
  if (to && DATE.test(to)) f.to = to;
  const min = parseRupees(params.get('min'));
  const max = parseRupees(params.get('max'));
  if (min !== null) f.min = min;
  if (max !== null) f.max = max;
  f.hasImage = params.get('img') === '1';
  return f;
}

export function filterToParams(f: TxFilter, base?: URLSearchParams): URLSearchParams {
  const p = new URLSearchParams(base);
  for (const k of ['q', 'type', 'cat', 'pm', 'pool', 'fs', 'ref', 'st', 'from', 'to', 'min', 'max', 'img']) p.delete(k);
  if (f.q.trim()) p.set('q', f.q.trim());
  if (f.types.length) p.set('type', f.types.join(','));
  if (f.categories.length) p.set('cat', f.categories.join(','));
  if (f.methods.length) p.set('pm', f.methods.join(','));
  if (f.pools.length) p.set('pool', f.pools.join(','));
  if (f.funding.length) p.set('fs', f.funding.join(','));
  if (f.reflection.length) p.set('ref', f.reflection.join(','));
  if (f.statuses.length) p.set('st', f.statuses.join(','));
  if (f.from) p.set('from', f.from);
  if (f.to) p.set('to', f.to);
  if (f.min !== undefined) p.set('min', paiseToInput(f.min));
  if (f.max !== undefined) p.set('max', paiseToInput(f.max));
  if (f.hasImage) p.set('img', '1');
  return p;
}

export function activeFilterCount(f: TxFilter): number {
  return (
    (f.q.trim() ? 1 : 0) + (f.types.length ? 1 : 0) + (f.categories.length ? 1 : 0) + (f.methods.length ? 1 : 0) + (f.pools.length ? 1 : 0) +
    (f.funding.length ? 1 : 0) + (f.reflection.length ? 1 : 0) + (f.statuses.length ? 1 : 0) + (f.from || f.to ? 1 : 0) +
    (f.min !== undefined || f.max !== undefined ? 1 : 0) + (f.hasImage ? 1 : 0)
  );
}

const norm = (s: string): string => s.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '');

/** Everything a person might type to find a record: words, a category, or an amount like 1250 or 1,250.50. */
function haystack(t: Transaction, categoryById: Map<string, Category>): string {
  const cats = [t.categoryId, ...(t.splits ?? []).map((s) => s.categoryId)].filter(Boolean).map((id) => categoryById.get(id as string)?.name ?? '');
  const amount = typeof t.amount === 'number' ? [paiseToInput(t.amount), formatINR(t.amount).replace('₹', ''), String(Math.round(t.amount / 100))] : [];
  return norm([t.title, t.description, t.notes, t.incomeSource, ...cats, ...amount, t.type.replace(/_/g, ' ')].filter(Boolean).join(' \n '));
}

export function applyFilter(txs: Transaction[], f: TxFilter, categoryById: Map<string, Category>): Transaction[] {
  const words = norm(f.q).split(/\s+/).filter(Boolean);
  return txs.filter((t) => {
    if (f.types.length && !f.types.includes(t.type)) return false;
    if (f.methods.length && !(t.paymentMethod && f.methods.includes(t.paymentMethod))) return false;
    if (f.pools.length && !((t.pool && f.pools.includes(t.pool)) || (t.toPool && f.pools.includes(t.toPool)))) return false;
    if (f.funding.length && !(t.fundingSource && f.funding.includes(t.fundingSource))) return false;
    if (f.reflection.length && !(t.reflection && f.reflection.includes(t.reflection))) return false;
    if (f.statuses.length && !f.statuses.includes(t.status)) return false;
    if (f.from && t.date < f.from) return false;
    if (f.to && t.date > f.to) return false;
    if (f.min !== undefined && !(typeof t.amount === 'number' && Math.abs(t.amount) >= f.min)) return false;
    if (f.max !== undefined && !(typeof t.amount === 'number' && Math.abs(t.amount) <= f.max)) return false;
    if (f.hasImage && !(t.imageRef || t.imageUrl)) return false;
    if (f.categories.length) {
      const own = [t.categoryId, ...(t.splits ?? []).map((s) => s.categoryId)];
      if (!own.some((id) => id && f.categories.includes(id))) return false;
    }
    if (words.length) {
      const text = haystack(t, categoryById);
      if (!words.every((w) => text.includes(w))) return false;
    }
    return true;
  });
}

/** Newest first, by date then time then creation. */
export const sortNewestFirst = (txs: Transaction[]): Transaction[] =>
  [...txs].sort((a, b) => b.date.localeCompare(a.date) || b.time.localeCompare(a.time) || b.createdAt - a.createdAt || b.id.localeCompare(a.id));
