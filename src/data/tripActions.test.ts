import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { buildLedger, poolBalances, summarizePeriod } from '../domain/ledger';
import { groupFeed, summarizeTrip, tripDays } from '../domain/trips';
import type { Trip } from '../domain/types';
import { rupees } from '../test/builders';
import { getDb } from './db';
import { Repo } from './repo';
import { createTrip, deleteTrip, editTrip, setTripFor } from './tripActions';

let n = 0;
async function setup() {
  n += 1;
  const db = getDb('real', `trip-test-${n}`);
  let clock = Date.UTC(2026, 11, 1);
  const repo = new Repo(db, { sync: true, timezone: 'Asia/Kolkata', now: () => (clock += 1000), newId: () => `t${n}-${(clock += 1)}` });
  await repo.addTransaction({ type: 'opening', pool: 'bank', amount: rupees(10000), date: '2026-09-01' });
  return { db, repo };
}
const spend = (repo: Repo, amount: number, date: string, o: Record<string, unknown> = {}) =>
  repo.addTransaction({ type: 'expense', amount: rupees(amount), date, time: '12:00', pool: 'bank', paymentMethod: 'upi', fundingSource: 'current_salary', categoryId: 'cat_food', status: 'posted', ...o });
const live = async (db: Awaited<ReturnType<typeof setup>>['db']) => (await db.transactions.toArray()).filter((t) => !t.deletedAt);
const tripOf = (db: Awaited<ReturnType<typeof setup>>['db']) => db.trips.toArray().then((l) => l.filter((t) => !t.deletedAt));

describe('trips', () => {
  it('checks the name and dates', async () => {
    const { repo } = await setup();
    await expect(createTrip(repo, { name: ' ', startDate: '2026-12-01', endDate: '2026-12-03' })).rejects.toThrow();
    await expect(createTrip(repo, { name: 'Goa', startDate: '2026-12-05', endDate: '2026-12-03' })).rejects.toThrow();
    await expect(createTrip(repo, { name: 'Goa', startDate: '2026-12-01', endDate: '2026-12-03', budget: 0 })).rejects.toThrow();
  });

  it('adds up a trip across days, ignores other entries, subtracts refunds and shows budget left', async () => {
    const { db, repo } = await setup();
    const trip = await createTrip(repo, { name: 'Goa', startDate: '2026-12-10', endDate: '2026-12-12', emoji: '🏖️', budget: rupees(5000) });
    const a = await spend(repo, 1200, '2026-12-10');
    const b = await spend(repo, 800, '2026-12-11', { categoryId: 'cat_transport' });
    await spend(repo, 999, '2026-12-11'); // not on the trip
    await setTripFor(repo, [a.id, b.id], trip.id);
    await repo.addTransaction({ type: 'refund', amount: rupees(200), date: '2026-12-12', time: '10:00', pool: 'bank', linkedId: b.id, status: 'posted' });
    const s = summarizeTrip(trip, await live(db));
    expect(tripDays(trip)).toBe(3);
    expect(s.items.map((t) => t.id)).toEqual([a.id, b.id]);
    expect(s.total).toBe(rupees(1800));
    expect(s.refunded).toBe(rupees(200));
    expect(s.perDay).toBe(rupees(600));
    expect(s.budgetLeft).toBe(rupees(3200));
    expect(s.byCategory[0]?.categoryId).toBe('cat_food');
    expect(s.byDay.map((d) => d.date)).toEqual(['2026-12-10', '2026-12-11']);
  });

  it('is only a label: balances and monthly spending are the same with or without the trip', async () => {
    const { db, repo } = await setup();
    const e = await spend(repo, 700, '2026-12-10');
    const before = buildLedger(await live(db));
    const trip = await createTrip(repo, { name: 'Trip', startDate: '2026-12-09', endDate: '2026-12-11' });
    await setTripFor(repo, [e.id], trip.id);
    const after = buildLedger(await live(db));
    expect(poolBalances(after)).toEqual(poolBalances(before));
    expect(summarizePeriod(after, '2026-12-01', '2026-12-31').consumption).toBe(summarizePeriod(before, '2026-12-01', '2026-12-31').consumption);
  });

  it('shows the trip once, on its end date, in place of its entries', async () => {
    const { db, repo } = await setup();
    const trip = await createTrip(repo, { name: 'Goa', startDate: '2026-12-10', endDate: '2026-12-12' });
    const a = await spend(repo, 100, '2026-12-10');
    const lone = await spend(repo, 50, '2026-12-11');
    await setTripFor(repo, [a.id], trip.id);
    const txs = await live(db);
    const trips = new Map<string, Trip>([[trip.id, trip]]);
    const feed = groupFeed(txs.filter((t) => t.type === 'expense'), trips, { from: '2026-12-01', to: '2026-12-31' });
    expect(feed.map((f) => (f.kind === 'trip' ? `trip:${f.trip.name}` : f.tx.id))).toEqual(['trip:Goa', lone.id]);
    const other = groupFeed(txs.filter((t) => t.type === 'expense'), trips, { from: '2027-01-01', to: '2027-01-31' });
    expect(other.some((f) => f.kind === 'trip')).toBe(false);
    expect(other.some((f) => f.kind === 'tx' && f.tx.id === a.id)).toBe(false);
  });

  it('edits a trip, and deleting it keeps every entry, ungrouped', async () => {
    const { db, repo } = await setup();
    const trip = await createTrip(repo, { name: 'Goa', startDate: '2026-12-10', endDate: '2026-12-12' });
    const a = await spend(repo, 100, '2026-12-10');
    await setTripFor(repo, [a.id], trip.id);
    await editTrip(repo, trip.id, { name: 'Goa 2026', startDate: '2026-12-10', endDate: '2026-12-13', notes: 'with friends' });
    expect((await tripOf(db))[0]?.name).toBe('Goa 2026');
    await deleteTrip(repo, trip.id);
    expect(await tripOf(db)).toHaveLength(0);
    const kept = (await live(db)).find((t) => t.id === a.id);
    expect(kept?.amount).toBe(rupees(100));
    expect(kept?.tripId).toBeUndefined();
  });

  it('queues trips and their entries for sync', async () => {
    const { db, repo } = await setup();
    const trip = await createTrip(repo, { name: 'Goa', startDate: '2026-12-10', endDate: '2026-12-12' });
    expect(await db.outbox.get(`trips:${trip.id}`)).toBeTruthy();
  });
});
