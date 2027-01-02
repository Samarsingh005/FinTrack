import { useState, type FormEvent } from 'react';
import { createTrip, editTrip } from '../data/tripActions';
import { addDays, localDateOf, deviceTimeZone } from '../domain/dates';
import { paiseToInput, parseRupees } from '../domain/money';
import type { Trip } from '../domain/types';
import { ValidationError } from '../domain/validate';
import { useApp } from '../state';
import { Field } from './kit';
import { Modal } from './Modal';
import { toast } from './Toast';

const EMOJIS = ['✈️', '🏖️', '⛰️', '🏕️', '🚗', '🎉', '🎂', '🍽️', '🛍️', '🏠'];

interface Props {
  open: boolean;
  onClose: () => void;
  /** Present when editing. */
  trip?: Trip;
  /** Called with the saved trip, so a caller can use it straight away. */
  onSaved?: (trip: Trip) => void;
}

/** Create or edit a trip or event. */
export function TripForm({ open, onClose, trip, onSaved }: Props) {
  return (
    <Modal open={open} title={trip ? 'Edit trip' : 'New trip or event'} onClose={onClose}>
      {open && <Body trip={trip} onClose={onClose} onSaved={onSaved} />}
    </Modal>
  );
}

function Body({ trip, onClose, onSaved }: Omit<Props, 'open'>) {
  const repo = useApp((s) => s.repo);
  const today = localDateOf(Date.now(), deviceTimeZone());
  const [name, setName] = useState(trip?.name ?? '');
  const [emoji, setEmoji] = useState(trip?.emoji ?? '✈️');
  const [start, setStart] = useState(trip?.startDate ?? today);
  const [end, setEnd] = useState(trip?.endDate ?? addDays(today, 2));
  const [budget, setBudget] = useState(trip?.budget ? paiseToInput(trip.budget) : '');
  const [notes, setNotes] = useState(trip?.notes ?? '');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!repo) return;
    const parsed = budget.trim() ? parseRupees(budget) : null;
    if (budget.trim() && parsed === null) return setErrors({ budget: 'Enter an amount like 5000 or leave it empty.' });
    setBusy(true);
    try {
      const input = { name, startDate: start, endDate: end, emoji, budget: parsed, notes };
      const saved = trip ? await editTrip(repo, trip.id, input) : await createTrip(repo, input);
      toast(trip ? 'Trip saved' : 'Trip created');
      onSaved?.(saved);
      onClose();
    } catch (err) {
      if (err instanceof ValidationError) setErrors(Object.fromEntries(err.issues.map((i) => [String(i.field), i.message])));
      else setErrors({ form: 'Couldn’t save. Try again.' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={(e) => void submit(e)} className="space-y-4" noValidate>
      <div className="flex flex-wrap gap-1.5" role="group" aria-label="Pick an emoji">
        {EMOJIS.map((e) => (
          <button key={e} type="button" className="sticker text-lg" aria-pressed={emoji === e} aria-label={`Emoji ${e}`} onClick={() => setEmoji(e)}>
            {e}
          </button>
        ))}
      </div>
      <Field label="Name" error={errors.name}>
        {(id) => <input id={id} className="field" autoComplete="off" placeholder="Goa with friends" value={name} onChange={(e) => setName(e.target.value)} />}
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Starts" error={errors.startDate}>
          {(id) => <input id={id} className="field" type="date" value={start} onChange={(e) => setStart(e.target.value)} />}
        </Field>
        <Field label="Ends" error={errors.endDate}>
          {(id) => <input id={id} className="field" type="date" value={end} onChange={(e) => setEnd(e.target.value)} />}
        </Field>
      </div>
      <Field label="Budget for the trip (optional)" error={errors.budget} hint="Only used to show how much is left.">
        {(id) => <input id={id} className="field money" inputMode="decimal" autoComplete="off" placeholder="0" value={budget} onChange={(e) => setBudget(e.target.value)} />}
      </Field>
      <Field label="Notes (optional)">
        {(id) => <textarea id={id} className="field min-h-20" value={notes} onChange={(e) => setNotes(e.target.value)} />}
      </Field>
      {errors.form && <p role="alert" className="text-sm text-ruby">{errors.form}</p>}
      <div className="flex justify-end gap-2">
        <button type="button" className="btn-quiet" onClick={onClose}>Cancel</button>
        <button type="submit" className="btn-primary" disabled={busy}>{trip ? 'Save trip' : 'Create trip'}</button>
      </div>
    </form>
  );
}
