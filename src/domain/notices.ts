import { budgetBreaches, budgetProgress } from './budgets';
import { monthEnd, monthKeyOf, monthStart } from './dates';
import { summarizePeriod, type Posted } from './ledger';
import { dueReflections } from './reflections';
import type { Budget, Category, NoticeState, Settings, Transaction } from './types';

export type NoticeKind = 'budget' | 'reflection';

export interface Notice {
  /** Stable, so a dismissal sticks: `budget:2026-12:cat_food` or `reflect:<txId>`. */
  key: string;
  kind: NoticeKind;
  title: string;
  detail: string;
  /** Where tapping it goes. */
  to: string;
  txId?: string;
}

/** Quiet by default: only a budget reaching 100% and a month-old large purchase. No salary, planner or recurring alerts. */
export function deriveNotices(input: {
  ledger: Posted[];
  txs: Transaction[];
  budgets: Budget[];
  categories: Category[];
  settings: Settings | undefined;
  states: NoticeState[];
  today: string;
  now: number;
  money: (paise: number) => string;
}): Notice[] {
  const { ledger, txs, budgets, categories, settings, states, today, now, money } = input;
  const out: Notice[] = [];
  const hidden = new Set<string>();
  for (const s of states) {
    if (s.deletedAt) continue;
    if (s.state === 'dismissed' || (s.state === 'snoozed' && (s.until ?? 0) > now)) hidden.add(s.key);
  }
  const names = new Map(categories.map((c) => [c.id, c.name]));

  if (settings?.notifyBudget !== false) {
    const month = monthKeyOf(today);
    const budget = budgets.find((b) => b.month === month && !b.deletedAt);
    if (budget) {
      const summary = summarizePeriod(ledger, monthStart(month), monthEnd(month));
      const progress = budgetProgress(budget, summary.byCategory);
      for (const b of budgetBreaches(progress)) {
        const key = `budget:${month}:${b.categoryId ?? 'total'}`;
        if (hidden.has(key)) continue;
        const label = b.categoryId ? (names.get(b.categoryId) ?? 'A category') : 'Your overall budget';
        out.push({ key, kind: 'budget', title: `${label} has reached its limit`, detail: `${money(b.spent)} spent of ${money(b.limit)} this month.`, to: '/budgets' });
      }
    }
  }

  if (settings?.notifyReflection !== false) {
    for (const t of dueReflections(txs, settings, today)) {
      const key = `reflect:${t.id}`;
      if (hidden.has(key)) continue;
      out.push({ key, kind: 'reflection', title: `Was “${t.title || 'this purchase'}” worth it?`, detail: `${money(t.amount as number)} on ${t.date}. A month on, how does it feel?`, to: '/activity', txId: t.id });
    }
  }
  return out;
}
