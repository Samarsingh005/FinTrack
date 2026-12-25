import { createStore, type StoreApi } from 'zustand/vanilla';
import { closeDb, getDb, type FinanceDB } from '../data/db';
import { Repo } from '../data/repo';
import { seedDummy, seedReal } from '../data/seed';
import type { CloudGateway } from '../data/sync/cloudGateway';
import { SyncEngine } from '../data/sync/engine';
import type { SyncStatus } from '../data/sync/types';
import { localDateOf } from '../domain/dates';
import type { Mode } from '../domain/types';
import { AttemptLimiter, MIN_SECRET_LENGTH, normalizeSecret, verifySecret, type AccessConfig } from '../session/access';
import { clearSession, createRealSession, isSessionActive, loadSession, saveSession, type KeyValueStore } from '../session/session';

export type UnlockResult = 'ok' | 'failed' | 'locked' | 'unavailable';
export type LockReason = 'manual' | 'expired' | 'five-tap';

export interface AppDeps {
  now: () => number;
  timezone: string;
  storage: KeyValueStore;
  /** Salted hash of the secret; null if Real mode hasn't been configured. */
  access: AccessConfig | null;
  /** null = run fully on this device, no cloud. */
  cloud: CloudGateway | null;
  /** Pause after a wrong secret, to slow guessing. */
  failureDelayMs?: number;
  /** Only tests change these; the app uses the defaults. */
  dbNames?: { dummy?: string; real?: string };
}

export interface AppState {
  ready: boolean;
  mode: Mode;
  db: FinanceDB | null;
  repo: Repo | null;
  /** Epoch ms when Real mode ends, or null in Dummy mode. */
  expiresAt: number | null;
  sync: SyncStatus;
  /** Whether Real mode can be opened at all on this build. */
  realAvailable: boolean;
  cloudConfigured: boolean;
  lastLockReason: LockReason | null;
  init(): Promise<void>;
  unlock(secret: string): Promise<UnlockResult>;
  lock(reason?: LockReason): Promise<void>;
  /** Called on every "the app is active" signal. Locks Real mode if its day has ended. */
  checkExpiry(): Promise<void>;
  syncNow(): Promise<void>;
  resetDummy(): Promise<void>;
}

const IDLE_SYNC: SyncStatus = { state: 'disabled', pending: 0, lastSyncedAt: null };

export function createAppStore(deps: AppDeps): StoreApi<AppState> {
  const { now, timezone, storage, access, cloud } = deps;
  const limiter = new AttemptLimiter();
  const failureDelay = deps.failureDelayMs ?? 700;
  const realAvailable = access !== null || cloud !== null;

  let engine: SyncEngine | null = null;
  /** Kept in memory only, so the cloud sign-in can be renewed without asking again today. */
  let heldSecret: string | null = null;
  let switching: Promise<void> = Promise.resolve();
  /** One renewal at a time, however many syncs notice the lapse together. */
  let renewing: Promise<void> | null = null;

  const store = createStore<AppState>()((set, get) => {
    const dummyDb = () => getDb('dummy', deps.dbNames?.dummy);
    const realDb = () => getDb('real', deps.dbNames?.real);
    const setSync = (sync: SyncStatus) => set({ sync });

    async function enterDummy(reason: LockReason | null): Promise<void> {
      engine = null;
      heldSecret = null;
      const db = dummyDb();
      await seedDummy(db, localDateOf(now(), timezone));
      set({
        mode: 'dummy',
        db,
        repo: new Repo(db, { sync: false, timezone, now, demo: true }),
        expiresAt: null,
        sync: IDLE_SYNC,
        lastLockReason: reason,
      });
    }

    async function enterReal(expiresAt: number): Promise<void> {
      const db = realDb();
      await seedReal(db, cloud !== null);
      const repo = new Repo(db, {
        sync: cloud !== null,
        timezone,
        now,
        onChange: () => void get().syncNow(),
      });
      await repo.purgeExpired();
      engine = cloud ? new SyncEngine(db, cloud.adapter, { now, onStatus: setSync }) : null;
      set({ mode: 'real', db, repo, expiresAt, sync: engine ? { state: 'idle', pending: 0, lastSyncedAt: null } : IDLE_SYNC, lastLockReason: null });
      if (engine) {
        await engine.refreshPending();
        void get().syncNow();
      }
    }

    return {
      ready: false,
      mode: 'dummy',
      db: null,
      repo: null,
      expiresAt: null,
      sync: IDLE_SYNC,
      realAvailable,
      cloudConfigured: cloud !== null,
      lastLockReason: null,

      async init() {
        const session = loadSession(storage);
        if (isSessionActive(session, now()) && realAvailable) {
          await enterReal(session.expiresAt);
        } else {
          // A leftover session from a past day is cleared, and the app opens in Dummy mode.
          const expired = session !== null;
          clearSession(storage);
          await enterDummy(expired ? 'expired' : null);
          if (expired) void cloud?.endSession();
        }
        set({ ready: true });
      },

      async unlock(secretInput) {
        if (!realAvailable) return 'unavailable';
        if (limiter.isLocked(now())) return 'locked';

        const secret = normalizeSecret(secretInput);
        let verified = false;

        if (secret.length >= MIN_SECRET_LENGTH) {
          if (cloud) {
            const result = await cloud.signIn(secret);
            if (result === 'ok') verified = true;
            // Offline: fall back to the on-device check so Real mode still opens without internet.
            else if (result === 'offline' && access) verified = await verifySecret(secret, access);
          } else if (access) {
            verified = await verifySecret(secret, access);
          }
        }

        if (!verified) {
          limiter.recordFailure(now());
          if (failureDelay > 0) await new Promise((r) => setTimeout(r, failureDelay));
          return 'failed';
        }

        limiter.recordSuccess();
        heldSecret = secret;
        const session = createRealSession(now(), timezone);
        saveSession(storage, session);
        await cloud?.startDeviceSession(session.expiresAt).catch(() => undefined);
        await enterReal(session.expiresAt);
        return 'ok';
      },

      lock(reason = 'manual') {
        // Serialised so rapid taps or overlapping timers can't interleave two switches.
        switching = switching.then(async () => {
          if (get().mode === 'dummy' && reason !== 'expired') return;
          clearSession(storage);
          const end = cloud?.endSession();
          await enterDummy(reason);
          await end;
        });
        return switching;
      },

      async checkExpiry() {
        const { mode, expiresAt } = get();
        if (mode !== 'real') return;
        if (expiresAt === null || now() >= expiresAt) await get().lock('expired');
      },

      async syncNow() {
        const current = engine;
        if (!current || get().mode !== 'real') return;
        await current.syncNow();
        // If the cloud session lapsed but today's secret is still in memory, renew it quietly and retry once.
        if (current.getStatus().state === 'auth' && heldSecret && cloud && get().mode === 'real') {
          renewing ??= (async () => {
            const secret = heldSecret;
            if (secret && (await cloud.signIn(secret)) === 'ok') {
              const expiresAt = get().expiresAt;
              if (expiresAt) await cloud.startDeviceSession(expiresAt).catch(() => undefined);
              await current.syncNow();
            }
          })().finally(() => {
            renewing = null;
          });
          await renewing;
        }
      },

      async resetDummy() {
        if (get().mode !== 'dummy') return;
        await seedDummy(dummyDb(), localDateOf(now(), timezone), true);
      },
    };
  });

  return store;
}

/** For tests: forget cached database handles. */
export function disposeDbs(names: { dummy?: string; real?: string }): void {
  if (names.dummy) closeDb('dummy', names.dummy);
  if (names.real) closeDb('real', names.real);
}
