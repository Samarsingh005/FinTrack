import { Copy, Pencil } from 'lucide-react';
import { useMemo, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { saveBudget } from '../data/actions';
import { budgetBreaches, budgetProgress, copyBudgetFrom, previousMonth } from '../domain/budgets';
import { monthEnd, monthKeyOf, monthLabel, monthStart } from '../domain/dates';
import { summarizePeriod } from '../domain/ledger';
import { formatINR, type Paise } from '../domain/money';
import { useBooks, useToday } from '../hooks/useBooks';
import { useApp } from '../state';
import { EmptyState, MonthSwitch, MoneyField, PageHeader, Panel, Stat } from '../ui/kit';
import { Modal } from '../ui/Modal';
import { toast } from '../ui/Toast';
import { budgetColor } from './phase3/helpers';

export function BudgetsPage() {
  const books = useBooks();
  const today = useToday();
  const repo = useApp((s) => s.repo);
  const [month, setMonth] = useState(() => monthKeyOf(today));
  const [editing, setEditing] = useState(false);

  const from = monthStart(month);
  const to = monthEnd(month);
  const budget = books.budgets.find((b) => b.month === month);
  const previous = books.budgets.find((b) => b.month === previousMonth(month));
  const summary = useMemo(() => summarizePeriod(books.ledger, from, to), [books.ledger, from, to]);
  const progress = useMemo(() => budgetProgress(budget, summary.byCategory), [budget, summary]);
  const breaches = budgetBreaches(progress);
  const name = (id: string) => books.categoryById.get(id)?.name ?? 'Uncategorised';
  const link = (id: string) => `/activity?cat=${encodeURIComponent(id)}&from=${from}&to=${to}`;

  const unbudgeted = Object.entries(summary.byCategory)
    .filter(([id, v]) => v > 0 && !progress.rows.some((r) => r.categoryId === id))
    .sort((a, b) => b[1] - a[1]);

  if (books.loading) return <div className="h-64" aria-busy="true" />;

  const hasBudget = Boolean(budget && (budget.total || progress.rows.length > 0));
  const limit = progress.total ?? (progress.allocatedTotal > 0 ? progress.allocatedTotal : null);

  async function copyLast() {
    if (!repo || !previous) return;
    const c = copyBudgetFrom(previous);
    await saveBudget(repo, month, c.total, c.allocations);
    toast(`Copied from ${monthLabel(previousMonth(month))}`);
  }

  return (
    <div className="space-y-8">
      <PageHeader
        title="Budgets"
        subtitle="Set what you plan to spend in the month. Spending is counted net of refunds."
        actions={
          <>
            <MonthSwitch month={month} onChange={setMonth} />
            {!hasBudget && previous && (
              <button type="button" className="btn-quiet" onClick={() => void copyLast()}>
                <Copy size={15} aria-hidden /> Copy from {monthLabel(previousMonth(month), false)}
              </button>
            )}
            <button type="button" className="btn-primary" onClick={() => setEditing(true)}>
              <Pencil size={15} aria-hidden /> {hasBudget ? 'Edit figures' : 'Set a budget'}
            </button>
          </>
        }
      />

      {breaches.length > 0 && (
        <div role="status" className="rounded-2xl border border-ruby/40 bg-ruby/10 p-4 text-sm">
          <p className="font-semibold text-ruby">{breaches.length === 1 ? 'A budget has reached its limit' : `${breaches.length} budgets have reached their limit`}</p>
          <ul className="mt-1 space-y-0.5 text-ink">
            {breaches.map((b) => (
              <li key={b.categoryId ?? 'total'}>
                {b.categoryId ? name(b.categoryId) : 'Overall budget'}: {formatINR(b.spent)} spent of {formatINR(b.limit)}
              </li>
            ))}
          </ul>
        </div>
      )}

      {!hasBudget ? (
        <EmptyState action={<button type="button" className="btn-primary" onClick={() => setEditing(true)}>Set a budget for {monthLabel(month, false)}</button>}>
          No budget for {monthLabel(month)} yet. Give a category a monthly figure to see how much of it is used.
        </EmptyState>
      ) : (
        <>
          <Panel>
            <dl className="grid grid-cols-2 gap-x-6 gap-y-5 sm:grid-cols-4">
              <Stat label={progress.total !== null ? 'Overall budget' : 'Allocated to categories'} value={limit ?? 0} />
              <Stat label="Spent this month" value={progress.spentTotal} tone={progress.overTotal ? '#D94B4B' : undefined} />
              <Stat label={limit !== null && limit - progress.spentTotal < 0 ? 'Over by' : 'Left'} value={limit === null ? 0 : Math.abs(limit - progress.spentTotal)} tone={limit !== null && limit - progress.spentTotal < 0 ? '#D94B4B' : '#10A875'} />
              {progress.unallocated !== null ? <Stat label="Not given to a category" value={progress.unallocated} hint={progress.unallocated < 0 ? 'Categories add up to more than the overall figure' : undefined} tone={progress.unallocated < 0 ? '#F07820' : undefined} /> : <Stat label="Overall figure" value="Not set" />}
            </dl>
            {progress.percent !== null && <Bar percent={progress.percent} label="Overall" className="mt-5" />}
          </Panel>

          <section aria-labelledby="cats">
            <h2 id="cats" className="mb-3 font-display text-xl">By category</h2>
            {progress.rows.length === 0 ? (
              <EmptyState>No category has a figure yet. Use Edit figures to add some.</EmptyState>
            ) : (
              <ul className="space-y-3">
                {progress.rows.map((r) => (
                  <li key={r.categoryId} className="panel p-4">
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <Link to={link(r.categoryId)} className="font-semibold underline-offset-4 hover:text-brand hover:underline">{name(r.categoryId)}</Link>
                      <p className="text-sm text-mute">
                        <span className="money text-ink">{formatINR(r.spent)}</span> of <span className="money">{formatINR(r.allocated)}</span>
                        <span className="ml-3" style={{ color: r.over ? '#D94B4B' : '#10A875' }}>{r.over ? `${formatINR(-r.remaining)} over` : `${formatINR(r.remaining)} left`}</span>
                      </p>
                    </div>
                    <Bar percent={r.percent} label={name(r.categoryId)} className="mt-3" />
                  </li>
                ))}
              </ul>
            )}
          </section>

          {unbudgeted.length > 0 && (
            <Panel title="Spending with no budget">
              <p className="mb-3 text-sm text-mute">{formatINR(progress.unbudgetedSpent)} went to categories that have no figure.</p>
              <ul className="divide-y divide-hairline text-sm">
                {unbudgeted.map(([id, v]) => (
                  <li key={id} className="flex items-center justify-between py-2.5">
                    <Link to={link(id)} className="underline-offset-4 hover:text-brand hover:underline">{name(id)}</Link>
                    <span className="money">{formatINR(v)}</span>
                  </li>
                ))}
              </ul>
            </Panel>
          )}
        </>
      )}

      <Modal open={editing} title={`Budget for ${monthLabel(month)}`} onClose={() => setEditing(false)}>
        {editing && <BudgetForm month={month} initialTotal={budget?.total ?? null} initial={budget?.allocations ?? {}} onClose={() => setEditing(false)} />}
      </Modal>
    </div>
  );
}

function Bar({ percent, label, className = '' }: { percent: number; label: string; className?: string }) {
  const color = budgetColor(percent);
  return (
    <div className={className}>
      <div role="progressbar" aria-label={`${label}: ${percent}% used`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.min(100, percent)} className="h-2.5 overflow-hidden rounded-full bg-obsidian/70 ring-1 ring-hairline">
        <div className="h-full rounded-full" style={{ width: `${Math.min(100, percent)}%`, background: color }} />
      </div>
      <p className="mt-1 text-right text-xs" style={{ color }}>{percent}% used</p>
    </div>
  );
}

function BudgetForm({ month, initialTotal, initial, onClose }: { month: string; initialTotal: Paise | null; initial: Record<string, Paise>; onClose: () => void }) {
  const books = useBooks();
  const repo = useApp((s) => s.repo);
  const [total, setTotal] = useState<Paise | null>(initialTotal);
  const [totalOk, setTotalOk] = useState(true);
  const [figures, setFigures] = useState<Record<string, Paise | null>>(initial);
  const [bad, setBad] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const categories = books.categories.filter((c) => c.kind === 'expense' && (!c.disabled || initial[c.id]));
  const allocated = Object.values(figures).reduce<number>((s, v) => s + (v ?? 0), 0);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!repo || busy) return;
    if (!totalOk || bad.size > 0) {
      setError('Some figures aren’t valid amounts. Use numbers like 5,000 or 750.50.');
      return;
    }
    setBusy(true);
    try {
      const clean: Record<string, Paise> = {};
      for (const [id, v] of Object.entries(figures)) if (v && v > 0) clean[id] = v;
      await saveBudget(repo, month, total && total > 0 ? total : null, clean);
      toast('Budget saved');
      onClose();
    } catch {
      setError('Couldn’t save the budget. Try again.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-5" noValidate>
      <MoneyField label="Overall monthly budget" hint="Optional. Whatever you don’t give to a category stays unallocated." value={total} onChange={(v, ok) => { setTotal(v); setTotalOk(ok); setError(''); }} />
      <fieldset>
        <legend className="mb-2 text-sm text-mute">Figures for each category</legend>
        <div className="grid gap-3 sm:grid-cols-2">
          {categories.map((c) => (
            <MoneyField
              key={c.id}
              label={c.name}
              value={figures[c.id] ?? null}
              onChange={(v, ok) => {
                setFigures((f) => ({ ...f, [c.id]: v }));
                setBad((b) => {
                  const next = new Set(b);
                  ok ? next.delete(c.id) : next.add(c.id);
                  return next;
                });
                setError('');
              }}
            />
          ))}
        </div>
      </fieldset>
      <p className="rounded-xl bg-elevated px-4 py-3 text-sm" aria-live="polite">
        Categories add up to <span className="money">{formatINR(allocated)}</span>
        {total ? <>, which leaves <span className="money" style={{ color: total - allocated < 0 ? '#F07820' : undefined }}>{formatINR(total - allocated)}</span> of the overall budget unallocated.</> : '.'}
      </p>
      {error && <p role="alert" className="text-sm text-ruby">{error}</p>}
      <div className="flex justify-end gap-2">
        <button type="button" className="btn-quiet" onClick={onClose}>Cancel</button>
        <button type="submit" className="btn-primary" disabled={busy}>Save budget</button>
      </div>
    </form>
  );
}
