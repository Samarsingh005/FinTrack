import { describe, expect, it } from 'vitest';
import { rupees, tx } from '../test/builders';
import { allLines, filterLines, groupLines, knownValues, linesOf } from './lines';
import type { Category } from './types';

const cats = new Map<string, Category>(
  [['cat_food', 'Food & Drinks'], ['cat_packed_food', 'Packed Food'], ['cat_grocery', 'Grocery']].map(([id, name]) => [id!, { id: id!, name: name!, kind: 'expense', color: '#000000', icon: 'x', sort: 0, createdAt: 1, updatedAt: 1 } as Category]),
);

const burgerKing = tx({ type: 'expense', title: 'Burger King', categoryId: 'cat_food', subcategory: 'Burgers', particular: 'Whopper Meal' }, 10);
const mcd = tx({ type: 'expense', title: "McDonald's", categoryId: 'cat_food', subcategory: 'Burgers', particular: 'McAloo Tikki', date: '2026-12-03' }, 8);
const zepto = tx({
  type: 'expense',
  title: 'Zepto',
  splits: [
    { categoryId: 'cat_packed_food', subcategory: 'Chocolates', title: 'Dairy Milk', amount: rupees(4) },
    { categoryId: 'cat_packed_food', subcategory: 'Chips', title: 'Lays', amount: rupees(2) },
    { categoryId: 'cat_grocery', subcategory: 'Dairy', title: 'Milk', amount: rupees(3) },
  ],
}, 9);

describe('purchase lines', () => {
  it('a single purchase is one line and a split purchase is one line per item, adding up to the total', () => {
    expect(linesOf(burgerKing, cats)).toHaveLength(1);
    const z = linesOf(zepto, cats);
    expect(z).toHaveLength(3);
    expect(z.reduce((s, l) => s + l.amount, 0)).toBe(zepto.amount);
    expect(z.every((l) => l.merchant === 'Zepto')).toBe(true);
  });
  it('ignores entries that do not count as spending', () => {
    expect(linesOf({ ...burgerKing, deletedAt: 1 }, cats)).toEqual([]);
    expect(linesOf({ ...burgerKing, status: 'pending' }, cats)).toEqual([]);
    expect(linesOf(tx({ type: 'income' }, 5), cats)).toEqual([]);
  });
  it('falls back to the single category when the split lines do not add up', () => {
    const broken = { ...zepto, categoryId: 'cat_grocery', splits: [{ categoryId: 'cat_food', amount: rupees(1) }] };
    expect(linesOf(broken, cats)).toHaveLength(1);
    expect(linesOf(broken, cats)[0]!.category).toBe('Grocery');
  });
});

describe('comparing', () => {
  const lines = allLines([burgerKing, mcd, zepto], cats);
  it('burgers across shops', () => {
    const burgers = filterLines(lines, { subcategory: 'burgers' });
    const g = groupLines(burgers, 'merchant');
    expect(g.map((x) => [x.label, x.total])).toEqual([['Burger King', rupees(10)], ["McDonald's", rupees(8)]]);
    expect(g.reduce((s, x) => s + x.bps, 0)).toBe(10_000);
  });
  it('groups by item and by category, and collects blanks under Not specified', () => {
    expect(groupLines(lines, 'category').find((x) => x.label === 'Packed Food')?.total).toBe(rupees(6));
    expect(groupLines(allLines([tx({ type: 'expense', title: 'Kiosk', categoryId: 'cat_food' }, 5)], cats), 'item')[0]!.label).toBe('Not specified');
  });
  it('filters by date, shop and free text', () => {
    expect(filterLines(lines, { from: '2026-12-02' }).map((l) => l.merchant)).toEqual(["McDonald's"]);
    expect(filterLines(lines, { merchant: 'zepto' })).toHaveLength(3);
    expect(filterLines(lines, { q: 'choco' }).map((l) => l.item)).toEqual(['Dairy Milk']);
  });
  it('suggests names already used', () => {
    expect(knownValues(lines, 'merchant')).toEqual(['Burger King', "McDonald's", 'Zepto']);
    expect(knownValues(lines, 'subcategory', 'cat_packed_food')).toEqual(['Chips', 'Chocolates']);
  });
});
