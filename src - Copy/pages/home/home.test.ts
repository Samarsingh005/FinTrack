import { describe, expect, it } from 'vitest';
import { buildSlices, buildTrend, monthBars, OTHER_ID } from './chartData';
import { normalizeRange, resolvePeriod, visibleEnd } from './periods';

describe('dashboard periods', () => {
  it('resolves the presets', () => {
    expect(resolvePeriod('this_month', '2026-12-03')).toMatchObject({ from: '2026-12-01', to: '2026-12-31' });
    expect(resolvePeriod('last_month', '2026-12-03')).toMatchObject({ from: '2026-11-01', to: '2026-11-30' });
    expect(resolvePeriod('financial_year', '2026-12-03')).toMatchObject({ from: '2026-04-01', to: '2027-03-31' });
  });
  it('repairs a custom range', () => {
    expect(normalizeRange('2026-12-10', '2026-12-01', '2026-12-03')).toEqual({ from: '2026-12-01', to: '2026-12-10' });
    expect(normalizeRange('', 'nope', '2026-12-03')).toEqual({ from: '2026-12-01', to: '2026-12-03' });
    expect(resolvePeriod('custom', '2026-12-03', { from: '2026-11-05', to: '2026-11-20' })).toMatchObject({ from: '2026-11-05', to: '2026-11-20' });
  });
  it('stops drawing at today', () => {
    const p = resolvePeriod('this_month', '2026-12-03');
    expect(visibleEnd(p, '2026-12-03')).toBe('2026-12-03');
    expect(visibleEnd(resolvePeriod('last_month', '2026-12-03'), '2026-12-03')).toBe('2026-11-30');
  });
});

describe('chart data', () => {
  const name = (id: string) => id.toUpperCase();
  const color = () => '#fff';
  it('keeps the top slices and folds the rest into Other, summing to 100%', () => {
    const { slices, total } = buildSlices({ a: 500, b: 300, c: 100, d: 50, e: 30, f: 20 }, 3, name, color);
    expect(slices.map((s) => s.id)).toEqual(['a', 'b', 'c', OTHER_ID]);
    expect(slices[3]).toMatchObject({ name: 'Other', amount: 100 });
    expect(slices.reduce((s, x) => s + x.bps, 0)).toBe(10_000);
    expect(total).toBe(1000);
  });
  it('has no Other slice when everything fits, and handles no spending', () => {
    expect(buildSlices({ a: 1, b: 1 }, 5, name, color).slices).toHaveLength(2);
    expect(buildSlices({}, 5, name, color)).toEqual({ slices: [], total: 0 });
  });
  it('lines two periods up by day and stops the current one at its end', () => {
    const cur = [{ date: '2026-12-01', total: 10 }, { date: '2026-12-02', total: 30 }, { date: '2026-12-03', total: 30 }];
    const prev = [{ date: '2026-11-01', total: 5 }, { date: '2026-11-02', total: 6 }, { date: '2026-11-03', total: 7 }, { date: '2026-11-04', total: 9 }];
    const t = buildTrend(cur, prev, '2026-12-02');
    expect(t).toHaveLength(4);
    expect(t[1]).toMatchObject({ day: 2, current: 30, previous: 6 });
    expect(t[2].current).toBeNull();
    expect(t[3]).toMatchObject({ date: '2026-12-04', current: null, previous: 9 });
  });
  it('shows at most twelve months with short labels', () => {
    const series = Array.from({ length: 14 }, (_, i) => ({ month: `2026-${String((i % 12) + 1).padStart(2, '0')}`, income: 0, spent: 0, invested: 0 }));
    const bars = monthBars(series);
    expect(bars).toHaveLength(12);
    expect(bars[0].label).toBe('Mar');
  });
});
