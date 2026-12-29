import { describe, expect, it } from 'vitest';
import { describeChanges } from './changes';

describe('describing edits', () => {
  it('lists only what changed, in plain words', () => {
    const c = describeChanges({ amount: 10000, title: 'Lunch', paymentMethod: 'upi', updatedAt: 1 }, { amount: 25000, title: 'Lunch', paymentMethod: 'credit_card', updatedAt: 2 });
    expect(c).toEqual([
      { field: 'amount', label: 'Amount', from: '₹100', to: '₹250' },
      { field: 'paymentMethod', label: 'Paid with', from: 'UPI', to: 'Credit card' },
    ]);
  });
  it('shows additions and removals as empty, and resolves category names', () => {
    const c = describeChanges({ categoryId: 'a' }, { categoryId: 'b', notes: 'hello' }, (id) => ({ a: 'Food', b: 'Fun' })[id] ?? id);
    expect(c.find((x) => x.field === 'categoryId')).toMatchObject({ from: 'Food', to: 'Fun' });
    expect(c.find((x) => x.field === 'notes')).toMatchObject({ from: 'empty', to: 'hello' });
  });
  it('ignores bookkeeping fields and handles nothing', () => {
    expect(describeChanges({ updatedAt: 1 }, { updatedAt: 2, deletedAt: 5 })).toEqual([]);
    expect(describeChanges(undefined, null)).toEqual([]);
  });
});
