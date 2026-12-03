import { useState, type FormEvent } from 'react';
import { nowParts, recordRefund } from '../data/actions';
import { deviceTimeZone, dateLabel } from '../domain/dates';
import { primaryPool } from '../domain/ledger';
import { formatINR, type Paise } from '../domain/money';
import { refundableAmount, refundedAmount } from '../domain/refunds';
import type { Transaction } from '../domain/types';
import { ValidationError } from '../domain/validate';
import { useBooks, useToday } from '../hooks/useBooks';
import { suggestedRefund } from '../pages/phase3/helpers';
import { useApp } from '../state';
import { useUi } from '../state/ui';
import { Field, MoneyField } from './kit';
import { cardTitle, POOL_NAME } from './look';
import { Modal } from './Modal';
import { toast } from './Toast';

/** Rendered once in the shell. Opens when a screen calls `useUi().openRefund(expenseId)`. */
export function RefundHost() {
  const id = useUi((s) => s.refundExpenseId);
  const close = useUi((s) => s.closeRefund);
  const books = useBooks();
  const expense = id ? books.txs.find((t) => t.id === id) : undefined;
  return (
    <Modal open={Boolean(id && expense)} title="Refund an expense" onClose={close}>
      {expense && <RefundForm key={expense.id} expense={expense} onClose={close} />}
    </Modal>
  );
}

function RefundForm({ expense, onClose }: { expense: Transaction; onClose: () => void }) {
  const books = useBooks();
  const repo = useApp((s) => s.repo);
  const today = useToday();
  const refunded = refundedAmount(expense.id, books.visible);
  const remaining = refundableAmount(expense, books.visible);
  const [amount, setAmount] = useState<Paise | null>(suggestedRefund(remaining));
  const [amountOk, setAmountOk] = useState(true);
  const [date, setDate] = useState(today);
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const category = expense.categoryId ? books.categoryById.get(expense.categoryId) : undefined;
  const credit = expense.paymentMethod === 'credit_card';
  const debt = credit ? (books.liabilityById.get(expense.liabilityId ?? 'credit_card')?.name ?? 'Credit card') : undefined;
  const destination = credit ? `back against your ${(debt ?? 'credit card').toLowerCase()} balance` : `into ${POOL_NAME[primaryPool(expense)]}`;

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!repo || busy) return;
    if (!amountOk || amount === null) {
      setError('Enter the amount that came back, like 500 or 99.50.');
      return;
    }
    setBusy(true);
    try {
      const { time } = nowParts(Date.now(), deviceTimeZone());
      await recordRefund(repo, expense.id, amount, date, time, note.trim() ? { description: note.trim() } : {});
      toast('Refund recorded');
      onClose();
    } catch (err) {
      setError(err instanceof ValidationError ? err.message : 'Couldn’t record the refund. Try again.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-4" noValidate>
      <div className="rounded-xl bg-elevated p-4 text-sm">
        <p className="font-semibold">{cardTitle(expense, category)}</p>
        <p className="mt-0.5 text-mute">{dateLabel(expense.date)}{category ? ` · ${category.name}` : ''}</p>
        <dl className="mt-3 grid grid-cols-3 gap-3">
          <div>
            <dt className="text-xs text-mute">Spent</dt>
            <dd className="money text-lg">{formatINR(expense.amount ?? 0)}</dd>
          </div>
          <div>
            <dt className="text-xs text-mute">Refunded</dt>
            <dd className="money text-lg">{formatINR(refunded)}</dd>
          </div>
          <div>
            <dt className="text-xs text-mute">Can still be refunded</dt>
            <dd className="money text-lg text-emerald">{formatINR(remaining)}</dd>
          </div>
        </dl>
      </div>

      <MoneyField label="Amount that came back" big autoFocus value={amount} hint="A part of the amount is fine." onChange={(v, ok) => { setAmount(v); setAmountOk(ok); setError(''); }} />

      <Field label="Date">{(id) => <input id={id} type="date" className="field" value={date} onChange={(e) => setDate(e.target.value)} />}</Field>
      <Field label="Note" hint="Optional, for example the reason.">{(id) => <input id={id} className="field" autoComplete="off" value={note} onChange={(e) => setNote(e.target.value)} />}</Field>

      <p className="text-xs text-mute">The money goes {destination}, and the spending in {category?.name ?? 'this category'} goes down by the same amount.</p>

      {error && <p role="alert" className="text-sm text-ruby">{error}</p>}

      <div className="flex justify-end gap-2">
        <button type="button" className="btn-quiet" onClick={onClose}>Cancel</button>
        <button type="submit" className="btn-primary" disabled={busy || remaining === 0}>Refund</button>
      </div>
    </form>
  );
}
