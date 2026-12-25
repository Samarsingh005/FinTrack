import { Pencil, PiggyBank, Plus, Trash2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { convertPurchase } from '../data/actions';
import { dateLabel, deviceTimeZone, localTimeOf, monthKeyOf } from '../domain/dates';
import { monthGrid, weekdayHeaders } from '../domain/calendar';
import { formatINR } from '../domain/money';
import { comingUp, goalProgress, isClosed, isOverdue, plannerDate, sortPlanner } from '../domain/planner';
import { PLANNER_KINDS, type PlannerItem, type PlannerKind, type PlannerStatus } from '../domain/types';
import { useBooks, useToday } from '../hooks/useBooks';
import { useApp } from '../state';
import { useUi } from '../state/ui';
import { ConfirmDialog, EmptyState, Field, MoneyField, MonthSwitch, PageHeader, Segmented } from '../ui/kit';
import { Modal } from '../ui/Modal';
import { NoSpendCard } from '../ui/NoSpendCard';
import { toast } from '../ui/Toast';
import { BOARD_COLUMNS, boardColumns, goalLine, isGoalKind, itemsByDate, statusMoves } from './planner/board';

type View = 'list' | 'board' | 'calendar';
const KIND_NAME = Object.fromEntries(PLANNER_KINDS.map((k) => [k.id, k.name])) as Record<PlannerKind, string>;

export function PlannerPage() {
  const books = useBooks();
  const today = useToday();
  const repo = useApp((s) => s.repo);
  const [view, setView] = useState<View>('list');
  const [editing, setEditing] = useState<PlannerItem | 'new' | null>(null);
  const [buying, setBuying] = useState<PlannerItem | null>(null);
  const [removing, setRemoving] = useState<PlannerItem | null>(null);
  const [month, setMonth] = useState(() => monthKeyOf(today));
  const [dayItems, setDayItems] = useState<string | null>(null);

  const items = useMemo(() => sortPlanner(books.planner), [books.planner]);
  const soon = useMemo(() => comingUp(books.planner, today, 14), [books.planner, today]);

  async function move(item: PlannerItem, to: PlannerStatus) {
    await repo?.saveRecord<PlannerItem>('planner', item.id, { status: to });
  }

  async function remove(item: PlannerItem) {
    if (!repo) return;
    await repo.removeRecord('planner', item.id);
    setRemoving(null);
    toast('Deleted', { label: 'Undo', run: () => void repo.restoreRecord('planner', item.id) });
  }

  const card = (item: PlannerItem) => {
    const goal = isGoalKind(item) ? goalProgress(item, books.visible, today) : null;
    const overdue = isOverdue(item, today);
    const date = plannerDate(item);
    return (
      <article key={item.id} className={`panel space-y-3 p-4 ${isClosed(item) ? 'opacity-70' : ''}`}>
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h3 className="truncate font-semibold">{item.title}</h3>
            <p className="text-xs text-mute">
              {KIND_NAME[item.kind]}
              {date && <span className={overdue ? 'text-ruby' : ''}> · {overdue ? 'was due ' : item.kind === 'goal' || item.kind === 'savings_plan' ? 'by ' : ''}{dateLabel(date)}</span>}
            </p>
          </div>
          <div className="flex shrink-0">
            <button type="button" aria-label={`Edit ${item.title}`} className="rounded-lg p-2 text-mute hover:text-ink" onClick={() => setEditing(item)}><Pencil size={15} /></button>
            <button type="button" aria-label={`Delete ${item.title}`} className="rounded-lg p-2 text-mute hover:text-ruby" onClick={() => setRemoving(item)}><Trash2 size={15} /></button>
          </div>
        </div>
        {item.kind === 'purchase' && (
          <p className="text-sm text-mute">
            {item.status === 'purchased' ? <>Cost <span className="money text-ink">{formatINR(item.actual ?? 0)}</span>{item.estimate ? <> · planned {formatINR(item.estimate)}</> : null}</> : item.estimate ? <>Planned <span className="money text-ink">{formatINR(item.estimate)}</span></> : 'No estimate yet'}
          </p>
        )}
        {goal && (
          <div>
            <div className="h-2 overflow-hidden rounded-full bg-obsidian/70" role="img" aria-label={`${goal.percent}% of ${formatINR(goal.target)}`}>
              <div className="h-full rounded-full bg-emerald" style={{ width: `${goal.percent}%` }} />
            </div>
            <p className="mt-2 text-sm text-mute">{goalLine(goal, item.targetDate, formatINR)}</p>
            <button
              type="button"
              className="btn-quiet mt-2"
              onClick={() => useUi.getState().openForm({ type: 'transfer', draft: { type: 'transfer', pool: 'bank', toPool: 'savings', goalId: item.id, title: `For ${item.title}`, status: 'posted' } })}
            >
              <PiggyBank size={15} aria-hidden /> Add money
            </button>
          </div>
        )}
        {item.notes && <p className="text-sm text-mute">{item.notes}</p>}
        <div className="flex flex-wrap gap-2">
          {statusMoves(item).map((m) => (
            <button key={m.label} type="button" className="btn-quiet px-3 py-1.5 text-xs" onClick={() => (m.buy ? setBuying(item) : void move(item, m.to))}>{m.label}</button>
          ))}
        </div>
      </article>
    );
  };

  const columns = boardColumns(books.planner);
  const byDate = useMemo(() => itemsByDate(books.planner), [books.planner]);
  const grid = useMemo(() => monthGrid(month), [month]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Planner"
        subtitle="Purchases, goals, tasks and plans, before the money moves."
        actions={
          <>
            <Segmented label="View" value={view} onChange={setView} options={[{ id: 'list', label: 'List' }, { id: 'board', label: 'Board' }, { id: 'calendar', label: 'Calendar' }]} />
            <button type="button" className="btn-primary" onClick={() => setEditing('new')}><Plus size={16} aria-hidden /> Add item</button>
          </>
        }
      />
      <NoSpendCard />

      {items.length === 0 ? (
        <EmptyState action={<button type="button" className="btn-quiet" onClick={() => setEditing('new')}>Add the first item</button>}>Nothing planned yet. Add a purchase you’re saving for, a goal or a task.</EmptyState>
      ) : view === 'list' ? (
        <>
          {soon.length > 0 && (
            <section aria-labelledby="soon">
              <h2 id="soon" className="mb-2 font-display text-xl">Coming up in the next two weeks</h2>
              <ul className="panel divide-y divide-hairline">
                {soon.map((i) => (
                  <li key={i.id} className="flex items-center justify-between gap-3 px-4 py-3 text-sm"><span>{i.title}</span><span className="text-mute">{dateLabel(plannerDate(i) as string)}</span></li>
                ))}
              </ul>
            </section>
          )}
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">{items.map(card)}</div>
        </>
      ) : view === 'board' ? (
        <div className="grid gap-4 lg:grid-cols-3">
          {BOARD_COLUMNS.map((c) => (
            <section key={c.id} aria-label={c.label} className="space-y-3">
              <h2 className="font-display text-lg">{c.label} <span className="text-sm text-mute">{columns[c.id].length}</span></h2>
              {columns[c.id].length === 0 ? <p className="rounded-xl border border-dashed border-hairline p-4 text-sm text-mute">Nothing here.</p> : columns[c.id].map(card)}
            </section>
          ))}
        </div>
      ) : (
        <div className="space-y-3">
          <MonthSwitch month={month} onChange={setMonth} />
          <div className="panel p-2 sm:p-4">
            <div className="grid grid-cols-7 gap-1 pb-1 text-center text-[11px] text-mute">{weekdayHeaders().map((d) => <span key={d}>{d}</span>)}</div>
            <div className="grid grid-cols-7 gap-1">
              {grid.flat().map(({ date, inMonth }) => {
                const here = byDate.get(date) ?? [];
                return (
                  <button
                    key={date}
                    type="button"
                    disabled={here.length === 0}
                    onClick={() => setDayItems(date)}
                    aria-label={`${dateLabel(date)}${here.length ? `, ${here.length} planned` : ''}`}
                    className={`flex min-h-16 flex-col rounded-xl border p-1.5 text-left sm:min-h-24 ${date === today ? 'border-brand' : 'border-hairline'} ${inMonth ? '' : 'opacity-35'}`}
                  >
                    <span className="text-xs font-semibold">{Number(date.slice(8))}</span>
                    {here.slice(0, 2).map((i) => <span key={i.id} className="mt-0.5 truncate rounded bg-brand/15 px-1 text-[10px] text-brand">{i.title}</span>)}
                    {here.length > 2 && <span className="text-[10px] text-mute">+{here.length - 2} more</span>}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      <Modal open={dayItems !== null} title={dayItems ? dateLabel(dayItems) : 'Day'} onClose={() => setDayItems(null)}>
        <div className="space-y-3">{(dayItems ? (byDate.get(dayItems) ?? []) : []).map(card)}</div>
      </Modal>
      {editing !== null && <ItemForm item={editing === 'new' ? null : editing} today={today} onClose={() => setEditing(null)} />}
      {buying && <BuyDialog item={buying} today={today} onClose={() => setBuying(null)} />}
      <ConfirmDialog open={removing !== null} danger title="Delete this item?" body="You can undo it for a few seconds, or restore it from Recently deleted for 30 days. An expense already created from it is not touched." confirmLabel="Delete" onConfirm={() => (removing ? remove(removing) : undefined)} onClose={() => setRemoving(null)} />
    </div>
  );
}

function ItemForm({ item, today, onClose }: { item: PlannerItem | null; today: string; onClose: () => void }) {
  const repo = useApp((s) => s.repo);
  const books = useBooks();
  const [kind, setKind] = useState<PlannerKind>(item?.kind ?? 'purchase');
  const [title, setTitle] = useState(item?.title ?? '');
  const [status, setStatus] = useState<PlannerStatus>(item?.status ?? 'open');
  const [estimate, setEstimate] = useState<number | null>(item?.estimate ?? null);
  const [target, setTarget] = useState<number | null>(item?.targetAmount ?? null);
  const [manual, setManual] = useState<number | null>(item?.manualProgress ?? null);
  const [date, setDate] = useState(item?.dueDate ?? item?.targetDate ?? '');
  const [categoryId, setCategoryId] = useState(item?.categoryId ?? '');
  const [notes, setNotes] = useState(item?.notes ?? '');
  const [error, setError] = useState('');
  const goal = kind === 'goal' || kind === 'savings_plan';

  return (
    <Modal open title={item ? 'Edit item' : 'Add to the planner'} onClose={onClose}>
      <form
        className="space-y-4"
        noValidate
        onSubmit={async (e) => {
          e.preventDefault();
          if (!repo) return;
          if (!title.trim()) return setError('Give it a name.');
          await repo.saveRecord<PlannerItem>('planner', item?.id ?? crypto.randomUUID(), {
            kind,
            title: title.trim(),
            status: status === 'purchased' && kind !== 'purchase' ? 'done' : status,
            estimate: kind === 'purchase' ? (estimate ?? undefined) : undefined,
            targetAmount: goal ? (target ?? undefined) : undefined,
            manualProgress: goal ? (manual ?? undefined) : undefined,
            targetDate: goal ? date || undefined : undefined,
            dueDate: goal ? undefined : date || undefined,
            categoryId: kind === 'purchase' ? categoryId || undefined : undefined,
            notes: notes.trim() || undefined,
          });
          toast(item ? 'Changes saved' : 'Added to the planner');
          onClose();
        }}
      >
        <Field label="What is it?" error={error}>{(id) => <input id={id} className="field" autoFocus autoComplete="off" value={title} onChange={(e) => { setTitle(e.target.value); setError(''); }} />}</Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Kind">{(id) => <select id={id} className="field" value={kind} onChange={(e) => setKind(e.target.value as PlannerKind)}>{PLANNER_KINDS.map((k) => <option key={k.id} value={k.id}>{k.name}</option>)}</select>}</Field>
          <Field label="Status">{(id) => <select id={id} className="field" value={status} onChange={(e) => setStatus(e.target.value as PlannerStatus)}><option value="open">Open</option><option value="in_progress">In progress</option><option value="done">Done</option></select>}</Field>
        </div>
        {kind === 'purchase' && (
          <>
            <MoneyField label="Expected cost" value={estimate} onChange={(v) => setEstimate(v)} />
            <Field label="Category">{(id) => <select id={id} className="field" value={categoryId} onChange={(e) => setCategoryId(e.target.value)}><option value="">None</option>{books.categories.filter((c) => c.kind === 'expense' && !c.disabled).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>}</Field>
          </>
        )}
        {goal && (
          <>
            <MoneyField label="Target amount" value={target} onChange={(v) => setTarget(v)} />
            <MoneyField label="Already saved (entered by hand)" value={manual} onChange={(v) => setManual(v)} hint="Money you add through ‘Add money’ is counted on top of this." />
          </>
        )}
        <Field label={goal ? 'Target date' : 'Date'}>{(id) => <input id={id} type="date" className="field" min={item ? undefined : today} value={date} onChange={(e) => setDate(e.target.value)} />}</Field>
        <Field label="Notes">{(id) => <textarea id={id} className="field min-h-20" value={notes} onChange={(e) => setNotes(e.target.value)} />}</Field>
        <div className="flex justify-end gap-2"><button type="button" className="btn-quiet" onClick={onClose}>Cancel</button><button type="submit" className="btn-primary">Save</button></div>
      </form>
    </Modal>
  );
}

function BuyDialog({ item, today, onClose }: { item: PlannerItem; today: string; onClose: () => void }) {
  const repo = useApp((s) => s.repo);
  const [actual, setActual] = useState<number | null>(item.estimate ?? null);
  const [date, setDate] = useState(today);
  const [error, setError] = useState('');
  return (
    <Modal open title={`Bought: ${item.title}`} onClose={onClose}>
      <form
        className="space-y-4"
        onSubmit={async (e) => {
          e.preventDefault();
          if (!repo) return;
          if (!actual) return setError('Enter what it actually cost.');
          try {
            await convertPurchase(repo, item.id, actual, date, localTimeOf(Date.now(), deviceTimeZone()));
            toast('Recorded as an expense');
            onClose();
          } catch (err) {
            setError(err instanceof Error ? err.message : 'Couldn’t save.');
          }
        }}
      >
        <MoneyField label="What it cost" value={actual} error={error} autoFocus onChange={(v) => { setActual(v); setError(''); }} hint={item.estimate ? `You planned ${formatINR(item.estimate)}.` : undefined} />
        <Field label="Date">{(id) => <input id={id} type="date" className="field" value={date} onChange={(e) => setDate(e.target.value)} />}</Field>
        <p className="text-xs text-mute">This adds one expense. Doing it twice never adds a second one.</p>
        <div className="flex justify-end gap-2"><button type="button" className="btn-quiet" onClick={onClose}>Cancel</button><button type="submit" className="btn-primary">Record expense</button></div>
      </form>
    </Modal>
  );
}
