import { Pencil, Plus, Trash2, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import { deleteTrip, setTripFor } from '../data/tripActions';
import { categoryEmoji, UNCATEGORISED_ID } from '../domain/categories';
import { addDays, dateLabel } from '../domain/dates';
import { formatINR } from '../domain/money';
import { summarizeTrip } from '../domain/trips';
import type { Trip } from '../domain/types';
import { useBooks } from '../hooks/useBooks';
import { useApp } from '../state';
import { useUi } from '../state/ui';
import { ConfirmDialog } from './kit';
import { Modal } from './Modal';
import { toast } from './Toast';
import { TripForm } from './TripForm';
import { tripRange } from './TripCard';

/** Opens one trip in a dialog: what it cost, what was bought, and which entries belong to it. */
export function TripDetailHost() {
  const id = useUi((s) => s.tripId);
  const close = useUi((s) => s.closeTrip);
  const books = useBooks();
  const trip = id ? books.tripById.get(id) : undefined;
  return (
    <Modal open={Boolean(id && trip)} title="Trip" quietTitle onClose={close}>
      {trip && <Body key={trip.id} trip={trip} onClose={close} />}
    </Modal>
  );
}

function Body({ trip, onClose }: { trip: Trip; onClose: () => void }) {
  const books = useBooks();
  const repo = useApp((s) => s.repo);
  const openDetail = useUi((s) => s.openDetail);
  const [editing, setEditing] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [adding, setAdding] = useState(false);
  const s = useMemo(() => summarizeTrip(trip, books.visible), [trip, books.visible]);
  const catOf = (id: string | undefined) => books.categoryById.get(id ?? UNCATEGORISED_ID);
  const top = s.byCategory[0]?.amount ?? 1;
  const over = s.budgetLeft !== undefined && s.budgetLeft < 0;

  const remove = async (id: string) => {
    if (!repo) return;
    await setTripFor(repo, [id], null);
    toast('Taken out of the trip');
  };
  const dropTrip = async () => {
    if (!repo) return;
    await deleteTrip(repo, trip.id);
    toast('Trip deleted. Its entries are untouched.');
    onClose();
  };

  return (
    <div className="space-y-5">
      <header className="flex items-start gap-3">
        <span className="grid size-14 shrink-0 place-items-center rounded-2xl bg-mint-100 text-3xl" aria-hidden>{trip.emoji ?? '✈️'}</span>
        <div className="min-w-0 flex-1">
          <h3 className="font-display text-xl font-bold leading-tight">{trip.name}</h3>
          <p className="text-sm text-mute">{tripRange(trip)} · {s.days} {s.days === 1 ? 'day' : 'days'}</p>
          {trip.notes && <p className="mt-1 text-sm text-mute">{trip.notes}</p>}
        </div>
      </header>

      <dl className="grid grid-cols-2 gap-2">
        <Tile label="Spent on the trip" value={formatINR(s.total)} big />
        <Tile label="Per day" value={formatINR(s.perDay)} />
        <Tile label="Items" value={String(s.items.length)} />
        {s.budgetLeft !== undefined ? (
          <Tile label={over ? 'Over budget by' : 'Budget left'} value={formatINR(Math.abs(s.budgetLeft))} tone={over ? 'text-ruby' : undefined} />
        ) : (
          <Tile label="Refunded" value={formatINR(s.refunded)} />
        )}
      </dl>

      {s.byCategory.length > 0 && (
        <section aria-label="Where it went">
          <h4 className="mb-2 text-sm font-semibold">Where it went</h4>
          <ul className="space-y-2">
            {s.byCategory.slice(0, 5).map((c) => {
              const cat = catOf(c.categoryId);
              return (
                <li key={c.categoryId} className="flex items-center gap-2 text-sm">
                  <span aria-hidden className="w-6 text-center">{categoryEmoji(cat)}</span>
                  <span className="w-24 shrink-0 truncate">{cat?.name ?? 'Other'}</span>
                  <span className="h-2 flex-1 overflow-hidden rounded-full bg-obsidian" aria-hidden>
                    <span className="block h-full rounded-full" style={{ width: `${Math.max(4, (c.amount / top) * 100)}%`, background: cat?.color ?? '#19B57C' }} />
                  </span>
                  <span className="money w-20 shrink-0 text-right">{formatINR(c.amount)}</span>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      <section aria-label="Items bought">
        <div className="mb-2 flex items-center justify-between">
          <h4 className="text-sm font-semibold">Items bought</h4>
          <button type="button" className="btn-quiet !min-h-9 !px-3 text-sm" onClick={() => setAdding((v) => !v)} aria-expanded={adding}>
            <Plus size={16} aria-hidden /> Add entries
          </button>
        </div>
        {adding && <Picker trip={trip} onDone={() => setAdding(false)} />}
        {s.items.length === 0 && !adding && <p className="rounded-2xl bg-obsidian/60 p-4 text-sm text-mute">Nothing yet. Pick “Trip or event” when you add an expense, or use Add entries to pull in ones you already have.</p>}
        <ul className="grid gap-2 sm:grid-cols-2">
          {s.items.map((t) => {
            const cat = catOf(t.categoryId);
            return (
              <li key={t.id} className="flex items-center gap-2 rounded-2xl border border-hairline bg-surface p-2 pl-3">
                <button type="button" className="flex min-w-0 flex-1 items-center gap-2 text-left" onClick={() => openDetail(t.id)} aria-label={`Open ${t.title || cat?.name || 'entry'}`}>
                  <span className="grid size-9 shrink-0 place-items-center rounded-xl text-lg" style={{ background: `${cat?.color ?? '#19B57C'}26` }} aria-hidden>{categoryEmoji(cat)}</span>
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-medium">{t.title || cat?.name || 'Expense'}</span>
                    <span className="block text-xs text-mute">{dateLabel(t.date)}</span>
                  </span>
                </button>
                <span className="money text-sm font-semibold">{formatINR(t.amount ?? 0)}</span>
                <button type="button" className="grid size-9 place-items-center rounded-full text-mute hover:text-ink" aria-label={`Take ${t.title || 'entry'} out of this trip`} onClick={() => void remove(t.id)}>
                  <X size={16} aria-hidden />
                </button>
              </li>
            );
          })}
        </ul>
      </section>

      <div className="flex flex-wrap justify-between gap-2 border-t border-hairline pt-4">
        <button type="button" className="btn-quiet text-ruby" onClick={() => setConfirm(true)}><Trash2 size={16} aria-hidden /> Delete trip</button>
        <button type="button" className="btn-primary" onClick={() => setEditing(true)}><Pencil size={16} aria-hidden /> Edit trip</button>
      </div>

      <TripForm open={editing} trip={trip} onClose={() => setEditing(false)} />
      <ConfirmDialog
        open={confirm}
        danger
        title="Delete this trip?"
        body="Only the group goes away. Every entry stays exactly as it is, with the same amount, date and balance."
        confirmLabel="Delete trip"
        onConfirm={() => void dropTrip()}
        onClose={() => setConfirm(false)}
      />
    </div>
  );
}

function Tile({ label, value, big, tone }: { label: string; value: string; big?: boolean; tone?: string }) {
  return (
    <div className={`rounded-2xl border border-hairline bg-surface p-3 ${big ? 'col-span-2' : ''}`}>
      <dt className="text-xs text-mute">{label}</dt>
      <dd className={`money font-bold ${big ? 'text-2xl' : 'text-lg'} ${tone ?? ''}`}>{value}</dd>
    </div>
  );
}

/** Expenses not on any trip, near the trip's dates first, to tick and add in one go. */
function Picker({ trip, onDone }: { trip: Trip; onDone: () => void }) {
  const books = useBooks();
  const repo = useApp((s) => s.repo);
  const [all, setAll] = useState(false);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const from = addDays(trip.startDate, -5);
  const to = addDays(trip.endDate, 5);
  const list = useMemo(
    () =>
      books.visible
        .filter((t) => t.type === 'expense' && t.status === 'posted' && !t.tripId && (all || (t.date >= from && t.date <= to)))
        .sort((a, b) => `${b.date} ${b.time}`.localeCompare(`${a.date} ${a.time}`))
        .slice(0, 80),
    [books.visible, all, from, to],
  );
  const toggle = (id: string) => setPicked((p) => { const n = new Set(p); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const add = async () => {
    if (!repo || picked.size === 0) return;
    await setTripFor(repo, [...picked], trip.id);
    toast(`${picked.size} added to the trip`);
    onDone();
  };
  return (
    <div className="mb-3 rounded-2xl border border-hairline bg-obsidian/50 p-3">
      <div className="mb-2 flex items-center justify-between text-xs text-mute">
        <span>{all ? 'Latest expenses not on a trip' : `Expenses from ${dateLabel(from)} to ${dateLabel(to)}`}</span>
        <button type="button" className="font-medium text-brand underline-offset-2 hover:underline" onClick={() => setAll((v) => !v)}>{all ? 'Near the trip' : 'Show all'}</button>
      </div>
      {list.length === 0 ? (
        <p className="py-3 text-sm text-mute">No loose expenses here.</p>
      ) : (
        <ul className="max-h-64 space-y-1 overflow-y-auto">
          {list.map((t) => (
            <li key={t.id}>
              <label className="flex min-h-11 cursor-pointer items-center gap-3 rounded-xl px-2 hover:bg-surface">
                <input type="checkbox" className="size-4" checked={picked.has(t.id)} onChange={() => toggle(t.id)} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm">{t.title || books.categoryById.get(t.categoryId ?? '')?.name || 'Expense'}</span>
                  <span className="block text-xs text-mute">{dateLabel(t.date)}</span>
                </span>
                <span className="money text-sm">{formatINR(t.amount ?? 0)}</span>
              </label>
            </li>
          ))}
        </ul>
      )}
      <div className="mt-2 flex justify-end gap-2">
        <button type="button" className="btn-quiet" onClick={onDone}>Cancel</button>
        <button type="button" className="btn-primary" disabled={picked.size === 0} onClick={() => void add()}>{picked.size > 0 ? `Add ${picked.size} to trip` : 'Add to trip'}</button>
      </div>
    </div>
  );
}
