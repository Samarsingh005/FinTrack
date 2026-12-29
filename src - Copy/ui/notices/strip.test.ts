import { describe, expect, it } from 'vitest';
import { buildNoSpend } from './strip';
import type { Transaction } from '../../domain/types';

const spend = (date: string): Transaction => ({ id: `s${date}`, type: 'expense', amount: 10000, date, time: '10:00', status: 'posted', createdAt: 1, updatedAt: 1 });

describe('no-spend strip', () => {
  const today = '2026-12-10';
  it('marks streaks of three or more in gold, other quiet days as quiet, and spending days as spent', () => {
    const m = buildNoSpend({ txs: [spend('2026-12-02'), spend('2026-12-06')], flags: [], today, trackingStart: '2026-09-01', days: 10 });
    const by = Object.fromEntries(m.cells.map((c) => [c.date, c.state]));
    expect(m.cells).toHaveLength(10);
    expect(by['2026-12-10']).toBe('today');
    expect(by['2026-12-02']).toBe('spent');
    expect(by['2026-12-03']).toBe('streak'); // 3rd–5th: three quiet days in a row
    expect(by['2026-12-05']).toBe('streak');
    expect(by['2026-12-06']).toBe('spent');
    expect(by['2026-12-07']).toBe('streak'); // 7th–9th
    expect(m.current).toBe(3);
    expect(m.longest).toBe(92); // 1 Sep to 1 Dec, all quiet before the first spend
  });
  it('treats days before tracking as unknown and not tappable; today is not tappable either', () => {
    const m = buildNoSpend({ txs: [], flags: [], today, trackingStart: '2026-12-08', days: 5 });
    const by = Object.fromEntries(m.cells.map((c) => [c.date, c]));
    expect(by['2026-12-06'].state).toBe('before');
    expect(by['2026-12-06'].tappable).toBe(false);
    expect(by['2026-12-08'].tappable).toBe(true);
    expect(by['2026-12-10'].tappable).toBe(false);
    expect(m.monthCount).toBe(2);
  });
  it('reports spending today and respects a hand-set day', () => {
    const m = buildNoSpend({ txs: [spend(today)], flags: [{ id: 'd', date: '2026-12-09', kind: 'spend', createdAt: 1, updatedAt: 1 }], today, trackingStart: '2026-09-01', days: 3 });
    expect(m.todaySpent).toBe(true);
    expect(m.cells.find((c) => c.date === '2026-12-09')?.state).toBe('spent');
  });
  it('a short quiet run stays plain quiet', () => {
    const m = buildNoSpend({ txs: [spend('2026-12-07'), spend('2026-12-09')], flags: [], today, trackingStart: '2026-09-01', days: 4 });
    expect(m.cells.find((c) => c.date === '2026-12-08')?.state).toBe('quiet');
  });
});
