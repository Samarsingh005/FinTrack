import { dueDates, buildOccurrence } from '../domain/recurring';
import { allotIpo, releaseIpo } from '../domain/investments';
import { plannedExpenseId, purchaseDraft } from '../domain/planner';
import { refundDraft, refundProblem } from '../domain/refunds';
import { localDateOf, localTimeOf } from '../domain/dates';
import type { Paise } from '../domain/money';
import type { Budget, DayFlag, Investment, NoticeState, PlannerItem, PoolId, RecurringTemplate, Reflection, Transaction } from '../domain/types';
import { ValidationError } from '../domain/validate';
import { poolBalances, buildLedger } from '../domain/ledger';
import { resolveInvestmentTxs } from '../domain/investments';
import type { Repo } from './repo';

/**
 * Multi-step operations that must stay consistent: each one either finishes or can be safely
 * run again. They take the Repo so Dummy and Real behave identically.
 */

/** Create the pending items for every recurring template that has come due. Safe to run on every open. */
export async function generateRecurring(repo: Repo, today: string): Promise<number> {
  const templates = (await repo.db.recurring.toArray()).filter((t) => !t.deletedAt && t.status === 'active') as RecurringTemplate[];
  let created = 0;
  for (const template of templates) {
    const { dates, nextDue, completed } = dueDates(template, today);
    if (dates.length === 0 && !completed) continue;
    for (const due of dates) {
      const result = await repo.addTransactionOnce(buildOccurrence(template, due));
      if (result.created) created += 1;
    }
    await repo.saveRecord<RecurringTemplate>('recurring', template.id, { nextDue, status: completed ? 'completed' : 'active' });
  }
  return created;
}

/** Confirm a pending occurrence, optionally correcting what it actually was (amount, date, units). */
export async function confirmOccurrence(repo: Repo, txId: string, patch: Partial<Transaction> = {}): Promise<Transaction> {
  return repo.updateTransaction(txId, { ...patch, status: 'posted' });
}

export async function skipOccurrence(repo: Repo, txId: string): Promise<Transaction> {
  return repo.updateTransaction(txId, { status: 'cancelled' });
}

/** The IPO was allotted: the reserved money becomes a holding and the unused part is released. */
export async function settleIpoAllotted(repo: Repo, applicationId: string, units: number, allotPrice: number): Promise<void> {
  const app = await repo.db.transactions.get(applicationId);
  const inv = app?.investmentId ? ((await repo.db.investments.get(app.investmentId)) as Investment | undefined) : undefined;
  if (!app || !inv || app.status !== 'reserved') throw new Error('That application is no longer waiting for an allotment.');
  if (units <= 0 || allotPrice <= 0) throw new ValidationError([{ field: 'units', message: 'Enter the units and the price they were allotted at.' }]);
  const plan = allotIpo(app, inv, units, allotPrice);
  const applied = app.detail?.appliedAmount ?? app.amount ?? 0;
  if ((plan.tx.amount as number) > applied) throw new ValidationError([{ field: 'units', message: 'The allotment costs more than the money that was reserved.' }]);
  await repo.updateTransaction(app.id, plan.tx as never);
  await repo.saveRecord<Investment>('investments', inv.id, plan.investment);
}

export async function settleIpoNotAllotted(repo: Repo, applicationId: string): Promise<void> {
  const app = await repo.db.transactions.get(applicationId);
  const inv = app?.investmentId ? ((await repo.db.investments.get(app.investmentId)) as Investment | undefined) : undefined;
  if (!app || !inv || app.status !== 'reserved') throw new Error('That application is no longer waiting for an allotment.');
  const plan = releaseIpo(app, inv);
  await repo.updateTransaction(app.id, plan.tx as never);
  await repo.saveRecord<Investment>('investments', inv.id, plan.investment);
}

/** Mark a planned purchase as bought: exactly one expense, under a fixed id, so a retry cannot double it. */
export async function convertPurchase(repo: Repo, itemId: string, actual: Paise | null, date: string, time: string): Promise<Transaction> {
  const item = (await repo.db.planner.get(itemId)) as PlannerItem | undefined;
  if (!item || item.deletedAt) throw new Error('That plan no longer exists.');
  const { tx } = await repo.addTransactionOnce(purchaseDraft(item, actual, date, time));
  await repo.saveRecord<PlannerItem>('planner', itemId, { status: 'purchased', actual: tx.amount ?? undefined, expenseId: tx.id });
  return tx;
}

export { plannedExpenseId };

/** A refund against one expense. Partial refunds are fine; refunding more than was spent is not. */
export async function recordRefund(repo: Repo, expenseId: string, amount: Paise, date: string, time: string, extra: Partial<Transaction> = {}): Promise<Transaction> {
  const expense = await repo.db.transactions.get(expenseId);
  if (!expense || expense.deletedAt) throw new Error('That expense no longer exists.');
  const all = await repo.db.transactions.toArray();
  const problem = refundProblem(expense, all, amount);
  if (problem) throw new ValidationError([{ field: 'amount', message: problem }]);
  return repo.addTransaction({ ...refundDraft(expense, amount, date, time), ...extra, status: 'posted' });
}

/**
 * Bring a pool's tracked balance in line with what the person actually has. The difference is
 * recorded as a dated adjustment with a reason, so it never silently changes history.
 */
export async function reconcilePool(repo: Repo, pool: PoolId, actual: Paise, reason: string, date: string, time: string): Promise<Transaction | null> {
  const txs = resolveInvestmentTxs((await repo.db.transactions.toArray()).filter((t) => !t.deletedAt));
  const tracked = poolBalances(buildLedger(txs))[pool];
  const difference = actual - tracked;
  if (difference === 0) return null;
  return repo.addTransaction({ type: 'adjustment', title: 'Balance adjustment', amount: difference, pool, date, time, description: reason, status: 'posted' });
}

/** The person's own word about a day. `null` removes it and goes back to automatic detection. */
export async function setDayFlag(repo: Repo, date: string, kind: DayFlag['kind'] | null): Promise<void> {
  const id = `day_${date}`;
  if (kind === null) {
    if (await repo.db.dayflags.get(id)) await repo.removeRecord('dayflags', id);
    return;
  }
  await repo.saveRecord<DayFlag>('dayflags', id, { date, kind });
}

export async function setNotice(repo: Repo, key: string, state: NoticeState['state'], until?: number): Promise<void> {
  await repo.saveRecord<NoticeState>('notices', `notice_${key}`, { key, state, until });
}

export async function saveBudget(repo: Repo, month: string, total: Paise | null, allocations: Record<string, Paise>): Promise<Budget> {
  const clean = Object.fromEntries(Object.entries(allocations).filter(([, v]) => v > 0));
  return repo.saveRecord<Budget>('budgets', `budget_${month}`, { month, total, allocations: clean });
}

export const setReflection = (repo: Repo, txId: string, reflection: Reflection | undefined): Promise<Transaction> => repo.updateTransaction(txId, { reflection });

/** Today's date and time on this device, for forms that default to "now". */
export const nowParts = (now: number, tz: string): { date: string; time: string } => ({ date: localDateOf(now, tz), time: localTimeOf(now, tz) });
