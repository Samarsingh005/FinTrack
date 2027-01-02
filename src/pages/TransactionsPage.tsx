import { Filter, Plus, Search, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { dateLabel, monthEnd, monthKeyOf, monthStart } from '../domain/dates';
import { activeFilterCount, applyFilter, emptyFilter, filterToParams, parseFilter, sortNewestFirst } from '../domain/filters';
import { summarizePeriod } from '../domain/ledger';
import { formatINR } from '../domain/money';
import type { TxType } from '../domain/types';
import { useBooks, useToday } from '../hooks/useBooks';
import { useUi } from '../state/ui';
import { FilterSheet } from '../ui/FilterSheet';
import { Chip, EmptyState, MonthSwitch, PageHeader } from '../ui/kit';
import { TripCard } from '../ui/TripCard';
import { TxCard } from '../ui/TxCard';
import { groupFeed, type FeedItem } from '../domain/trips';
import { TYPE_NAMES } from '../domain/reports';

const KINDS = {
  expense: { title: 'Expenses', types: ['expense', 'refund'] as TxType[], empty: 'No expenses this month yet.', cta: 'Add expense', verb: 'Spent in', form: 'expense' as TxType },
  income: { title: 'Income', types: ['income', 'investment_return'] as TxType[], empty: 'No income this month yet.', cta: 'Add income', verb: 'Received in', form: 'income' as TxType },
  all: {
    title: 'All activity',
    types: ['expense', 'income', 'refund', 'transfer', 'investment_contribution', 'investment_redemption', 'investment_return', 'liability_create', 'liability_repay', 'adjustment', 'opening'] as TxType[],
    empty: 'Nothing recorded yet.',
    cta: 'Add entry',
    verb: '',
    form: 'expense' as TxType,
  },
};

const PAGE = 60;

/** Expenses, Income and All activity share one list: search, filters kept in the address, and a month at a time. */
export function TransactionsPage({ kind }: { kind: 'expense' | 'income' | 'all' }) {
  const config = KINDS[kind];
  const books = useBooks();
  const today = useToday();
  const openForm = useUi((s) => s.openForm);
  const [params, setParams] = useSearchParams();
  const [filtering, setFiltering] = useState(false);
  const [shown, setShown] = useState(PAGE);

  const filter = useMemo(() => parseFilter(params), [params]);
  const dated = Boolean(filter.from || filter.to);
  const month = params.get('m') ?? monthKeyOf(today);
  const monthly = kind !== 'all' && !dated;
  const active = activeFilterCount(filter);

  const update = (next: typeof filter, extra?: Record<string, string | null>) => {
    const p = filterToParams(next, params);
    for (const [k, v] of Object.entries(extra ?? {})) v === null ? p.delete(k) : p.set(k, v);
    setParams(p, { replace: true });
    setShown(PAGE);
  };

  const summary = useMemo(() => summarizePeriod(books.ledger, monthStart(month), monthEnd(month)), [books.ledger, month]);

  const list = useMemo(() => {
    let items = books.visible.filter((t) => config.types.includes(t.type));
    if (monthly) items = items.filter((t) => t.date >= monthStart(month) && t.date <= monthEnd(month));
    return sortNewestFirst(applyFilter(items, filter, books.categoryById));
  }, [books.visible, books.categoryById, config.types, monthly, month, filter]);

  // Trips stand in for their entries on the trip's end date. Only the plain list is grouped: a search or filter shows the real entries.
  const hasTrips = kind !== 'income' && books.trips.some((t) => !t.deletedAt);
  const grouping = hasTrips && params.get('g') !== '0' && active === 0;
  const feed = useMemo<FeedItem[]>(() => {
    if (!grouping) return list.map((tx) => ({ kind: 'tx', key: tx.id, tx }));
    const live = new Map(books.trips.filter((t) => !t.deletedAt).map((t) => [t.id, t] as const));
    return groupFeed(list, live, monthly ? { from: monthStart(month), to: monthEnd(month) } : null);
  }, [grouping, list, books.trips, monthly, month]);
  const visibleFeed = feed.slice(0, shown);

  const filteredTotal = list.reduce((sum, t) => sum + (t.status === 'posted' && typeof t.amount === 'number' && (kind === 'all' || t.type === config.form) ? t.amount : 0), 0);
  const headline = active > 0 || dated ? filteredTotal : kind === 'expense' ? summary.consumption : summary.income;

  const chips: { key: string; label: string; clear: () => void }[] = [];
  if (filter.q.trim()) chips.push({ key: 'q', label: `“${filter.q.trim()}”`, clear: () => update({ ...filter, q: '' }) });
  for (const t of filter.types) chips.push({ key: `t${t}`, label: TYPE_NAMES[t], clear: () => update({ ...filter, types: filter.types.filter((x) => x !== t) }) });
  for (const c of filter.categories) chips.push({ key: `c${c}`, label: books.categoryById.get(c)?.name ?? 'Category', clear: () => update({ ...filter, categories: filter.categories.filter((x) => x !== c) }) });
  if (filter.from || filter.to) chips.push({ key: 'dates', label: `${filter.from ? dateLabel(filter.from) : 'Start'} – ${filter.to ? dateLabel(filter.to) : 'Today'}`, clear: () => update({ ...filter, from: undefined, to: undefined }) });
  if (filter.methods.length + filter.pools.length + filter.funding.length + filter.reflection.length + filter.statuses.length > 0 || filter.min !== undefined || filter.max !== undefined || filter.hasImage) {
    chips.push({ key: 'more', label: 'More filters', clear: () => update({ ...emptyFilter(), q: filter.q, types: filter.types, categories: filter.categories, from: filter.from, to: filter.to }) });
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title={config.title}
        subtitle={
          monthly ? (
            <>
              {config.verb} {new Date(`${month}-01T00:00:00Z`).toLocaleString('en-IN', { month: 'long', timeZone: 'UTC' })}
              <p className="money mt-1 text-4xl text-white">{formatINR(headline)}</p>
            </>
          ) : active > 0 || dated ? (
            <>
              {list.length} matching {list.length === 1 ? 'entry' : 'entries'}
              {kind !== 'all' && <p className="money mt-1 text-4xl text-white">{formatINR(headline)}</p>}
            </>
          ) : (
            `${books.visible.length} entries`
          )
        }
        actions={
          <>
            {monthly && <MonthSwitch month={month} onChange={(m) => update(filter, { m: m === monthKeyOf(today) ? null : m })} />}
            <button type="button" className="btn-primary" onClick={() => openForm({ type: config.form })}>
              <Plus size={16} aria-hidden />
              {config.cta}
            </button>
          </>
        }
      />

      <div className="flex flex-wrap items-center gap-2">
        <label className="relative min-w-0 flex-1 basis-56">
          <span className="sr-only">Search</span>
          <Search size={16} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-mute" aria-hidden />
          <input type="search" className="field pl-10" placeholder="Search entries" value={filter.q} onChange={(e) => update({ ...filter, q: e.target.value })} />
        </label>
        <button type="button" className="btn-quiet" onClick={() => setFiltering(true)}>
          <Filter size={15} aria-hidden /> Filters{active > 0 ? ` (${active})` : ''}
        </button>
      </div>

      {hasTrips && active === 0 && (
        <div className="flex items-center gap-2">
          <Chip active={params.get('g') !== '0'} onClick={() => update(filter, { g: params.get('g') === '0' ? null : '0' })}>
            ✈️ Group trips
          </Chip>
          <span className="text-xs text-mute">{grouping ? 'Each trip shows once, on its last day.' : 'Showing every entry on its own.'}</span>
        </div>
      )}

      {chips.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          {chips.map((c) => (
            <button key={c.key} type="button" onClick={c.clear} className="inline-flex items-center gap-1.5 rounded-full border border-brand/40 bg-brand/10 px-3 py-1 text-xs text-brand" aria-label={`Remove filter: ${c.label}`}>
              {c.label} <X size={12} aria-hidden />
            </button>
          ))}
          <Chip onClick={() => update(emptyFilter())}>Clear all</Chip>
        </div>
      )}

      {books.loading ? (
        <div className="h-40" aria-busy="true" />
      ) : feed.length === 0 ? (
        <EmptyState action={active > 0 ? <button type="button" className="btn-quiet" onClick={() => update(emptyFilter())}>Clear filters</button> : <button type="button" className="btn-quiet" onClick={() => openForm({ type: config.form })}>{config.cta}</button>}>
          {active > 0 || dated ? 'Nothing matches these filters.' : config.empty}
        </EmptyState>
      ) : (
        <>
          {/* One flowing grid, newest first. Every card carries its own date, so there are no gaps between days. */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-5">
            {visibleFeed.map((item) =>
              item.kind === 'trip' ? (
                <TripCard key={`trip-${item.trip.id}`} trip={item.trip} />
              ) : (
                <TxCard key={item.tx.id} tx={item.tx} category={item.tx.categoryId ? books.categoryById.get(item.tx.categoryId) : undefined} />
              ),
            )}
          </div>
          {feed.length > shown && (
            <div className="text-center">
              <button type="button" className="btn-quiet" onClick={() => setShown((n) => n + PAGE)}>Show more ({feed.length - shown} left)</button>
            </div>
          )}
        </>
      )}

      <FilterSheet open={filtering} filter={filter} onChange={(f) => update(f)} onClose={() => setFiltering(false)} categories={books.categories} types={config.types} />
    </div>
  );
}
