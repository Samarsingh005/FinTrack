import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import type { CloudGateway, SignInResult } from '../data/sync/cloudGateway';
import { MemoryRemote } from '../data/sync/memoryAdapter';
import { zonedTimeToEpoch } from '../domain/dates';
import { createAccessConfig } from '../session/access';
import { MemoryStore } from '../session/session';
import { createAppStore, disposeDbs } from './appStore';

const IST = 'Asia/Kolkata';
const SECRET = 'my long private phrase';
let n = 0;

class FakeCloud implements CloudGateway {
  adapter = new MemoryRemote();
  signInResult: SignInResult = 'ok';
  signInCalls: string[] = [];
  started: number[] = [];
  ended = 0;
  async signIn(secret: string) {
    this.signInCalls.push(secret);
    return this.signInResult === 'ok' && secret !== SECRET ? ('invalid' as const) : this.signInResult;
  }
  async startDeviceSession(expiresAt: number) {
    this.started.push(expiresAt);
  }
  async endSession() {
    this.ended += 1;
  }
}

async function setup(options: { cloud?: FakeCloud | null; at?: string; storage?: MemoryStore; names?: { dummy: string; real: string }; withHash?: boolean } = {}) {
  n += 1;
  const names = options.names ?? { dummy: `app-dummy-${n}`, real: `app-real-${n}` };
  const clock = { t: zonedTimeToEpoch('2026-12-01', options.at ?? '10:00', IST) };
  const storage = options.storage ?? new MemoryStore();
  const cloud = options.cloud === undefined ? null : options.cloud;
  const access = options.withHash === false ? null : await createAccessConfig(SECRET, 1000);
  const store = createAppStore({ now: () => clock.t, timezone: IST, storage, access, cloud, failureDelayMs: 0, dbNames: names });
  await store.getState().init();
  return { store, clock, storage, cloud, names };
}

describe('starting up', () => {
  it('opens in Dummy mode with sample data and no real data in sight', async () => {
    const { store } = await setup();
    const s = store.getState();
    expect(s.ready).toBe(true);
    expect(s.mode).toBe('dummy');
    expect(s.expiresAt).toBeNull();
    expect(await s.db!.transactions.count()).toBeGreaterThan(50);
    expect(s.realAvailable).toBe(true);
  });
});

describe('opening Real mode', () => {
  it('opens with the right secret and ends at the next midnight', async () => {
    const { store, clock } = await setup({ at: '23:30' });
    expect(await store.getState().unlock(SECRET)).toBe('ok');
    const s = store.getState();
    expect(s.mode).toBe('real');
    expect(s.expiresAt! - clock.t).toBe(30 * 60 * 1000);
  });

  it('gives the same plain failure for any wrong input, and stays in Dummy mode', async () => {
    const { store } = await setup();
    for (const wrong of ['', 'x', 'definitely wrong phrase', 'my long private phrasE', 'admin']) {
      expect(await store.getState().unlock(wrong)).toBe('failed');
    }
    expect(store.getState().mode).toBe('dummy');
  });

  it('slows guessing: a lockout after repeated misses, even for the right secret', async () => {
    const { store } = await setup();
    for (let i = 0; i < 5; i += 1) await store.getState().unlock('wrong wrong wrong');
    expect(await store.getState().unlock(SECRET)).toBe('locked');
  });

  it('reports plainly when Real mode has not been set up on this build', async () => {
    const { store } = await setup({ withHash: false });
    expect(store.getState().realAvailable).toBe(false);
    expect(await store.getState().unlock(SECRET)).toBe('unavailable');
  });

  it('starts with the ₹10 opening balance in every pool, dated 1 September', async () => {
    const { store } = await setup();
    await store.getState().unlock(SECRET);
    const txs = await store.getState().db!.transactions.toArray();
    expect(txs).toHaveLength(4);
    expect(txs.every((t) => t.amount === 1000 && t.date === '2026-09-01')).toBe(true);
  });
});

describe('Dummy and Real never mix (AC-14)', () => {
  it('switching copies, changes and deletes nothing in either dataset', async () => {
    const { store } = await setup();
    const dummyBefore = await store.getState().db!.transactions.count();

    await store.getState().unlock(SECRET);
    await store.getState().repo!.addTransaction({ type: 'expense', title: 'Real only', amount: 12300 });
    const realDb = store.getState().db!;
    const realBefore = await realDb.transactions.count();

    await store.getState().lock('manual');
    const dummyDb = store.getState().db!;
    expect(dummyDb).not.toBe(realDb);
    expect(await dummyDb.transactions.count()).toBe(dummyBefore);
    expect((await dummyDb.transactions.toArray()).some((t) => t.title === 'Real only')).toBe(false);

    await store.getState().repo!.addTransaction({ type: 'expense', title: 'Dummy only', amount: 100 });
    await store.getState().unlock(SECRET);
    const again = await store.getState().db!.transactions.toArray();
    expect(again).toHaveLength(realBefore);
    expect(again.some((t) => t.title === 'Dummy only')).toBe(false);
    expect(again.some((t) => t.title === 'Real only')).toBe(true);
  });

  it('Dummy changes are never queued for the cloud', async () => {
    const cloud = new FakeCloud();
    const { store } = await setup({ cloud });
    await store.getState().repo!.addTransaction({ type: 'expense', amount: 500 });
    expect(await store.getState().db!.outbox.count()).toBe(0);
    expect(cloud.adapter.size).toBe(0);
  });
});

describe('five-tap switch', () => {
  it('goes straight back to Dummy mode and clears the session', async () => {
    const { store, storage } = await setup();
    await store.getState().unlock(SECRET);
    await store.getState().lock('five-tap');
    expect(store.getState().mode).toBe('dummy');
    expect(store.getState().lastLockReason).toBe('five-tap');
    expect(storage.getItem('ft.session')).toBeNull();
  });

  it('rapid repeated triggers are harmless', async () => {
    const { store } = await setup();
    await store.getState().unlock(SECRET);
    await Promise.all([store.getState().lock('five-tap'), store.getState().lock('five-tap'), store.getState().lock('five-tap')]);
    expect(store.getState().mode).toBe('dummy');
  });
});

describe('midnight expiry (spec 2.3)', () => {
  it('locks at midnight and asks for the secret again', async () => {
    const { store, clock, storage } = await setup({ at: '23:30' });
    await store.getState().unlock(SECRET);
    clock.t += 29 * 60 * 1000;
    await store.getState().checkExpiry();
    expect(store.getState().mode).toBe('real');

    clock.t += 60 * 1000; // 12:00 AM
    await store.getState().checkExpiry();
    expect(store.getState().mode).toBe('dummy');
    expect(store.getState().lastLockReason).toBe('expired');
    expect(storage.getItem('ft.session')).toBeNull();
    expect((await store.getState().db!.transactions.toArray()).every((t) => !String(t.id).startsWith('opening_') || t.id.startsWith('dummy'))).toBe(true);
  });

  it('catches a device that slept right through midnight', async () => {
    const { store, clock } = await setup({ at: '22:00' });
    await store.getState().unlock(SECRET);
    clock.t += 9 * 60 * 60 * 1000; // woke up at 7 AM
    await store.getState().checkExpiry();
    expect(store.getState().mode).toBe('dummy');
  });

  it('a reopened app on the next day starts in Dummy mode', async () => {
    const first = await setup({ at: '21:00' });
    await first.store.getState().unlock(SECRET);
    first.clock.t += 5 * 60 * 60 * 1000; // next morning
    const reopened = createAppStore({
      now: () => first.clock.t,
      timezone: IST,
      storage: first.storage,
      access: await createAccessConfig(SECRET, 1000),
      cloud: null,
      failureDelayMs: 0,
      dbNames: first.names,
    });
    await reopened.getState().init();
    expect(reopened.getState().mode).toBe('dummy');
    expect(reopened.getState().lastLockReason).toBe('expired');
  });

  it('reopening the same day keeps Real mode', async () => {
    const first = await setup({ at: '09:00' });
    await first.store.getState().unlock(SECRET);
    first.clock.t += 3 * 60 * 60 * 1000;
    const reopened = createAppStore({
      now: () => first.clock.t,
      timezone: IST,
      storage: first.storage,
      access: await createAccessConfig(SECRET, 1000),
      cloud: null,
      failureDelayMs: 0,
      dbNames: first.names,
    });
    await reopened.getState().init();
    expect(reopened.getState().mode).toBe('real');
  });

  it('does nothing in Dummy mode', async () => {
    const { store } = await setup();
    await store.getState().checkExpiry();
    expect(store.getState().mode).toBe('dummy');
  });
});

describe('with the cloud', () => {
  it('signs in with the secret, registers the device session, and syncs Real records', async () => {
    const cloud = new FakeCloud();
    const { store } = await setup({ cloud });
    expect(await store.getState().unlock(SECRET)).toBe('ok');
    expect(cloud.signInCalls).toEqual([SECRET]);
    expect(cloud.started).toHaveLength(1);

    await store.getState().repo!.addTransaction({ type: 'expense', title: 'Synced', amount: 4200 });
    await store.getState().syncNow();
    expect(store.getState().sync.state).toBe('idle');
    expect(store.getState().sync.pending).toBe(0);
    expect([...Array(cloud.adapter.size)].length).toBeGreaterThan(4);
  });

  it('a wrong secret is refused by the cloud and nothing opens', async () => {
    const cloud = new FakeCloud();
    const { store } = await setup({ cloud });
    expect(await store.getState().unlock('wrong wrong wrong')).toBe('failed');
    expect(store.getState().mode).toBe('dummy');
    expect(cloud.started).toHaveLength(0);
  });

  it('opens offline using the on-device check, and keeps changes queued', async () => {
    const cloud = new FakeCloud();
    cloud.signInResult = 'offline';
    cloud.adapter.online = false;
    const { store } = await setup({ cloud });
    expect(await store.getState().unlock('not the phrase at all')).toBe('failed');
    expect(await store.getState().unlock(SECRET)).toBe('ok');
    await store.getState().repo!.addTransaction({ type: 'expense', title: 'Offline', amount: 100 });
    await store.getState().syncNow();
    expect(store.getState().sync.state).toBe('offline');
    expect(store.getState().sync.pending).toBeGreaterThan(0);

    cloud.adapter.online = true;
    await store.getState().syncNow();
    expect(store.getState().sync.state).toBe('idle');
    expect(store.getState().sync.pending).toBe(0);
  });

  it('ends the cloud session when locking', async () => {
    const cloud = new FakeCloud();
    const { store } = await setup({ cloud });
    await store.getState().unlock(SECRET);
    await store.getState().lock('manual');
    expect(cloud.ended).toBeGreaterThan(0);
  });

  it('quietly renews a lapsed cloud sign-in from today’s secret', async () => {
    const cloud = new FakeCloud();
    const { store } = await setup({ cloud });
    await store.getState().unlock(SECRET);
    await store.getState().repo!.addTransaction({ type: 'expense', amount: 100 });
    await store.getState().syncNow(); // let the save's own background sync finish first
    cloud.adapter.requireAuth = true;
    await store.getState().repo!.addTransaction({ type: 'expense', amount: 200 });
    const before = cloud.signInCalls.length;
    // The renewal succeeds in signing in, so make the remote accept again after that call.
    const original = cloud.signIn.bind(cloud);
    cloud.signIn = async (s) => {
      cloud.adapter.requireAuth = false;
      return original(s);
    };
    await store.getState().syncNow();
    expect(cloud.signInCalls.length).toBe(before + 1);
    expect(store.getState().sync.state).toBe('idle');
  });
});

describe('cleanup', () => {
  it('disposeDbs does not throw', () => {
    expect(() => disposeDbs({ dummy: 'x', real: 'y' })).not.toThrow();
  });
});
