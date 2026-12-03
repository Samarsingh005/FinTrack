import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { deviceTimeZone } from '../../domain/dates';
import { nowParts } from '../../data/actions';
import type { Paise } from '../../domain/money';
import { INVESTMENT_KINDS, type Investment, type InvestmentKind } from '../../domain/types';
import { ValidationError } from '../../domain/validate';
import { useApp } from '../../state';
import { Field, MoneyField } from '../../ui/kit';
import { Modal } from '../../ui/Modal';
import { toast } from '../../ui/Toast';

/** Creates a holding. Choosing "IPO" asks for the application instead: the money is reserved until the allotment is known. */
export function NewHolding({ open, initialKind, onClose }: { open: boolean; initialKind: InvestmentKind; onClose: () => void }) {
  return open ? <Form initialKind={initialKind} onClose={onClose} /> : <Modal open={false} title="" onClose={onClose}>{null}</Modal>;
}

function Form({ initialKind, onClose }: { initialKind: InvestmentKind; onClose: () => void }) {
  const repo = useApp((s) => s.repo);
  const navigate = useNavigate();
  const tz = deviceTimeZone();
  const now = nowParts(Date.now(), tz);
  const [kind, setKind] = useState<InvestmentKind>(initialKind);
  const [name, setName] = useState('');
  const [symbol, setSymbol] = useState('');
  const [note, setNote] = useState('');
  const [amount, setAmount] = useState<Paise | null>(null);
  const [amountOk, setAmountOk] = useState(true);
  const [date, setDate] = useState(now.date);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const ipo = kind === 'ipo';

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!repo || busy) return;
    if (!name.trim()) return setError('Give the holding a name.');
    if (ipo && (!amountOk || amount === null || amount <= 0)) return setError('Enter the amount you applied for.');
    setBusy(true);
    setError('');
    let created: Investment | null = null;
    try {
      created = await repo.createRecord<Investment>('investments', {
        kind,
        name: name.trim(),
        symbol: symbol.trim() || undefined,
        note: note.trim() || undefined,
        ipo: ipo ? { appliedAmount: amount as Paise, appliedDate: date, status: 'applied' } : undefined,
      });
      if (ipo) {
        await repo.addTransaction({
          type: 'investment_contribution',
          title: `${name.trim()} application`,
          amount,
          date,
          time: now.time,
          pool: 'bank',
          investmentId: created.id,
          status: 'reserved',
          fundingSource: 'current_salary',
          detail: { appliedAmount: amount as Paise },
        });
      }
      toast(ipo ? 'Application saved. The money is reserved until you know the allotment.' : 'Holding added');
      onClose();
      navigate(`/investments/${created.id}`);
    } catch (err) {
      if (created && ipo) await repo.removeRecord('investments', created.id).catch(() => undefined);
      setError(err instanceof ValidationError ? err.message : 'Couldn’t save. Try again.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal open title={ipo ? 'Apply for an IPO' : 'New holding'} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4" noValidate>
        <Field label="Name">{(id) => <input id={id} className="field" autoFocus autoComplete="off" placeholder={ipo ? 'Company IPO' : 'Company or fund name'} value={name} onChange={(e) => setName(e.target.value)} />}</Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Kind">
            {(id) => (
              <select id={id} className="field" value={kind} onChange={(e) => setKind(e.target.value as InvestmentKind)}>
                {INVESTMENT_KINDS.map((k) => (
                  <option key={k.id} value={k.id}>{k.name}</option>
                ))}
              </select>
            )}
          </Field>
          <Field label="Symbol (optional)">{(id) => <input id={id} className="field" autoComplete="off" value={symbol} onChange={(e) => setSymbol(e.target.value)} />}</Field>
        </div>
        {ipo && (
          <>
            <div className="grid grid-cols-2 gap-3">
              <MoneyField label="Amount applied for" value={amount} onChange={(v, ok) => { setAmount(v); setAmountOk(ok); setError(''); }} />
              <Field label="Applied on">{(id) => <input id={id} type="date" className="field" value={date} onChange={(e) => setDate(e.target.value)} />}</Field>
            </div>
            <p className="rounded-xl bg-elevated px-3 py-2 text-xs text-mute">The money is held back in Bank for a few days. If you are allotted shares it becomes an investment; if not, it is released.</p>
          </>
        )}
        <Field label="Note (optional)">{(id) => <input id={id} className="field" autoComplete="off" value={note} onChange={(e) => setNote(e.target.value)} />}</Field>
        {error && <p role="alert" className="text-sm text-ruby">{error}</p>}
        <div className="flex justify-end gap-2">
          <button type="button" className="btn-quiet" onClick={onClose}>Cancel</button>
          <button type="submit" className="btn-primary" disabled={busy}>{ipo ? 'Save application' : 'Add holding'}</button>
        </div>
      </form>
    </Modal>
  );
}
