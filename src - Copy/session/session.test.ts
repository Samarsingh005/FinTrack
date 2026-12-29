import { describe, expect, it } from 'vitest';
import { zonedTimeToEpoch } from '../domain/dates';
import { AttemptLimiter, createAccessConfig, deriveAccessHash, MIN_SECRET_LENGTH, verifySecret } from './access';
import { clearSession, createRealSession, deviceId, isSessionActive, loadSession, MemoryStore, saveSession } from './session';
import { isEditableTarget, TapSequence } from './tapDetector';
import { attachExpiryWatch } from './watchers';
import { vi } from 'vitest';

const IST = 'Asia/Kolkata';

describe('access secret', () => {
  const iterations = 1000; // fast for tests; the app uses 310,000
  it('accepts the right secret and rejects everything else the same way', async () => {
    const config = await createAccessConfig('a long private phrase', iterations);
    expect(await verifySecret('a long private phrase', config)).toBe(true);
    expect(await verifySecret('  a long private phrase  ', config)).toBe(true);
    expect(await verifySecret('a long private phrasE', config)).toBe(false);
    expect(await verifySecret('', config)).toBe(false);
    expect(await verifySecret('short', config)).toBe(false);
  });

  it('refuses secrets shorter than the minimum even if the hash would match', async () => {
    const salt = btoa('0123456789abcdef');
    const hash = await deriveAccessHash('seven77', salt, iterations);
    expect('seven77'.length).toBeLessThan(MIN_SECRET_LENGTH);
    expect(await verifySecret('seven77', { salt, hash, iterations })).toBe(false);
  });

  it('never stores the secret, and a new salt gives a different hash', async () => {
    const a = await createAccessConfig('same phrase here', iterations);
    const b = await createAccessConfig('same phrase here', iterations);
    expect(JSON.stringify(a)).not.toContain('same phrase here');
    expect(a.hash).not.toBe(b.hash);
  });
});

describe('guess limiter', () => {
  it('locks for a short time after repeated misses, then lets the person try again', () => {
    const limiter = new AttemptLimiter(3, 30_000);
    for (let i = 0; i < 3; i += 1) limiter.recordFailure(1000);
    expect(limiter.isLocked(1001)).toBe(true);
    expect(limiter.isLocked(1000 + 30_001)).toBe(false);
  });
  it('a success clears earlier misses', () => {
    const limiter = new AttemptLimiter(3, 30_000);
    limiter.recordFailure(0);
    limiter.recordFailure(0);
    limiter.recordSuccess();
    limiter.recordFailure(0);
    expect(limiter.isLocked(1)).toBe(false);
  });
});

describe('real session lifetime (spec 2.3)', () => {
  it('lasts until the next local midnight: 11:30 PM gives 30 minutes', () => {
    const login = zonedTimeToEpoch('2026-12-01', '23:30', IST);
    const session = createRealSession(login, IST);
    expect(session.expiresAt - login).toBe(30 * 60 * 1000);
    expect(isSessionActive(session, login + 29 * 60 * 1000)).toBe(true);
    expect(isSessionActive(session, login + 30 * 60 * 1000)).toBe(false);
  });

  it('a morning sign-in lasts the rest of that day only', () => {
    const login = zonedTimeToEpoch('2026-12-01', '09:00', IST);
    const session = createRealSession(login, IST);
    expect(isSessionActive(session, zonedTimeToEpoch('2026-12-01', '23:59', IST))).toBe(true);
    expect(isSessionActive(session, zonedTimeToEpoch('2026-12-02', '00:00', IST))).toBe(false);
  });

  it('survives storage round-trips and ignores corrupt data', () => {
    const store = new MemoryStore();
    expect(loadSession(store)).toBeNull();
    const session = createRealSession(1_000_000, IST);
    saveSession(store, session);
    expect(loadSession(store)).toEqual(session);
    store.setItem('ft.session', '{not json');
    expect(loadSession(store)).toBeNull();
    saveSession(store, session);
    clearSession(store);
    expect(loadSession(store)).toBeNull();
  });

  it('keeps one stable id per device', () => {
    const store = new MemoryStore();
    expect(deviceId(store)).toBe(deviceId(store));
  });
});

describe('five-tap gesture (spec 2.2)', () => {
  const tap = (at: number, x = 200, y = 300) => ({ at, x, y });

  it('fires on the fifth quick tap', () => {
    const s = new TapSequence();
    expect([0, 200, 400, 600].map((t) => s.register(tap(t)))).toEqual([false, false, false, false]);
    expect(s.register(tap(800))).toBe(true);
  });

  it('is configurable', () => {
    const s = new TapSequence({ count: 3 });
    s.register(tap(0));
    s.register(tap(100));
    expect(s.register(tap(200))).toBe(true);
  });

  it('does not fire when taps are too slow', () => {
    const s = new TapSequence();
    const results = [0, 800, 1600, 2400, 3200].map((t) => s.register(tap(t)));
    expect(results.some(Boolean)).toBe(false);
  });

  it('does not fire when the taps drift around the screen, as in normal navigation', () => {
    const s = new TapSequence();
    const results = [0, 150, 300, 450, 600].map((t, i) => s.register(tap(t, 40 + i * 120, 100 + i * 150)));
    expect(results.some(Boolean)).toBe(false);
  });

  it('starts over after firing, so the next five are needed', () => {
    const s = new TapSequence();
    for (const t of [0, 100, 200, 300]) s.register(tap(t));
    expect(s.register(tap(400))).toBe(true);
    expect(s.register(tap(500))).toBe(false);
  });

  it('recovers: a slow start followed by five quick taps still fires', () => {
    const s = new TapSequence();
    s.register(tap(0));
    s.register(tap(5000)); // too slow, restarts here
    for (const t of [5100, 5200, 5300]) s.register(tap(t));
    expect(s.register(tap(5400))).toBe(true);
  });

  it('knows which targets are for typing', () => {
    const el = (closest: boolean) => ({ closest: () => (closest ? {} : null) }) as unknown as Element;
    expect(isEditableTarget(el(true))).toBe(true);
    expect(isEditableTarget(el(false))).toBe(false);
    expect(isEditableTarget(null)).toBe(false);
  });
});

describe('expiry watcher', () => {
  it('checks on open, on every wake-type event, and on a steady heartbeat', () => {
    vi.useFakeTimers();
    const target = new EventTarget();
    const check = vi.fn();
    const stop = attachExpiryWatch({ check, targets: [{ target, events: ['visibilitychange', 'focus'] }], intervalMs: 5000 });
    expect(check).toHaveBeenCalledTimes(1); // when the application opens

    target.dispatchEvent(new Event('focus')); // browser becomes active again
    target.dispatchEvent(new Event('visibilitychange')); // resumed from background
    expect(check).toHaveBeenCalledTimes(3);

    vi.advanceTimersByTime(15_000); // during normal use / after waking from sleep
    expect(check).toHaveBeenCalledTimes(6);

    stop();
    target.dispatchEvent(new Event('focus'));
    vi.advanceTimersByTime(10_000);
    expect(check).toHaveBeenCalledTimes(6);
    vi.useRealTimers();
  });
});
