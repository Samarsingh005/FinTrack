import { ArrowLeftRight, Scale } from 'lucide-react';
import { useMemo, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { nowParts, reconcilePool } from '../data/actions';
import { deviceTimeZone } from '../domain/dates';
import { reservedAmount } from '../domain/investments';
import { poolBalances } from '../domain/ledger';
import { formatINR, type Paise } from '../domain/money';
import { POOLS, type PoolId } from '../domain/types';
import { ValidationError } from '../domain/validate';
import { useBooks, useToday } from '../hooks/useBooks';
import { useApp } from '../state';
import { EmptyState, Field, MoneyField, PageHeader, Panel } from '../ui/kit';
import { POOL_COLOR, POOL_NAME } from '../ui/look';
import { Modal } from '../ui/Modal';
import { toast } from '../ui/Toast';
import { TxCard } from '../ui/TxCard';
import { availableAfterReserved, reconcileDifference, recentOfTypes } from './phase3/helpers';

const MOVABLE = POOLS.filter((p) => p.id !== 'investments');

const NOTES: Record<PoolId, string> = {
  bank: 'Money in your bank accounts',
  cash: 'Notes and coins you hold',
  savings: 'Set aside and not for daily spending',
  investments: 'At what you paid, before gains or losses',
};

export function PoolsPage() {
  const books = useBooks();
  const today = useToday();
  const repo = useApp((s) => s.repo);
  const [adjusting, setAdjusting] = useState<PoolId | null>(null);

  const balances = useMemo(() => poolBalances(books.ledger), [books.ledger]);
  const reserved = useMemo(() => reservedAmount(books.visible), [books.visible]);
  const recent = useMemo(() => recentOfTypes(books.visible, ['transfer', 'adjustment'], 12), [books.visible]);
  const total = POOLS.reduce((sum, p) => sum + balances[p.id], 0);

  if (books.loading) return <div className="h-64" aria-busy="true" />;

  return (
    <div className="space-y-8">
      <PageHeader
        title="Pools"
        subtitle={
          <>
            Where your money sits. These are balances worked out from your entries, not read from a bank.
            <p className="money mt-1 text-4xl text-ink">{formatINR(total)}</p>
          </>
        }
        actions={
          <Link to="/settings" className="btn-quiet">
            Opening balances
          </Link>
        }
      />

      <section aria-label="Balances" className="grid gap-4 sm:grid-cols-2">
        {POOLS.map((p) => (
          <div key={p.id} className="panel flex flex-col gap-3 p-5">
            <div className="flex items-center justify-between gap-3">
              <h2 className="flex items-center gap-2.5 text-sm">
                <span className="size-2.5 rounded-full" style={{ background: POOL_COLOR[p.id] }} aria-hidden />
                {p.name}
              </h2>
              {p.id !== 'investments' && (
                <button type="button" className="text-xs text-gold underline-offset-4 hover:underline" onClick={() => setAdjusting(p.id)}>
                  Match to what I have
                </button>
              )}
            </div>
            <p className="money text-3xl">{formatINR(balances[p.id])}</p>
            <p className="text-xs text-mute">{NOTES[p.id]}</p>
            {p.id === 'bank' && reserved > 0 && (
              <p className="rounded-lg bg-elevated px-3 py-2 text-xs">
                Of which <span className="money text-gold">{formatINR(reserved)}</span> is reserved for IPO applications. Free to spend:{' '}
                <span className="money">{formatINR(availableAfterReserved(balances.bank, reserved))}</span>.
              </p>
            )}
          </div>
        ))}
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        <TransferPanel today={today} balances={balances} />
        <Panel title="Keeping balances honest">
          <p className="text-sm text-mute">
            If a balance here differs from what you really have, use <strong className="font-semibold text-ink">Match to what I have</strong>. You enter the real amount and a reason. It is saved as a dated adjustment entry with that reason, so nothing changes quietly, and every later edit to it stays in its history.
          </p>
          <p className="mt-3 text-sm text-mute">Investments can’t be adjusted by hand. They follow your purchases and sales on the Investments screen.</p>
        </Panel>
      </div>

      <section aria-labelledby="trail">
        <h2 id="trail" className="mb-3 font-display text-xl">
          Transfers and adjustments
        </h2>
        {recent.length === 0 ? (
          <EmptyState>No transfers or adjustments yet.</EmptyState>
        ) : (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {recent.map((tx) => (
              <TxCard key={tx.id} tx={tx} category={tx.categoryId ? books.categoryById.get(tx.categoryId) : undefined} />
            ))}
          </div>
        )}
      </section>

      {repo && adjusting && <AdjustDialog pool={adjusting} tracked={balances[adjusting]} onClose={() => setAdjusting(null)} />}
    </div>
  );
}

function TransferPanel({ today, balances }: { today: string; balances: Record<PoolId, Paise> }) {
  const repo = useApp((s) => s.repo);
  const [from, setFrom] = useState<PoolId>('bank');
  const [to, setTo] = useState<PoolId>('savings');
  const [amount, setAmount] = useState<Paise | null>(null);
  const [amountOk, setAmountOk] = useState(true);
  const [date, setDate] = useState(today);
  const [title, setTitle] = useState('');
  const [error, setError] = useState('');
  const [resetKey, setResetKey] = useState(0);
  const [busy, setBusy] = useState(false);

  const pick = (which: 'from' | 'to', value: PoolId) => {
    setError('');
    if (which === 'from') {
      setFrom(value);
      if (value === to) setTo(MOVABLE.find((p) => p.id !== value)!.id);
    } else {
      setTo(value);
      if (value === from) setFrom(MOVABLE.find((p) => p.id !== value)!.id);
    }
  };

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!repo || busy) return;
    if (!amountOk || amount === null || amount <= 0) {
      setError('Enter how much to move, like 2,000 or 500.50.');
      return;
    }
    setBusy(true);
    try {
      const { time } = nowParts(Date.now(), deviceTimeZone());
      await repo.addTransaction({ type: 'transfer', title: title.trim() || undefined, amount, date, time, pool: from, toPool: to, status: 'posted' });
      toast(`Moved ${formatINR(amount)} from ${POOL_NAME[from]} to ${POOL_NAME[to]}`);
      setAmount(null);
      setTitle('');
      setResetKey((k) => k + 1);
    } catch (err) {
      setError(err instanceof ValidationError ? err.message : 'Couldn’t save the transfer. Try again.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Panel title="Move money">
      <form onSubmit={submit} className="space-y-4" noValidate key={resetKey}>
        <div className="grid grid-cols-[1fr_auto_1fr] items-end gap-2">
          <Field label="From">
            {(id) => (
              <select id={id} className="field" value={from} onChange={(e) => pick('from', e.target.value as PoolId)}>
                {MOVABLE.map((p) => (
                  <option key={p.id} value={p.id}>{p.name} · {formatINR(balances[p.id])}</option>
                ))}
              </select>
            )}
          </Field>
          <ArrowLeftRight size={18} className="mb-3 text-mute" aria-hidden />
          <Field label="To">
            {(id) => (
              <select id={id} className="field" value={to} onChange={(e) => pick('to', e.target.value as PoolId)}>
                {MOVABLE.map((p) => (
                  <option key={p.id} value={p.id}>{p.name} · {formatINR(balances[p.id])}</option>
                ))}
              </select>
            )}
          </Field>
        </div>
        <MoneyField label="Amount" big value={amount} onChange={(v, ok) => { setAmount(v); setAmountOk(ok); setError(''); }} />
        <div className="grid grid-cols-2 gap-3">
          <Field label="Date">{(id) => <input id={id} type="date" className="field" value={date} onChange={(e) => setDate(e.target.value)} />}</Field>
          <Field label="Title" hint="Optional">{(id) => <input id={id} className="field" autoComplete="off" placeholder="ATM, set aside…" value={title} onChange={(e) => setTitle(e.target.value)} />}</Field>
        </div>
        {error && <p role="alert" className="text-sm text-ruby">{error}</p>}
        <div className="flex justify-end">
          <button type="submit" className="btn-primary" disabled={busy}>Move money</button>
        </div>
      </form>
    </Panel>
  );
}

function AdjustDialog({ pool, tracked, onClose }: { pool: PoolId; tracked: Paise; onClose: () => void }) {
  const repo = useApp((s) => s.repo);
  const today = useToday();
  const [actual, setActual] = useState<Paise | null>(null);
  const [actualOk, setActualOk] = useState(true);
  const [reason, setReason] = useState('');
  const [date, setDate] = useState(today);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const difference = actual === null ? null : reconcileDifference(tracked, actual);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!repo || busy) return;
    if (!actualOk || actual === null) {
      setError('Enter the amount you really have, like 1,250 or 0.');
      return;
    }
    if (!reason.trim()) {
      setError('Say why the balance is being adjusted.');
      return;
    }
    setBusy(true);
    try {
      const { time } = nowParts(Date.now(), deviceTimeZone());
      const saved = await reconcilePool(repo, pool, actual, reason.trim(), date, time);
      toast(saved ? `${POOL_NAME[pool]} adjusted by ${formatINR(saved.amount ?? 0, { showSign: true })}` : `${POOL_NAME[pool]} already matches`);
      onClose();
    } catch (err) {
      setError(err instanceof ValidationError ? err.message : 'Couldn’t save the adjustment. Try again.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal open title={`Match ${POOL_NAME[pool]} to what you have`} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4" noValidate>
        <p className="text-sm text-mute">
          The app currently tracks <span className="money text-ink">{formatINR(tracked)}</span> in {POOL_NAME[pool]}.
        </p>
        <MoneyField label="What you actually have" big autoFocus value={actual} onChange={(v, ok) => { setActual(v); setActualOk(ok); setError(''); }} />
        <p className="rounded-xl bg-elevated px-4 py-3 text-sm" aria-live="polite">
          {difference === null ? 'Enter the real amount to see the difference.' : difference === 0 ? 'No difference. Nothing will be recorded.' : <>This records an adjustment of <span className="money" style={{ color: difference > 0 ? '#35C98A' : '#E16B72' }}>{formatINR(difference, { showSign: true })}</span>.</>}
        </p>
        <Field label="Why does it differ?" hint="Required. It stays with the entry.">
          {(id) => <input id={id} className="field" autoComplete="off" placeholder="Lost a note, bank charge, found cash…" value={reason} onChange={(e) => { setReason(e.target.value); setError(''); }} />}
        </Field>
        <Field label="Date of the adjustment">{(id) => <input id={id} type="date" className="field" value={date} onChange={(e) => setDate(e.target.value)} />}</Field>
        {error && <p role="alert" className="text-sm text-ruby">{error}</p>}
        <div className="flex justify-end gap-2">
          <button type="button" className="btn-quiet" onClick={onClose}>Cancel</button>
          <button type="submit" className="btn-primary" disabled={busy}><Scale size={15} aria-hidden /> Save adjustment</button>
        </div>
      </form>
    </Modal>
  );
}
