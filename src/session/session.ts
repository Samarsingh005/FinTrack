import { nextLocalMidnight } from '../domain/dates';

/** The slice of localStorage the app uses, so tests (and blocked storage) can swap it out. */
export interface KeyValueStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export class MemoryStore implements KeyValueStore {
  private map = new Map<string, string>();
  getItem(key: string): string | null {
    return this.map.get(key) ?? null;
  }
  setItem(key: string, value: string): void {
    this.map.set(key, value);
  }
  removeItem(key: string): void {
    this.map.delete(key);
  }
}

/** localStorage can throw (private windows, blocked site data); fall back to memory rather than crash. */
export function safeBrowserStore(): KeyValueStore {
  const fallback = new MemoryStore();
  return {
    getItem(key) {
      try {
        return window.localStorage.getItem(key);
      } catch {
        return fallback.getItem(key);
      }
    },
    setItem(key, value) {
      try {
        window.localStorage.setItem(key, value);
      } catch {
        fallback.setItem(key, value);
      }
    },
    removeItem(key) {
      try {
        window.localStorage.removeItem(key);
      } catch {
        fallback.removeItem(key);
      }
    },
  };
}

export interface RealSession {
  startedAt: number;
  /** The next local midnight after sign-in, as epoch milliseconds. */
  expiresAt: number;
}

const SESSION_KEY = 'ft.session';
const DEVICE_KEY = 'ft.device';

/** Real mode ends at the next local midnight: sign in at 11:30 PM and it lasts 30 minutes. */
export function createRealSession(now: number, timezone: string): RealSession {
  return { startedAt: now, expiresAt: nextLocalMidnight(now, timezone) };
}

export const isSessionActive = (session: RealSession | null, now: number): session is RealSession => session !== null && now < session.expiresAt;

export function loadSession(store: KeyValueStore): RealSession | null {
  try {
    const raw = store.getItem(SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<RealSession>;
    if (typeof parsed.startedAt === 'number' && typeof parsed.expiresAt === 'number') {
      return { startedAt: parsed.startedAt, expiresAt: parsed.expiresAt };
    }
  } catch {
    // fall through: treat unreadable data as no session
  }
  return null;
}

export const saveSession = (store: KeyValueStore, session: RealSession): void => store.setItem(SESSION_KEY, JSON.stringify(session));
export const clearSession = (store: KeyValueStore): void => store.removeItem(SESSION_KEY);

/** A random id for this browser, sent to the cloud so each device's session can expire on its own. */
export function deviceId(store: KeyValueStore): string {
  let id = store.getItem(DEVICE_KEY);
  if (!id) {
    id = crypto.randomUUID();
    store.setItem(DEVICE_KEY, id);
  }
  return id;
}
