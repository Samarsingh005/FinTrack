import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { ValidationError } from '../domain/validate';
import { closeDb, getDb, type FinanceDB } from './db';
import { Repo, RETENTION_DAYS } from './repo';
import { seedDummy, seedReal } from './seed';

let n = 0;
let clock = Date.UTC(2026, 11, 1, 6, 30); // 12:00 in India
const tick = (ms = 1000) => (clock += ms);

function fresh(sync: boolean): { db: FinanceDB; repo: Repo; name: string } {
  n += 1;
  const name = `repo-test-${n}`;
  const db = getDb('real', name);
  const repo = new Repo(db, { sync, timezone: 'Asia/Kolkata', now: () => clock, newId: () => `id-${(n += 1)}` });
  return { db, repo, name };
}

describe('adding records', () => {
  let ctx: ReturnType<typeof fresh>;
  beforeEach(() => {
    ctx = fresh(true);
  });

  it('saves an almost empty expense and fills in today’s date and time', async () => {
    const tx = await ctx.repo.addTransaction({ type: 'expense' });
    expect(tx.amount).toBeNull();
    expect(tx.status).toBe('posted');
    expect(tx.date).toBe('2026-12-01');
    expect(tx.time).toBe('12:00');
    expect(await ctx.db.transactions.count()).toBe(1);
  });

  it('rejects wrong values but not missing ones', async () => {
    await expect(ctx.repo.addTransaction({ type: 'expense', amount: -5 })).rejects.toBeInstanceOf(ValidationError);
    await expect(ctx.repo.addTransaction({ type: 'expense', date: '2026-02-30' })).rejects.toBeInstanceOf(ValidationError);
    expect(await ctx.db.transactions.count()).toBe(0);
  });

  it('queues a sync item for each new record', async () => {
    const tx = await ctx.repo.addTransaction({ type: 'expense', amount: 5000 });
    expect(await ctx.db.outbox.get(`transactions:${tx.id}`)).toMatchObject({ op: 'upsert' });
  });
});

describe('editing keeps the same record (AC-02)', () => {
  it('updates in place, keeps the id and creation time, and bumps updatedAt', async () => {
    const { db, repo } = fresh(true);
    const tx = await repo.addTransaction({ type: 'expense', title: 'Lunch', amount: 25000 });
    tick();
    const edited = await repo.updateTransaction(tx.id, { amount: 27500, description: 'With dessert' });
    expect(edited.id).toBe(tx.id);
    expect(edited.createdAt).toBe(tx.createdAt);
    expect(edited.updatedAt).toBeGreaterThan(tx.updatedAt);
    expect(await db.transactions.count()).toBe(1);
    expect(edited.title).toBe('Lunch');
  });

  it('adding details later updates the same record', async () => {
    const { db, repo } = fresh(true);
    const tx = await repo.addTransaction({ type: 'expense' });
    tick();
    await repo.updateTransaction(tx.id, { title: 'Filled in later', categoryId: 'cat_food', amount: 9900 });
    expect(await db.transactions.count()).toBe(1);
    expect((await db.transactions.get(tx.id))?.title).toBe('Filled in later');
  });

  it('clearing one optional field leaves the others alone', async () => {
    const { db, repo } = fresh(true);
    const tx = await repo.addTransaction({ type: 'expense', title: 'Keep', description: 'Remove me', notes: 'Keep too', amount: 100 });
    tick();
    await repo.updateTransaction(tx.id, { description: undefined });
    const saved = (await db.transactions.get(tx.id))!;
    expect('description' in saved).toBe(false);
    expect(saved.title).toBe('Keep');
    expect(saved.notes).toBe('Keep too');
    expect(saved.amount).toBe(100);
  });

  it('keeps the previous version in the edit history', async () => {
    const { repo } = fresh(true);
    const tx = await repo.addTransaction({ type: 'expense', amount: 100 });
    tick();
    await repo.updateTransaction(tx.id, { amount: 200 });
    const history = await repo.historyOf(tx.id);
    expect(history).toHaveLength(1);
    expect((history[0].before as { amount: number }).amount).toBe(100);
    expect((history[0].after as { amount: number }).amount).toBe(200);
  });

  it('stamps strictly later even when the clock has not moved', async () => {
    const { repo } = fresh(true);
    const tx = await repo.addTransaction({ type: 'expense', amount: 1 });
    const a = await repo.updateTransaction(tx.id, { amount: 2 });
    const b = await repo.updateTransaction(tx.id, { amount: 3 });
    expect(b.updatedAt).toBeGreaterThan(a.updatedAt);
  });

  it('refuses to edit a record that does not exist', async () => {
    const { repo } = fresh(true);
    await expect(repo.updateTransaction('missing', { amount: 1 })).rejects.toThrow(/no longer exists/);
  });
});

describe('soft delete and recovery (AC-04)', () => {
  it('hides rather than removes, and can be restored', async () => {
    const { db, repo } = fresh(true);
    const tx = await repo.addTransaction({ type: 'expense', amount: 100 });
    tick();
    await repo.deleteTransaction(tx.id);
    expect((await db.transactions.get(tx.id))?.deletedAt).toBeTruthy();
    tick();
    await repo.restoreTransaction(tx.id);
    expect((await db.transactions.get(tx.id))?.deletedAt).toBeNull();
  });

  it('purges only after the retention period', async () => {
    const { db, repo } = fresh(true);
    const old = await repo.addTransaction({ type: 'expense', amount: 1 });
    const recent = await repo.addTransaction({ type: 'expense', amount: 2 });
    await repo.deleteTransaction(old.id);
    clock += (RETENTION_DAYS - 1) * 86400000;
    await repo.deleteTransaction(recent.id);
    clock += 2 * 86400000; // old is now 31 days deleted, recent only 2
    expect(await repo.purgeExpired()).toBe(1);
    expect(await db.transactions.get(old.id)).toBeUndefined();
    expect(await db.transactions.get(recent.id)).toBeDefined();
    expect(await db.outbox.get(`transactions:${old.id}`)).toMatchObject({ op: 'purge' });
  });
});

describe('Dummy mode never queues anything for the cloud', () => {
  it('writes locally with sync off', async () => {
    const { db, repo } = fresh(false);
    const tx = await repo.addTransaction({ type: 'expense', amount: 100 });
    await repo.updateTransaction(tx.id, { amount: 200 });
    await repo.deleteTransaction(tx.id);
    expect(await db.outbox.count()).toBe(0);
  });
});

describe('separate databases', () => {
  it('Dummy and Real data never share a store', async () => {
    const dummy = getDb('dummy', 'sep-dummy');
    const real = getDb('real', 'sep-real');
    await new Repo(dummy, { sync: false, timezone: 'UTC', now: () => clock }).addTransaction({ type: 'expense', title: 'sample' });
    expect(await real.transactions.count()).toBe(0);
    closeDb('dummy', 'sep-dummy');
    closeDb('real', 'sep-real');
  });
});

describe('seeding', () => {
  it('Real starts with categories, tracking start and ₹10 in every pool, once', async () => {
    const { db } = fresh(true);
    await seedReal(db, true);
    await seedReal(db, true);
    expect(await db.categories.count()).toBeGreaterThan(20);
    expect((await db.settings.get('app'))?.trackingStart).toBe('2026-09-01');
    const opens = await db.transactions.toArray();
    expect(opens).toHaveLength(4);
    expect(opens.every((t) => t.amount === 1000 && t.date === '2026-09-01')).toBe(true);
    expect(opens.every((t) => t.updatedAt === 0)).toBe(true);
  });

  it('Real seeds are not recreated after the person deletes one', async () => {
    const { db } = fresh(true);
    await seedReal(db, true);
    await db.transactions.delete('opening_cash');
    await seedReal(db, true);
    expect(await db.transactions.get('opening_cash')).toBeUndefined();
  });

  it('Demo data is a small, clearly labelled sample that never touches the outbox', async () => {
    const { db } = fresh(false);
    await seedDummy(db, '2026-12-01');
    const txs = await db.transactions.toArray();
    // Four openings, one salary and three purchases.
    expect(txs.length).toBe(8);
    expect(txs.every((t) => t.demo === true)).toBe(true);
    expect(txs.every((t) => t.date >= '2026-09-01' && t.date <= '2026-12-01')).toBe(true);
    // ₹7,000 salary and ₹1,200 savings; everything else ₹20 or less (the split purchase is two ₹10 items), no investments and no debts.
    const big = txs.filter((t) => (t.amount ?? 0) > 20_00);
    expect(big.map((t) => [t.type, t.amount]).sort()).toEqual([['income', 7000_00], ['opening', 1200_00]]);
    expect(txs.find((t) => t.type === 'opening' && t.pool === 'savings')?.amount).toBe(1200_00);
    expect(txs.filter((t) => t.type === 'expense').every((t) => (t.amount ?? 0) <= 20_00)).toBe(true);
    expect((await db.settings.get('app'))?.openingPreviousSavings).toBe(1200_00);
    expect(txs.some((t) => t.type.startsWith('investment') || t.type.startsWith('liability'))).toBe(false);
    expect(txs.some((t) => t.type === 'income')).toBe(true);
    expect(txs.some((t) => (t.splits?.length ?? 0) > 1)).toBe(true);
    expect((await db.ipos.toArray()).every((i) => i.demo === true)).toBe(true);
    expect(await db.investments.count()).toBe(0);
    expect(await db.outbox.count()).toBe(0);
  });
});
