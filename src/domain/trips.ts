import { UNCATEGORISED_ID } from './categories';
import { addDays } from './dates';
import type { Paise } from './money';
import type { Transaction, Trip } from './types';

/**
 * A trip is a label that several entries share. Nothing here moves money: balances, budgets and reports
 * still see every entry on its own date. This file only adds up what a trip cost and decides how to show it.
 */

export interface TripSummary {
  /** Spent on the trip, after any refunds. */
  total: Paise;
  refunded: Paise;
  /** The expense entries, oldest first. */
  items: Transaction[];
  /** Calendar days from the first to the last day of the trip, both counted. */
  days: number;
  perDay: Paise;
  byCategory: { categoryId: string; amount: Paise }[];
  byDay: { date: string; amount: Paise }[];
  /** Budget minus total, when a budget was set. Negative means over. */
  budgetLeft?: Paise;
}

const stamp = (t: Transaction) => `${t.date} ${t.time}`;

export function tripMembers(tripId: string, txs: Iterable<Transaction>): Transaction[] {
  const out: Transaction[] = [];
  for (const t of txs) if (t.tripId === tripId && !t.deletedAt && t.status === 'posted' && t.type === 'expense') out.push(t);
  return out.sort((a, b) => stamp(a).localeCompare(stamp(b)));
}

export function tripDays(trip: Pick<Trip, 'startDate' | 'endDate'>): number {
  let n = 1;
  for (let d = trip.startDate; d < trip.endDate && n < 4000; d = addDays(d, 1)) n += 1;
  return n;
}

export function summarizeTrip(trip: Trip, txs: Transaction[]): TripSummary {
  const items = tripMembers(trip.id, txs);
  const ids = new Set(items.map((t) => t.id));
  const refunded = txs
    .filter((t) => t.type === 'refund' && !t.deletedAt && t.status === 'posted' && t.linkedId && ids.has(t.linkedId))
    .reduce((sum, t) => sum + (t.amount ?? 0), 0);
  const spent = items.reduce((sum, t) => sum + (t.amount ?? 0), 0);
  const total = spent - refunded;

  const cat = new Map<string, number>();
  for (const t of items) {
    if (t.splits && t.splits.length > 0) for (const s of t.splits) cat.set(s.categoryId, (cat.get(s.categoryId) ?? 0) + s.amount);
    else cat.set(t.categoryId ?? UNCATEGORISED_ID, (cat.get(t.categoryId ?? UNCATEGORISED_ID) ?? 0) + (t.amount ?? 0));
  }
  const day = new Map<string, number>();
  for (const t of items) day.set(t.date, (day.get(t.date) ?? 0) + (t.amount ?? 0));

  const days = tripDays(trip);
  return {
    total,
    refunded,
    items,
    days,
    perDay: Math.round(total / days),
    byCategory: [...cat].map(([categoryId, amount]) => ({ categoryId, amount })).sort((a, b) => b.amount - a.amount),
    byDay: [...day].map(([date, amount]) => ({ date, amount })).sort((a, b) => a.date.localeCompare(b.date)),
    budgetLeft: trip.budget ? trip.budget - total : undefined,
  };
}

export type FeedItem = { kind: 'tx'; key: string; tx: Transaction } | { kind: 'trip'; key: string; trip: Trip };

/**
 * Turns a list of entries into what the page shows: entries that belong to a trip disappear from the list
 * and the trip appears once, on its end date. Trips whose end date is outside `range` are left out.
 * An entry whose trip no longer exists simply shows as itself.
 */
export function groupFeed(list: Transaction[], trips: Map<string, Trip>, range: { from: string; to: string } | null): FeedItem[] {
  const out: FeedItem[] = [];
  for (const tx of list) {
    if (tx.tripId && trips.has(tx.tripId)) continue;
    out.push({ kind: 'tx', key: `${tx.date} ${tx.time}`, tx });
  }
  for (const trip of trips.values()) {
    if (range && (trip.endDate < range.from || trip.endDate > range.to)) continue;
    out.push({ kind: 'trip', key: `${trip.endDate} 23:59`, trip });
  }
  return out.sort((a, b) => b.key.localeCompare(a.key));
}
