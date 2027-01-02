import { useMemo } from 'react';
import { dateLabel } from '../domain/dates';
import { categoryEmoji } from '../domain/categories';
import { formatINR } from '../domain/money';
import { summarizeTrip } from '../domain/trips';
import type { Trip } from '../domain/types';
import { useBooks } from '../hooks/useBooks';
import { useUi } from '../state/ui';

/** "10–12 Dec 2026" or, across months, "28 Nov – 2 Dec 2026". */
export function tripRange(trip: Pick<Trip, 'startDate' | 'endDate'>): string {
  if (trip.startDate === trip.endDate) return dateLabel(trip.endDate);
  const [sy, sm, sd] = trip.startDate.split('-');
  const [ey, em] = trip.endDate.split('-');
  const end = dateLabel(trip.endDate);
  if (sy === ey && sm === em) return `${Number(sd)}–${end}`;
  return `${dateLabel(trip.startDate).replace(` ${sy}`, '')} – ${end}`;
}

/** The group card: one card standing for a whole trip, with a peek at what was bought. */
export function TripCard({ trip }: { trip: Trip }) {
  const books = useBooks();
  const openTrip = useUi((s) => s.openTrip);
  const s = useMemo(() => summarizeTrip(trip, books.visible), [trip, books.visible]);
  const over = s.budgetLeft !== undefined && s.budgetLeft < 0;
  const pct = trip.budget ? Math.min(100, Math.round((s.total / trip.budget) * 100)) : 0;
  return (
    <button
      type="button"
      onClick={() => openTrip(trip.id)}
      aria-label={`Trip ${trip.name}, ${formatINR(s.total)} spent. Open details`}
      className="hdr-art relative col-span-full flex min-h-[11rem] flex-col justify-between overflow-hidden rounded-[28px] p-4 text-left text-white shadow-card transition-transform active:scale-[0.985] sm:col-span-2"
      style={{ backgroundImage: 'linear-gradient(135deg, #0B8577 0%, #0A6A49 60%, #124F2A 100%)' }}
    >
      <span aria-hidden className="pointer-events-none absolute -bottom-10 -right-6 h-32 w-32 rounded-full bg-lime-400/25 blur-2xl" />
      <span className="relative flex items-start gap-3">
        <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-white/90 text-2xl shadow-sm" aria-hidden>{trip.emoji ?? '✈️'}</span>
        <span className="min-w-0 flex-1">
          <span className="block truncate font-display text-lg font-bold leading-tight">{trip.name}</span>
          <span className="block text-xs text-mint-100/85">{tripRange(trip)} · {s.days} {s.days === 1 ? 'day' : 'days'}</span>
        </span>
        <span className="rounded-full bg-lime-400 px-2.5 py-1 text-[11px] font-semibold text-mint-950">Trip</span>
      </span>
      <span className="relative mt-3 flex items-end justify-between gap-3">
        <span>
          <span className="money block text-[1.9rem] font-bold leading-none">{formatINR(s.total)}</span>
          <span className="mt-1 block text-xs text-mint-100/85">
            {s.items.length} {s.items.length === 1 ? 'item' : 'items'}
            {s.items.length > 0 && <> · about {formatINR(s.perDay)} a day</>}
          </span>
        </span>
        <span className="flex max-w-[55%] flex-wrap justify-end gap-1">
          {s.byCategory.slice(0, 3).map((c) => (
            <span key={c.categoryId} className="inline-flex items-center gap-1 rounded-full bg-white/15 px-2 py-1 text-[11px] font-medium">
              <span aria-hidden>{categoryEmoji(books.categoryById.get(c.categoryId))}</span>
              <span className="money">{formatINR(c.amount)}</span>
            </span>
          ))}
        </span>
      </span>
      {trip.budget ? (
        <span className="relative mt-3 block">
          <span className="block h-1.5 overflow-hidden rounded-full bg-white/20" aria-hidden>
            <span className={`block h-full rounded-full ${over ? 'bg-red-400' : 'bg-lime-400'}`} style={{ width: `${pct}%` }} />
          </span>
          <span className="mt-1 block text-[11px] text-mint-100/85">
            {over ? `${formatINR(-(s.budgetLeft ?? 0))} over the ${formatINR(trip.budget)} budget` : `${formatINR(s.budgetLeft ?? 0)} left of ${formatINR(trip.budget)}`}
          </span>
        </span>
      ) : null}
    </button>
  );
}
