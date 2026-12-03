import { HandCoins, Plus } from 'lucide-react';
import { useMemo, useState, type FormEvent } from 'react';
import { liabilityBalances } from '../domain/ledger';
import { formatINR, type Paise } from '../domain/money';
import { LIABILITY_KINDS, type Liability, type LiabilityKind } from '../domain/types';
import { useBooks } from '../hooks/useBooks';
import { useApp } from '../state';
import { useUi } from '../state/ui';
import { EmptyState, Field, MoneyField, PageHeader } from '../ui/kit';
import { Modal } from '../ui/Modal';
import { toast } from '../ui/Toast';
import { TxCard } from '../ui/TxCard';
import { canCloseDebt, debtRows } from './phase3/helpers';

type Dialog = { kind: 'add' } | { kind: 'rename'; liability: Liability } | { kind: 'opening'; liability: Liability } | null;

const kindName = (k: LiabilityKind) => LIABILITY_KINDS.find((x) => x.id === k)?.name ?? 'Debt';

export function DebtsPage() {
  const books = useBooks();
  const repo = useApp((s) => s.repo);
  const openForm = useUi((s) => s.openForm);
  const [dialog, setDialog] = useState<Dialog>(null);

  const balances = useMemo(() => liabilityBalances(books.ledger), [books.ledger]);
  const { open, closed, totalOwed } = useMemo(() => debtRows(books.liabilities, balances), [books.liabilities, balances]);

  if (books.loading) return <div className="h-64" aria-busy="true" />;

  const act = (type: 'liability_create' | 'liability_repay', liabilityId: string) => openForm({ type, draft: { type, liabilityId, pool: 'bank', status: 'posted' } });
  const setClosed = async (l: Liability, closedNow: boolean) => {
    if (!repo) return;
    await repo.saveRecord<Liability>('liabilities', l.id, { closed: closedNow });
    toast(closedNow ? `${l.name} closed` : `${l.name} reopened`);
  };

  return (
    <div className="space-y-8">
      <PageHeader
        title="Debts"
        subtitle={
          <>
            What you owe. Credit-card purchases add to the card’s balance and paying the bill brings it down.
            <p className="money mt-1 text-4xl" style={{ color: totalOwed > 0 ? '#D9A25E' : '#35C98A' }}>{formatINR(totalOwed)}</p>
          </>
        }
        actions={
          <button type="button" className="btn-primary" onClick={() => setDialog({ kind: 'add' })}>
            <Plus size={16} aria-hidden /> Add a debt
          </button>
        }
      />

      {open.length === 0 ? (
        <EmptyState>No open debts.</EmptyState>
      ) : (
        <div className="space-y-5">
          {open.map(({ liability: l, owed }) => {
            const recent = books.visible
              .filter((t) => t.liabilityId === l.id)
              .sort((a, b) => b.date.localeCompare(a.date) || b.time.localeCompare(a.time))
              .slice(0, 6);
            return (
              <section key={l.id} aria-label={l.name} className="panel p-5 md:p-6">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="min-w-0">
                    <h2 className="flex items-center gap-2 font-display text-xl">
                      <HandCoins size={18} className="text-amber" aria-hidden /> {l.name}
                    </h2>
                    <p className="mt-1 text-xs text-mute">{kindName(l.kind)}{l.note ? ` · ${l.note}` : ''}</p>
                  </div>
                  <p className="money text-3xl" style={{ color: owed > 0 ? '#D9A25E' : '#35C98A' }}>{formatINR(owed)}</p>
                </div>
                <div className="mt-4 flex flex-wrap gap-2">
                  <button type="button" className="btn-primary" onClick={() => act('liability_repay', l.id)}>Repay</button>
                  <button type="button" className="btn-quiet" onClick={() => act('liability_create', l.id)}>Borrow more</button>
                  <button type="button" className="btn-quiet" onClick={() => setDialog({ kind: 'opening', liability: l })}>Opening dues</button>
                  <button type="button" className="btn-quiet" onClick={() => setDialog({ kind: 'rename', liability: l })}>Rename</button>
                  <button type="button" className="btn-quiet" disabled={!canCloseDebt(owed)} title={canCloseDebt(owed) ? undefined : 'Pay it off before closing'} onClick={() => void setClosed(l, true)}>Close</button>
                </div>
                {!canCloseDebt(owed) && <p className="mt-2 text-xs text-mute">A debt can be closed once nothing is owed on it.</p>}
                {recent.length > 0 && (
                  <div className="mt-5">
                    <h3 className="mb-2 text-sm text-mute">Recent activity</h3>
                    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
                      {recent.map((tx) => (
                        <TxCard key={tx.id} tx={tx} category={tx.categoryId ? books.categoryById.get(tx.categoryId) : undefined} />
                      ))}
                    </div>
                  </div>
                )}
              </section>
            );
          })}
        </div>
      )}

      {closed.length > 0 && (
        <section aria-labelledby="closed">
          <h2 id="closed" className="mb-3 font-display text-xl">Closed</h2>
          <ul className="panel divide-y divide-hairline">
            {closed.map(({ liability: l, owed }) => (
              <li key={l.id} className="flex items-center justify-between gap-3 px-5 py-3 text-sm">
                <span>{l.name} <span className="text-mute">· {kindName(l.kind)}</span></span>
                <span className="flex items-center gap-4">
                  <span className="money">{formatINR(owed)}</span>
                  <button type="button" className="text-gold underline-offset-4 hover:underline" onClick={() => void setClosed(l, false)}>Reopen</button>
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <Modal open={dialog !== null} title={dialog?.kind === 'add' ? 'Add a debt' : dialog?.kind === 'rename' ? 'Rename debt' : 'Opening dues'} onClose={() => setDialog(null)}>
        {dialog?.kind === 'add' && <AddDebt onClose={() => setDialog(null)} />}
        {dialog?.kind === 'rename' && <RenameDebt liability={dialog.liability} onClose={() => setDialog(null)} />}
        {dialog?.kind === 'opening' && <OpeningDues liability={dialog.liability} onClose={() => setDialog(null)} />}
      </Modal>
    </div>
  );
}

function AddDebt({ onClose }: { onClose: () => void }) {
  const repo = useApp((s) => s.repo);
  const [name, setName] = useState('');
  const [kind, setKind] = useState<LiabilityKind>('loan');
  const [error, setError] = useState('');
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!repo) return;
    if (!name.trim()) return setError('Give the debt a name, like “Bike loan”.');
    await repo.createRecord<Liability>('liabilities', { name: name.trim(), kind });
    toast(`${name.trim()} added`);
    onClose();
  }
  return (
    <form onSubmit={submit} className="space-y-4" noValidate>
      <Field label="Name" error={error}>{(id) => <input id={id} className="field" autoFocus autoComplete="off" placeholder="Bike loan, Rahul…" value={name} onChange={(e) => { setName(e.target.value); setError(''); }} />}</Field>
      <Field label="Kind">
        {(id) => (
          <select id={id} className="field" value={kind} onChange={(e) => setKind(e.target.value as LiabilityKind)}>
            {LIABILITY_KINDS.map((k) => <option key={k.id} value={k.id}>{k.name}</option>)}
          </select>
        )}
      </Field>
      <div className="flex justify-end gap-2">
        <button type="button" className="btn-quiet" onClick={onClose}>Cancel</button>
        <button type="submit" className="btn-primary">Add debt</button>
      </div>
    </form>
  );
}

function RenameDebt({ liability, onClose }: { liability: Liability; onClose: () => void }) {
  const repo = useApp((s) => s.repo);
  const [name, setName] = useState(liability.name);
  const [error, setError] = useState('');
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!repo) return;
    if (!name.trim()) return setError('The name can’t be empty.');
    await repo.saveRecord<Liability>('liabilities', liability.id, { name: name.trim() });
    toast('Renamed');
    onClose();
  }
  return (
    <form onSubmit={submit} className="space-y-4" noValidate>
      <Field label="Name" error={error}>{(id) => <input id={id} className="field" autoFocus autoComplete="off" value={name} onChange={(e) => { setName(e.target.value); setError(''); }} />}</Field>
      <div className="flex justify-end gap-2">
        <button type="button" className="btn-quiet" onClick={onClose}>Cancel</button>
        <button type="submit" className="btn-primary">Save name</button>
      </div>
    </form>
  );
}

/** What was already owed when tracking began. Saved as one opening entry per debt, changed in place if it exists. */
function OpeningDues({ liability, onClose }: { liability: Liability; onClose: () => void }) {
  const books = useBooks();
  const repo = useApp((s) => s.repo);
  const existing = books.visible.find((t) => t.type === 'opening' && t.liabilityId === liability.id);
  const [amount, setAmount] = useState<Paise | null>(existing?.amount ?? null);
  const [ok, setOk] = useState(true);
  const [error, setError] = useState('');
  const start = books.settings?.trackingStart ?? '2026-09-01';

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!repo) return;
    if (!ok || amount === null || amount <= 0) return setError('Enter the amount owed on the first day of tracking, like 18,000.');
    if (existing) await repo.updateTransaction(existing.id, { amount });
    else await repo.addTransaction({ type: 'opening', title: `Opening dues · ${liability.name}`, amount, date: start, time: '00:00', liabilityId: liability.id, status: 'posted' });
    toast('Opening dues saved');
    onClose();
  }
  return (
    <form onSubmit={submit} className="space-y-4" noValidate>
      <p className="text-sm text-mute">How much was owed on {liability.name} when you started tracking. It is dated on the tracking start, so it never counts as spending.</p>
      <MoneyField label="Amount owed at the start" big autoFocus value={amount} error={error} onChange={(v, valid) => { setAmount(v); setOk(valid); setError(''); }} />
      <div className="flex justify-end gap-2">
        <button type="button" className="btn-quiet" onClick={onClose}>Cancel</button>
        <button type="submit" className="btn-primary">Save</button>
      </div>
    </form>
  );
}
