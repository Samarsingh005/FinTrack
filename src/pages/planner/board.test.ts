import { describe, expect, it } from 'vitest';
import { boardColumns, columnOf, goalLine, itemsByDate, statusMoves } from './board';
import type { PlannerItem } from '../../domain/types';

const item = (id: string, over: Partial<PlannerItem> = {}): PlannerItem => ({ id, kind: 'task', title: id, status: 'open', createdAt: 1, updatedAt: 1, ...over });

describe('planner board', () => {
  it('puts done and purchased together and keeps each column in date order', () => {
    const cols = boardColumns([item('late', { dueDate: '2026-12-20' }), item('soon', { dueDate: '2026-12-05' }), item('doing', { status: 'in_progress' }), item('bought', { kind: 'purchase', status: 'purchased' }), item('fin', { status: 'done' })]);
    expect(cols.open.map((i) => i.id)).toEqual(['soon', 'late']);
    expect(cols.in_progress.map((i) => i.id)).toEqual(['doing']);
    expect(cols.done.map((i) => i.id).sort()).toEqual(['bought', 'fin']);
    expect(columnOf(item('x', { status: 'purchased' }))).toBe('done');
  });
  it('places items on the day they are due, goals on their target date, and skips undated ones', () => {
    const map = itemsByDate([item('a', { dueDate: '2026-12-05' }), item('b', { kind: 'goal', targetDate: '2026-12-05' }), item('c', { dueDate: '2026-12-09' }), item('none')]);
    expect(map.get('2026-12-05')?.map((i) => i.id).sort()).toEqual(['a', 'b']);
    expect(map.get('2026-12-09')).toHaveLength(1);
    expect(map.size).toBe(2);
  });
  it('offers sensible moves, with buying for purchases and none once bought', () => {
    expect(statusMoves(item('t')).map((m) => m.to)).toEqual(['in_progress', 'done']);
    expect(statusMoves(item('p', { kind: 'purchase' })).find((m) => m.buy)?.to).toBe('purchased');
    expect(statusMoves(item('d', { status: 'done' })).map((m) => m.to)).toEqual(['open']);
    expect(statusMoves(item('p', { kind: 'purchase', status: 'purchased' }))).toEqual([]);
  });
  it('describes goal progress in words', () => {
    const money = (v: number) => `₹${v / 100}`;
    expect(goalLine({ saved: 0, target: 0, remaining: 0, percent: 0, reached: false, perMonthNeeded: null }, undefined, money)).toBe('₹0 saved so far.');
    expect(goalLine({ saved: 1000, target: 1000, remaining: 0, percent: 100, reached: true, perMonthNeeded: null }, undefined, money)).toBe('Reached: ₹10 saved.');
    expect(goalLine({ saved: 500, target: 1000, remaining: 500, percent: 50, reached: false, perMonthNeeded: 100 }, '2027-06-01', money)).toBe('₹5 to go. About ₹1 a month gets you there by 1 Jun 2027.');
    expect(goalLine({ saved: 500, target: 1000, remaining: 500, percent: 50, reached: false, perMonthNeeded: null }, undefined, money)).toBe('₹5 to go.');
  });
});
