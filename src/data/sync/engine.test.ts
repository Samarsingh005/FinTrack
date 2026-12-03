import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { getDb } from '../db';
import { Repo } from '../repo';
import { seedReal } from '../seed';
import { SyncEngine } from './engine';
import { MemoryRemote } from './memoryAdapter';
import type { Budget, Investment, PlannerItem } from '../../domain/types';

let n = 0;
let clock = Date.UTC(2026, 11, 1, 6, 30);

function device() {
  n += 1;
  const db = getDb('real', `sync-test-${n}`);
  const repo = new Repo(db, { sync: true, timezone: 'Asia/Kolkata', now: () => (clock += 1000), newId: () => `d${n}-${(clock += 1)}` });
  return { db, repo };
}

const engineFor = (db: ReturnType<typeof device>['db'], remote: MemoryRemote) => new SyncEngine(db, remote, { now: () => clock });

describe('syncing between devices', () => {
  it('a record entered on one device appears on the other', async () => {
    const remote = new MemoryRemote();
    const laptop = device();
    const phone = device();
    const tx = await laptop.repo.addTransaction({ type: 'expense', title: 'Coffee', amount: 15000 });

    await engineFor(laptop.db, remote).syncNow();
    expect(await laptop.db.outbox.count()).toBe(0);
    await engineFor(phone.db, remote).syncNow();
    expect((await phone.db.transactions.get(tx.id))?.title).toBe('Coffee');
  });

  it('many quick edits are sent as one change carrying the latest state', async () => {
    const remote = new MemoryRemote();
    const a = device();
    const tx = await a.repo.addTransaction({ type: 'expense', amount: 100 });
    await a.repo.updateTransaction(tx.id, { amount: 200 });
    await a.repo.updateTransaction(tx.id, { amount: 300 });
    expect(await a.db.outbox.filter((o) => o.collection === 'transactions').count()).toBe(1);
    await engineFor(a.db, remote).syncNow();
    expect((remote.get('transactions', tx.id)?.data as { amount: number }).amount).toBe(300);
  });

  it('a deletion syncs as a hidden record, not as a missing one', async () => {
    const remote = new MemoryRemote();
    const a = device();
    const b = device();
    const tx = await a.repo.addTransaction({ type: 'expense', amount: 100 });
    await engineFor(a.db, remote).syncNow();
    await engineFor(b.db, remote).syncNow();
    await a.repo.deleteTransaction(tx.id);
    await engineFor(a.db, remote).syncNow();
    await engineFor(b.db, remote).syncNow();
    expect((await b.db.transactions.get(tx.id))?.deletedAt).toBeTruthy();
  });
});

describe('offline behaviour', () => {
  it('keeps changes queued while offline and sends them once back online', async () => {
    const remote = new MemoryRemote();
    const a = device();
    const engine = engineFor(a.db, remote);
    remote.online = false;
    await a.repo.addTransaction({ type: 'expense', amount: 100 });
    await a.repo.addTransaction({ type: 'expense', amount: 200 });
    await engine.syncNow();
    expect(engine.getStatus().state).toBe('offline');
    expect(engine.getStatus().pending).toBe(2);
    expect(await a.db.transactions.count()).toBe(2);

    remote.online = true;
    await engine.syncNow();
    expect(engine.getStatus().state).toBe('idle');
    expect(engine.getStatus().pending).toBe(0);
    expect(remote.size).toBe(2);
  });

  it('reports an ended cloud session separately from being offline', async () => {
    const remote = new MemoryRemote();
    remote.requireAuth = true;
    const a = device();
    await a.repo.addTransaction({ type: 'expense', amount: 100 });
    const engine = engineFor(a.db, remote);
    await engine.syncNow();
    expect(engine.getStatus().state).toBe('auth');
    expect(await a.db.outbox.count()).toBe(1);
  });
});

describe('conflicts (last write wins, nothing silently lost)', () => {
  it('the newer edit wins on both devices', async () => {
    const remote = new MemoryRemote();
    const a = device();
    const b = device();
    const tx = await a.repo.addTransaction({ type: 'expense', title: 'Dinner', amount: 100 });
    await engineFor(a.db, remote).syncNow();
    await engineFor(b.db, remote).syncNow();

    await a.repo.updateTransaction(tx.id, { amount: 111 }); // earlier
    await b.repo.updateTransaction(tx.id, { amount: 222 }); // later

    await engineFor(a.db, remote).syncNow();
    await engineFor(b.db, remote).syncNow();
    await engineFor(a.db, remote).syncNow();

    expect((await a.db.transactions.get(tx.id))?.amount).toBe(222);
    expect((await b.db.transactions.get(tx.id))?.amount).toBe(222);
  });

  it('the losing offline edit is kept in the history so it can be recovered', async () => {
    const remote = new MemoryRemote();
    const a = device();
    const b = device();
    const tx = await a.repo.addTransaction({ type: 'expense', amount: 100 });
    await engineFor(a.db, remote).syncNow();
    await engineFor(b.db, remote).syncNow();

    await a.repo.updateTransaction(tx.id, { amount: 111 }); // a goes first but stays unsent
    await b.repo.updateTransaction(tx.id, { amount: 222 });
    await engineFor(b.db, remote).syncNow();
    await engineFor(a.db, remote).syncNow();

    const conflicts = (await a.db.history.toArray()).filter((h) => h.reason === 'conflict');
    expect(conflicts).toHaveLength(1);
    expect((conflicts[0].before as { amount: number }).amount).toBe(111);
    expect((await a.db.transactions.get(tx.id))?.amount).toBe(222);
  });

  it('a stale push never overwrites a newer cloud copy', async () => {
    const remote = new MemoryRemote();
    const a = device();
    const b = device();
    const tx = await a.repo.addTransaction({ type: 'expense', amount: 100 });
    await engineFor(a.db, remote).syncNow();
    await engineFor(b.db, remote).syncNow();
    await a.repo.updateTransaction(tx.id, { amount: 111 });
    await b.repo.updateTransaction(tx.id, { amount: 222 });
    await engineFor(b.db, remote).syncNow();
    await engineFor(a.db, remote).syncNow(); // pushes the older edit
    expect((remote.get('transactions', tx.id)?.data as { amount: number }).amount).toBe(222);
  });
});

describe('first-run defaults on two devices', () => {
  it('seeded defaults never overwrite an edited opening balance', async () => {
    const remote = new MemoryRemote();
    const a = device();
    const b = device();
    await seedReal(a.db, true);
    await engineFor(a.db, remote).syncNow();
    await a.repo.updateTransaction('opening_bank', { amount: 5000000 });
    await engineFor(a.db, remote).syncNow();

    await seedReal(b.db, true); // second device sets itself up with the same defaults
    await engineFor(b.db, remote).syncNow();
    await engineFor(a.db, remote).syncNow();

    expect((await b.db.transactions.get('opening_bank'))?.amount).toBe(5000000);
    expect((await a.db.transactions.get('opening_bank'))?.amount).toBe(5000000);
    expect(await b.db.transactions.count()).toBe(4); // no duplicates
    expect(await b.db.categories.count()).toBe(await a.db.categories.count());
  });
});

describe('purge', () => {
  it('removes the cloud copy too', async () => {
    const remote = new MemoryRemote();
    const a = device();
    const tx = await a.repo.addTransaction({ type: 'expense', amount: 1 });
    await a.repo.deleteTransaction(tx.id);
    await engineFor(a.db, remote).syncNow();
    expect(remote.get('transactions', tx.id)).toBeDefined();
    clock += 40 * 86400000;
    await a.repo.purgeExpired();
    await engineFor(a.db, remote).syncNow();
    expect(remote.get('transactions', tx.id)).toBeUndefined();
  });
});

describe('photos and the other collections', () => {
  it('a photo is uploaded once, and appears on the other device with its record', async () => {
    const remote = new MemoryRemote();
    const phone = device();
    const laptop = device();
    const bytes = new Uint8Array([1, 2, 3, 4, 5]).buffer;
    const imageRef = await phone.repo.saveAttachment(bytes, 'image/jpeg');
    const tx = await phone.repo.addTransaction({ type: 'expense', title: 'Receipt', amount: 5000, imageRef });
    expect(await engineFor(phone.db, remote).syncNow().then(() => phone.db.attachments.get(imageRef))).toMatchObject({ uploaded: 1 });
    expect(remote.files.has(imageRef)).toBe(true);

    await engineFor(laptop.db, remote).syncNow();
    expect((await laptop.db.transactions.get(tx.id))?.imageRef).toBe(imageRef);
    const copy = await laptop.db.attachments.get(imageRef);
    expect(copy?.mime).toBe('image/jpeg');
    expect(new Uint8Array(copy!.data)).toEqual(new Uint8Array([1, 2, 3, 4, 5]));
  });

  it('an unsent photo counts as pending and is kept when offline', async () => {
    const remote = new MemoryRemote();
    remote.online = false;
    const a = device();
    const imageRef = await a.repo.saveAttachment(new Uint8Array([9]).buffer, 'image/png');
    const engine = engineFor(a.db, remote);
    expect(await engine.refreshPending()).toBe(1);
    await engine.syncNow();
    expect(engine.getStatus().state).toBe('offline');
    expect(engine.getStatus().pending).toBe(1);
    remote.online = true;
    await engine.syncNow();
    expect(engine.getStatus().pending).toBe(0);
    expect(remote.files.has(imageRef)).toBe(true);
  });

  it('budgets, investments and planner items travel like transactions do', async () => {
    const remote = new MemoryRemote();
    const a = device();
    const b = device();
    await a.repo.saveRecord<Budget>('budgets', 'budget_2026-12', { month: '2026-12', total: 3000000, allocations: { cat_food: 500000 } });
    await a.repo.createRecord<Investment>('investments', { kind: 'stock', name: 'Harbor Steel' });
    await a.repo.saveRecord<PlannerItem>('planner', 'p1', { kind: 'goal', title: 'Emergency fund', status: 'open' });
    await engineFor(a.db, remote).syncNow();
    await engineFor(b.db, remote).syncNow();
    expect((await b.db.budgets.get('budget_2026-12'))?.allocations).toEqual({ cat_food: 500000 });
    expect(await b.db.investments.count()).toBe(1);
    expect((await b.db.planner.get('p1'))?.title).toBe('Emergency fund');
  });
});
