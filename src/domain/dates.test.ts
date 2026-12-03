import { describe, expect, it } from 'vitest';
import {
  addDays,
  addMonths,
  daysInMonth,
  isLeapYear,
  isValidDate,
  localDateOf,
  localTimeOf,
  monthEnd,
  monthsBetween,
  nextLocalMidnight,
  quarterOf,
  zonedTimeToEpoch,
} from './dates';

const IST = 'Asia/Kolkata';

describe('leap years and month lengths', () => {
  it('handles leap years', () => {
    expect(isLeapYear(2024)).toBe(true);
    expect(isLeapYear(2028)).toBe(true);
    expect(isLeapYear(2100)).toBe(false);
    expect(isLeapYear(2000)).toBe(true);
    expect(isLeapYear(2026)).toBe(false);
  });

  it('knows month lengths', () => {
    expect(daysInMonth(2028, 2)).toBe(29);
    expect(daysInMonth(2026, 2)).toBe(28);
    expect(daysInMonth(2026, 4)).toBe(30);
    expect(daysInMonth(2026, 12)).toBe(31);
    expect(monthEnd('2028-02')).toBe('2028-02-29');
  });

  it('validates real calendar dates only', () => {
    expect(isValidDate('2028-02-29')).toBe(true);
    expect(isValidDate('2026-02-29')).toBe(false);
    expect(isValidDate('2026-13-01')).toBe(false);
    expect(isValidDate('2026-04-31')).toBe(false);
    expect(isValidDate('26-04-01')).toBe(false);
  });
});

describe('date arithmetic', () => {
  it('rolls across month and year boundaries', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29');
    expect(addDays('2028-03-01', -1)).toBe('2028-02-29');
    expect(addMonths('2026-12', 1)).toBe('2027-01');
    expect(addMonths('2026-01', -1)).toBe('2025-12');
    expect(addMonths('2026-12', -15)).toBe('2025-09');
  });

  it('lists months inclusively', () => {
    expect(monthsBetween('2026-09', '2026-12')).toEqual(['2026-09', '2026-10', '2026-11', '2026-12']);
    expect(monthsBetween('2026-12', '2026-09')).toEqual([]);
    expect(monthsBetween('2026-11', '2027-02')).toEqual(['2026-11', '2026-12', '2027-01', '2027-02']);
  });

  it('assigns calendar quarters', () => {
    expect(quarterOf('2026-01')).toBe(1);
    expect(quarterOf('2026-03')).toBe(1);
    expect(quarterOf('2026-04')).toBe(2);
    expect(quarterOf('2026-09')).toBe(3);
    expect(quarterOf('2026-12')).toBe(4);
  });
});

describe('local day boundaries', () => {
  it('uses the user’s time zone, not UTC, for the calendar day', () => {
    // 2026-12-01 20:00 UTC is already 1:30 AM on 2 December in India.
    const instant = Date.UTC(2026, 11, 1, 20, 0, 0);
    expect(localDateOf(instant, 'UTC')).toBe('2026-12-01');
    expect(localDateOf(instant, IST)).toBe('2026-12-02');
    expect(localTimeOf(instant, IST)).toBe('01:30');
  });

  it('finds the next local midnight (11:30 PM entry expires 30 minutes later)', () => {
    const elevenThirty = zonedTimeToEpoch('2026-12-01', '23:30', IST);
    const midnight = nextLocalMidnight(elevenThirty, IST);
    expect(midnight - elevenThirty).toBe(30 * 60 * 1000);
    expect(localDateOf(midnight, IST)).toBe('2026-12-02');
    expect(localTimeOf(midnight, IST)).toBe('00:00');
  });

  it('treats exactly midnight as the start of the next day', () => {
    const midnight = zonedTimeToEpoch('2026-12-02', '00:00', IST);
    expect(nextLocalMidnight(midnight, IST) - midnight).toBe(24 * 60 * 60 * 1000);
  });

  it('copes with daylight-saving days', () => {
    // New York springs forward on 2026-03-08: that local day is only 23 hours long.
    const start = zonedTimeToEpoch('2026-03-08', '00:00', 'America/New_York');
    expect(nextLocalMidnight(start, 'America/New_York') - start).toBe(23 * 60 * 60 * 1000);
  });

  it('works on leap day', () => {
    const t = zonedTimeToEpoch('2028-02-29', '23:59', IST);
    expect(localDateOf(nextLocalMidnight(t, IST), IST)).toBe('2028-03-01');
  });
});

describe('time zone override', () => {
  it('uses the zone chosen in Settings when it is valid, and ignores junk', async () => {
    const { deviceTimeZone, TIMEZONE_OVERRIDE_KEY, isValidTimeZone } = await import('./dates');
    const store = new Map<string, string>();
    (globalThis as { localStorage?: unknown }).localStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v) };
    store.set(TIMEZONE_OVERRIDE_KEY, 'Asia/Kolkata');
    expect(deviceTimeZone()).toBe('Asia/Kolkata');
    store.set(TIMEZONE_OVERRIDE_KEY, 'Not/AZone');
    expect(deviceTimeZone()).not.toBe('Not/AZone');
    expect(isValidTimeZone('America/New_York')).toBe(true);
    expect(isValidTimeZone('nonsense')).toBe(false);
    delete (globalThis as { localStorage?: unknown }).localStorage;
  });
});
