import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { isValidDate } from '../domain/dates';
import { paiseToInput, parseRupees } from '../domain/money';
import { POOLS, type PoolId } from '../domain/types';
import { ValidationError } from '../domain/validate';
import { useBooks } from '../hooks/useBooks';
import { useApp } from '../state';
import { POOL_NAME } from './look';

/**
 * Where each pool stood on the day tracking starts. Every later figure is calculated from these,
 * so this is the one place to set your real starting position.
 */
export function OpeningBalances() {
  const repo = useApp((s) => s.repo);
  const books = useBooks();

  const openings = useMemo(() => {
    const map = new Map<PoolId, { id: string; amount: number | null }>();
    for (const t of books.visible) if (t.type === 'opening' && t.pool) map.set(t.pool, { id: t.id, amount: t.amount });
    return map;
  }, [books.visible]);

  const [values, setValues] = useState<Record<PoolId, string>>({ bank: '', cash: '', savings: '', investments: '' });
  const [previous, setPrevious] = useState('');
  const [start, setStart] = useState('');
  const [message, setMessage] = useState<{ text: string; ok: boolean } | null>(null);
  const [busy, setBusy] = useState(false);

  // Load the saved figures into the form whenever they change underneath it (e.g. after a sync).
  const signature = JSON.stringify([...openings.entries()]) + JSON.stringify(books.settings);
  useEffect(() => {
    setValues({
      bank: paiseToInput(openings.get('bank')?.amount),
      cash: paiseToInput(openings.get('cash')?.amount),
      savings: paiseToInput(openings.get('savings')?.amount),
      investments: paiseToInput(openings.get('investments')?.amount),
    });
    setPrevious(paiseToInput(books.settings?.openingPreviousSavings ?? 0));
    setStart(books.settings?.trackingStart ?? '');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signature]);

  async function save(e: FormEvent) {
    e.preventDefault();
    if (!repo || busy) return;
    if (!isValidDate(start)) return setMessage({ text: 'Pick the date tracking starts.', ok: false });

    const parsed = new Map<PoolId, number>();
    for (const p of POOLS) {
      const text = values[p.id].trim();
      const amount = text === '' ? 0 : parseRupees(text);
      if (amount === null || amount < 0) return setMessage({ text: `Enter ${POOL_NAME[p.id]} as an amount like 25000 or 1250.50.`, ok: false });
      parsed.set(p.id, amount);
    }
    const prevText = previous.trim();
    const prevAmount = prevText === '' ? 0 : parseRupees(prevText);
    if (prevAmount === null || prevAmount < 0) return setMessage({ text: 'Enter previous savings as an amount like 40000.', ok: false });

    setBusy(true);
    try {
      for (const p of POOLS) {
        const existing = openings.get(p.id);
        const amount = parsed.get(p.id)!;
        if (existing) await repo.updateTransaction(existing.id, { amount, date: start, status: 'posted' });
        else await repo.addTransaction({ type: 'opening', title: `Opening balance · ${POOL_NAME[p.id]}`, amount, date: start, time: '00:00', pool: p.id });
      }
      await repo.updateSettings({ trackingStart: start, openingPreviousSavings: prevAmount });
      setMessage({ text: 'Saved. Everything is recalculated from these figures.', ok: true });
    } catch (err) {
      setMessage({ text: err instanceof ValidationError ? err.message : 'Couldn’t save. Try again.', ok: false });
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={save} className="space-y-4" noValidate>
      <p className="text-sm text-mute">
        What each pool held on the day you start tracking. These are your starting figures; everything after is calculated from them.
      </p>
      <div className="grid grid-cols-2 gap-3">
        {POOLS.map((p) => (
          <label key={p.id} className="block">
            <span className="mb-1.5 block text-sm text-mute">{POOL_NAME[p.id]}</span>
            <input
              className="field money"
              inputMode="decimal"
              autoComplete="off"
              value={values[p.id]}
              onChange={(e) => {
                setValues({ ...values, [p.id]: e.target.value });
                setMessage(null);
              }}
            />
          </label>
        ))}
      </div>
      <div className="grid grid-cols-2 gap-3">
        <label className="block">
          <span className="mb-1.5 block text-sm text-mute">Previous savings (part of Bank)</span>
          <input className="field money" inputMode="decimal" autoComplete="off" value={previous} onChange={(e) => (setPrevious(e.target.value), setMessage(null))} />
        </label>
        <label className="block">
          <span className="mb-1.5 block text-sm text-mute">Tracking starts on</span>
          <input className="field" type="date" value={start} onChange={(e) => (setStart(e.target.value), setMessage(null))} />
        </label>
      </div>
      {message && (
        <p role={message.ok ? 'status' : 'alert'} className={`text-sm ${message.ok ? 'text-emerald' : 'text-ruby'}`}>
          {message.text}
        </p>
      )}
      <button type="submit" className="btn-primary" disabled={busy}>
        Save opening balances
      </button>
    </form>
  );
}
