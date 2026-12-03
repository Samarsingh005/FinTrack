import { Pause, Pencil, Play, Plus, Trash2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { confirmOccurrence, skipOccurrence } from '../data/actions';
import { dateLabel } from '../domain/dates';
import { parseScaled, unitsFor } from '../domain/investments';
import { formatINR, type Paise } from '../domain/money';
import { FREQUENCIES, PAYMENT_METHODS, type Frequency, type PaymentMethod, type RecurringFlow, type RecurringTemplate, type Transaction } from '../domain/types';
import { useBooks, useToday } from '../hooks/useBooks';
import { useApp } from '../state';
import { ConfirmDialog, EmptyState, Field, MoneyField, PageHeader, Segmented } from '../ui/kit';
import { Modal } from '../ui/Modal';
import { toast } from '../ui/Toast';
import { anchorDayOf, resumeNextDue } from './planner/templates';

type Tab = 'confirm' | 'repeating' | 'history';
const FLOW_NAME: Record<RecurringFlow, string> = { expense: 'Expense', income: 'Income', investment: 'Investment' };
const FREQ_NAME = Object.fromEntries(FREQUENCIES.map((f) => [f.id, f.name])) as Record<Frequency, string>;

export function RecurringPage() {
  const books = useBooks();
  const today = useToday();
  const [tab, setTab] = useState<Tab>('confirm');
  const [editing, setEditing] = useState<RecurringTemplate | 'new' | null>(null);

  const occurrences = useMemo(() => books.visible.filter((t) => t.recurringId && t.dueDate), [books.visible]);
  const pending = occurrences.filter((t) => t.status === 'pending').sort((a, b) => a.date.localeCompare(b.date));
  const done = occurrences.filter((t) => t.status !== 'pending').sort((a, b) => b.date.localeCompare(a.date));
  const templates = [...books.recurring].sort((a, b) => a.nextDue.localeCompare(b.nextDue));

  return (
    <div className="space-y-6">
      <PageHeader
        title="Repeating entries"
        subtitle="Bills, subscriptions, salary and SIPs. Anything that came due while the app was closed is added here when you open it."
        actions={<button type="button" className="btn-primary" onClick={() => setEditing('new')}><Plus size={16} aria-hidden /> Add repeating entry</button>}
      />
      <Segmented
        label="Section"
        value={tab}
        onChange={setTab}
        options={[{ id: 'confirm', label: `To confirm${pending.length ? ` (${pending.length})` : ''}` }, { id: 'repeating', label: 'Repeating' }, { id: 'history', label: 'History' }]}
      />

      {tab === 'confirm' &&
        (pending.length === 0 ? (
          <EmptyState>Nothing is waiting. Items appear here on their due date; they don’t count until you confirm them.</EmptyState>
        ) : (
          <ul className="space-y-3">{pending.map((t) => <PendingRow key={t.id} tx={t} today={today} />)}</ul>
        ))}

      {tab === 'repeating' &&
        (templates.length === 0 ? (
          <EmptyState action={<button type="button" className="btn-quiet" onClick={() => setEditing('new')}>Add one</button>}>No repeating entries yet.</EmptyState>
        ) : (
          <ul className="space-y-3">{templates.map((t) => <TemplateRow key={t.id} template={t} today={today} onEdit={() => setEditing(t)} />)}</ul>
        ))}

      {tab === 'history' &&
        (done.length === 0 ? (
          <EmptyState>Confirmed and skipped items will be listed here.</EmptyState>
        ) : (
          <ul className="panel divide-y divide-hairline">
            {done.map((t) => (
              <li key={t.id} className="flex items-center justify-between gap-3 px-4 py-3 text-sm">
                <span className="min-w-0"><span className="block truncate">{t.title || 'Repeating entry'}</span><span className="text-xs text-mute">{dateLabel(t.date)}</span></span>
                <span className="text-xs text-mute">{t.status === 'cancelled' ? 'Skipped' : 'Confirmed'}</span>
                <span className="money">{t.amount === null ? '—' : formatINR(t.amount)}</span>
              </li>
            ))}
          </ul>
        ))}

      {editing !== null && <TemplateForm template={editing === 'new' ? null : editing} today={today} onClose={() => setEditing(null)} />}
    </div>
  );
}

function PendingRow({ tx, today }: { tx: Transaction; today: string }) {
  const repo = useApp((s) => s.repo);
  const books = useBooks();
  const [amount, setAmount] = useState<Paise | null>(tx.amount);
  const [date, setDate] = useState(tx.date <= today ? tx.date : today);
  const [price, setPrice] = useState('');
  const [error, setError] = useState('');
  const invest = tx.type === 'investment_contribution';
  const holding = tx.investmentId ? books.investmentById.get(tx.investmentId)?.name : undefined;

  async function confirm() {
    if (!repo) return;
    if (!amount) return setError('Enter the amount first.');
    const patch: Partial<Transaction> = { amount, date, pool: tx.pool ?? 'bank' };
    if (invest) {
      const p = parseScaled(price);
      if (!p) return setError('Enter the price per unit, so the units can be worked out.');
      patch.units = unitsFor(amount, p);
    }
    try {
      await confirmOccurrence(repo, tx.id, patch);
      toast('Confirmed');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Couldn’t confirm.');
    }
  }

  return (
    <li className="panel space-y-3 p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div><h3 className="font-semibold">{tx.title || 'Repeating entry'}</h3><p className="text-xs text-mute">{tx.type === 'income' ? 'Income' : invest ? `Investment${holding ? ` in ${holding}` : ''}` : 'Expense'} · due {dateLabel(tx.dueDate as string)}</p></div>
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        <MoneyField label="Amount" value={amount} onChange={(v) => { setAmount(v); setError(''); }} />
        <Field label="Date">{(id) => <input id={id} type="date" className="field" value={date} onChange={(e) => setDate(e.target.value)} />}</Field>
        {invest && <Field label="Price per unit (₹)">{(id) => <input id={id} className="field money" inputMode="decimal" value={price} onChange={(e) => { setPrice(e.target.value); setError(''); }} />}</Field>}
      </div>
      {error && <p role="alert" className="text-sm text-ruby">{error}</p>}
      <div className="flex flex-wrap gap-2">
        <button type="button" className="btn-primary" onClick={() => void confirm()}>Confirm</button>
        <button type="button" className="btn-quiet" onClick={() => repo && void skipOccurrence(repo, tx.id).then(() => toast('Skipped'))}>Skip this time</button>
      </div>
    </li>
  );
}

function TemplateRow({ template: t, today, onEdit }: { template: RecurringTemplate; today: string; onEdit: () => void }) {
  const repo = useApp((s) => s.repo);
  const [removing, setRemoving] = useState(false);
  return (
    <li className={`panel flex flex-wrap items-center gap-x-4 gap-y-2 p-4 ${t.status !== 'active' ? 'opacity-70' : ''}`}>
      <div className="min-w-0 flex-1">
        <h3 className="truncate font-semibold">{t.title || FLOW_NAME[t.flow]}</h3>
        <p className="text-xs text-mute">{FLOW_NAME[t.flow]} · {FREQ_NAME[t.frequency]} · {t.status === 'active' ? `next ${dateLabel(t.nextDue)}` : t.status === 'paused' ? 'paused' : 'ended'}{t.autoRecord ? ' · recorded automatically' : ''}</p>
      </div>
      <span className="money text-lg">{t.amount ? formatINR(t.amount) : 'Amount varies'}</span>
      <div className="flex">
        {t.status !== 'completed' && (
          <button
            type="button"
            aria-label={t.status === 'active' ? `Pause ${t.title}` : `Resume ${t.title}`}
            className="rounded-lg p-2 text-mute hover:text-ink"
            onClick={() => repo && void repo.saveRecord<RecurringTemplate>('recurring', t.id, t.status === 'active' ? { status: 'paused' } : { status: 'active', nextDue: resumeNextDue(t, today) })}
          >
            {t.status === 'active' ? <Pause size={15} /> : <Play size={15} />}
          </button>
        )}
        <button type="button" aria-label={`Edit ${t.title}`} className="rounded-lg p-2 text-mute hover:text-ink" onClick={onEdit}><Pencil size={15} /></button>
        <button type="button" aria-label={`Delete ${t.title}`} className="rounded-lg p-2 text-mute hover:text-ruby" onClick={() => setRemoving(true)}><Trash2 size={15} /></button>
      </div>
      <ConfirmDialog
        open={removing}
        danger
        title="Delete this repeating entry?"
        body="No new items will be created. Items already created stay where they are."
        confirmLabel="Delete"
        onConfirm={async () => {
          if (!repo) return;
          await repo.removeRecord('recurring', t.id);
          setRemoving(false);
          toast('Deleted', { label: 'Undo', run: () => void repo.restoreRecord('recurring', t.id) });
        }}
        onClose={() => setRemoving(false)}
      />
    </li>
  );
}

function TemplateForm({ template, today, onClose }: { template: RecurringTemplate | null; today: string; onClose: () => void }) {
  const repo = useApp((s) => s.repo);
  const books = useBooks();
  const [flow, setFlow] = useState<RecurringFlow>(template?.flow ?? 'expense');
  const [title, setTitle] = useState(template?.title ?? '');
  const [amount, setAmount] = useState<Paise | null>(template?.amount ?? null);
  const [categoryId, setCategoryId] = useState(template?.categoryId ?? '');
  const [frequency, setFrequency] = useState<Frequency>(template?.frequency ?? 'monthly');
  const [due, setDue] = useState(template?.nextDue ?? today);
  const [end, setEnd] = useState(template?.endDate ?? '');
  const [method, setMethod] = useState<PaymentMethod | ''>(template?.paymentMethod ?? '');
  const [auto, setAuto] = useState(template?.autoRecord ?? false);
  const [investmentId, setInvestmentId] = useState(template?.investmentId ?? '');
  const [error, setError] = useState('');

  return (
    <Modal open title={template ? 'Edit repeating entry' : 'Add repeating entry'} onClose={onClose}>
      <form
        className="space-y-4"
        noValidate
        onSubmit={async (e) => {
          e.preventDefault();
          if (!repo) return;
          if (!title.trim()) return setError('Give it a name.');
          if (flow === 'investment' && !investmentId) return setError('Pick the holding it goes into.');
          await repo.saveRecord<RecurringTemplate>('recurring', template?.id ?? crypto.randomUUID(), {
            flow,
            title: title.trim(),
            amount,
            categoryId: flow === 'investment' ? undefined : categoryId || undefined,
            frequency,
            nextDue: due,
            anchorDay: anchorDayOf(due),
            endDate: end || undefined,
            paymentMethod: flow === 'expense' ? method || undefined : undefined,
            autoRecord: flow === 'expense' ? auto : undefined,
            investmentId: flow === 'investment' ? investmentId : undefined,
            status: template?.status ?? 'active',
          });
          toast(template ? 'Changes saved' : 'Repeating entry added');
          onClose();
        }}
      >
        <Segmented label="Kind" value={flow} onChange={setFlow} options={[{ id: 'expense', label: 'Expense' }, { id: 'income', label: 'Income' }, { id: 'investment', label: 'Investment' }]} />
        <Field label="Name" error={error}>{(id) => <input id={id} className="field" autoFocus autoComplete="off" placeholder="Broadband, salary, index fund SIP…" value={title} onChange={(e) => { setTitle(e.target.value); setError(''); }} />}</Field>
        <MoneyField label="Amount" value={amount} onChange={(v) => setAmount(v)} hint="Leave empty if it changes each time; you’ll enter it when you confirm." />
        {flow !== 'investment' ? (
          <Field label="Category">{(id) => <select id={id} className="field" value={categoryId} onChange={(e) => setCategoryId(e.target.value)}><option value="">None</option>{books.categories.filter((c) => c.kind === (flow === 'income' ? 'income' : 'expense') && !c.disabled).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>}</Field>
        ) : (
          <Field label="Goes into">{(id) => <select id={id} className="field" value={investmentId} onChange={(e) => setInvestmentId(e.target.value)}><option value="">Choose a holding…</option>{books.investments.filter((i) => !i.closed).map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}</select>}</Field>
        )}
        <div className="grid grid-cols-2 gap-3">
          <Field label="How often">{(id) => <select id={id} className="field" value={frequency} onChange={(e) => setFrequency(e.target.value as Frequency)}>{FREQUENCIES.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}</select>}</Field>
          <Field label={template ? 'Next due' : 'First due'}>{(id) => <input id={id} type="date" className="field" value={due} onChange={(e) => setDue(e.target.value)} />}</Field>
        </div>
        <Field label="Ends on (optional)">{(id) => <input id={id} type="date" className="field" value={end} onChange={(e) => setEnd(e.target.value)} />}</Field>
        {flow === 'expense' && (
          <>
            <Field label="Paid with">{(id) => <select id={id} className="field" value={method} onChange={(e) => setMethod(e.target.value as PaymentMethod | '')}><option value="">Not set</option>{PAYMENT_METHODS.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</select>}</Field>
            <label className="flex items-start gap-2 text-sm"><input type="checkbox" className="mt-1" checked={auto} onChange={(e) => setAuto(e.target.checked)} /><span>Record it automatically on the due date<span className="block text-xs text-mute">Needs a fixed amount. Income and investments always wait for your confirmation.</span></span></label>
          </>
        )}
        <div className="flex justify-end gap-2"><button type="button" className="btn-quiet" onClick={onClose}>Cancel</button><button type="submit" className="btn-primary">Save</button></div>
      </form>
    </Modal>
  );
}
