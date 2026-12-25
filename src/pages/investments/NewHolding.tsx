import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { INVESTMENT_KINDS, type Investment, type InvestmentKind } from '../../domain/types';
import { ValidationError } from '../../domain/validate';
import { useApp } from '../../state';
import { Field } from '../../ui/kit';
import { Modal } from '../../ui/Modal';
import { toast } from '../../ui/Toast';

/** Creates a plain holding (stock, fund, SIP). IPO applications are handled on the IPOs page. */
export function NewHolding({ open, initialKind, onClose }: { open: boolean; initialKind: InvestmentKind; onClose: () => void }) {
  return open ? <Form initialKind={initialKind} onClose={onClose} /> : <Modal open={false} title="" onClose={onClose}>{null}</Modal>;
}

function Form({ initialKind, onClose }: { initialKind: InvestmentKind; onClose: () => void }) {
  const repo = useApp((s) => s.repo);
  const navigate = useNavigate();
  const [kind, setKind] = useState<InvestmentKind>(initialKind);
  const [name, setName] = useState('');
  const [symbol, setSymbol] = useState('');
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!repo || busy) return;
    if (!name.trim()) return setError('Give the holding a name.');
    setBusy(true);
    setError('');
    try {
      const created = await repo.createRecord<Investment>('investments', {
        kind,
        name: name.trim(),
        symbol: symbol.trim() || undefined,
        note: note.trim() || undefined,
      });
      toast('Holding added');
      onClose();
      navigate(`/investments/${created.id}`);
    } catch (err) {
      setError(err instanceof ValidationError ? err.message : 'Couldn’t save. Try again.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal open title="New holding" onClose={onClose}>
      <form onSubmit={submit} className="space-y-4" noValidate>
        <Field label="Name">{(id) => <input id={id} className="field" autoFocus autoComplete="off" placeholder="Company or fund name" value={name} onChange={(e) => setName(e.target.value)} />}</Field>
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
        <Field label="Note (optional)">{(id) => <input id={id} className="field" autoComplete="off" value={note} onChange={(e) => setNote(e.target.value)} />}</Field>
        {error && <p role="alert" className="text-sm text-ruby">{error}</p>}
        <div className="flex justify-end gap-2">
          <button type="button" className="btn-quiet" onClick={onClose}>Cancel</button>
          <button type="submit" className="btn-primary" disabled={busy}>Add holding</button>
        </div>
      </form>
    </Modal>
  );
}
