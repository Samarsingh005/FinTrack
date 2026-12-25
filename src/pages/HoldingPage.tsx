import { ArrowLeft, Pencil, Plus, Trash2 } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { dateLabel } from '../domain/dates';
import { formatScaled, parseScaled, summarizeHolding, tradesOf } from '../domain/investments';
import { formatINR } from '../domain/money';
import { exclusionReason } from '../domain/ledger';
import type { Investment, RecurringTemplate, Transaction, Valuation } from '../domain/types';
import { useBooks, useToday } from '../hooks/useBooks';
import { useApp } from '../state';
import { ConfirmDialog, EmptyState, Field, MoneyField, PageHeader, Panel, Stat } from '../ui/kit';
import { Modal } from '../ui/Modal';
import { toast } from '../ui/Toast';
import { formatBps, formatPrice } from './investments/calc';
import { TradeForm } from './investments/TradeForm';

type Dialog = { kind: 'buy' } | { kind: 'sell' } | { kind: 'edit'; tx: Transaction } | { kind: 'allot' } | { kind: 'sip' } | null;

export function HoldingPage() {
  const { id = '' } = useParams();
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const books = useBooks();
  const repo = useApp((s) => s.repo);
  const today = useToday();
  const [dialog, setDialog] = useState<Dialog>(null);
  const [removing, setRemoving] = useState<Transaction | null>(null);

  const investment = books.investmentById.get(id);
  const summary = useMemo(() => (investment ? summarizeHolding(investment, books.visible, books.valuations) : null), [investment, books.visible, books.valuations]);

  // The detail card sends investment trades here with ?edit=<id>.
  const editId = params.get('edit');
  useEffect(() => {
    if (!editId || books.loading) return;
    const tx = books.visible.find((t) => t.id === editId);
    if (tx) setDialog({ kind: 'edit', tx });
    setParams((p) => { p.delete('edit'); return p; }, { replace: true });
  }, [editId, books.loading, books.visible, setParams]);

  if (books.loading) return <div className="h-64" aria-busy="true" />;
  if (!investment || !summary) return <EmptyState action={<Link to="/investments" className="btn-quiet">Back to investments</Link>}>This holding doesn’t exist.</EmptyState>;

  const all = books.visible.filter((t) => t.investmentId === id).sort((a, b) => `${b.date}${b.time}`.localeCompare(`${a.date}${a.time}`));
  const counted = tradesOf(books.visible, id);
  const prices = books.valuations.filter((v) => v.investmentId === id).sort((a, b) => b.date.localeCompare(a.date));
  const isIpo = investment.kind === 'ipo';
  const ipoRecord = books.ipos.find((i) => i.investmentId === id);

  async function remove(tx: Transaction) {
    if (!repo) return;
    await repo.deleteTransaction(tx.id);
    setRemoving(null);
    toast('Deleted', { label: 'Undo', run: () => void repo.restoreTransaction(tx.id) });
  }

  return (
    <div className="space-y-8">
      <Link to="/investments" className="inline-flex items-center gap-1.5 text-sm text-mute hover:text-ink"><ArrowLeft size={15} aria-hidden /> Investments</Link>
      <PageHeader
        title={investment.name}
        subtitle={`${investment.kind === 'mutual_fund' ? 'Mutual fund' : investment.kind === 'sip' ? 'SIP' : investment.kind === 'ipo' ? 'IPO' : investment.kind === 'stock' ? 'Stock' : 'Other'}${investment.symbol ? ` · ${investment.symbol}` : ''}${investment.closed ? ' · closed' : ''}`}
        actions={
          <>
            {!isIpo && <button type="button" className="btn-primary" onClick={() => setDialog({ kind: 'buy' })}><Plus size={16} aria-hidden /> Buy</button>}
            {summary.units > 0 && !isIpo && <button type="button" className="btn-quiet" onClick={() => setDialog({ kind: 'sell' })}>Sell</button>}
            {isIpo && ipoRecord && <Link to="/ipo" className="btn-blue">Open in IPOs</Link>}
            <button type="button" className="btn-quiet" onClick={() => repo && void repo.saveRecord<Investment>('investments', id, { closed: !investment.closed })}>{investment.closed ? 'Reopen' : 'Close'}</button>
          </>
        }
      />

      {isIpo && <p className="rounded-xl bg-brand/10 px-4 py-3 text-sm">This holding came from an IPO allotment. Sales, charges and profit are recorded on the IPOs page.</p>}

      <dl className="grid grid-cols-2 gap-x-6 gap-y-5 sm:grid-cols-3 lg:grid-cols-6">
        <Stat label="Units held" value={formatScaled(summary.units) || '0'} />
        <Stat label="Average cost" value={summary.units ? formatPrice(summary.averageCost) : '—'} />
        <Stat label="Value now" value={summary.value} tone="#1272B8" hint={summary.quote.source === 'valuation' ? `Your price from ${dateLabel(summary.quote.date as string)}` : summary.quote.source === 'trade' ? 'Last traded price' : 'No price yet'} />
        <Stat label="Unrealised" value={summary.unrealised} tone={summary.unrealised < 0 ? '#D94B4B' : '#10A875'} hint={`${formatBps(summary.unrealisedBps)} · not income`} />
        <Stat label="Realised" value={summary.realised} tone={summary.realised < 0 ? '#D94B4B' : '#10A875'} hint="After selling charges" />
        <Stat label="Charges paid" value={summary.charges} />
      </dl>
      {summary.oversold && <p role="alert" className="rounded-xl bg-ruby/10 px-4 py-3 text-sm text-ruby">A sale is for more units than were held on its date, so it is counted as selling everything. Check the dates and units.</p>}

      <div className="grid gap-6 lg:grid-cols-2">
        <Panel title="Price">
          <PriceForm investmentId={id} today={today} />
          {prices.length === 0 ? <p className="mt-4 text-sm text-mute">No prices entered. Until you add one, the last price you traded at is used.</p> : (
            <ul className="mt-4 divide-y divide-hairline text-sm">
              {prices.slice(0, 8).map((v) => (
                <li key={v.id} className="flex items-center justify-between gap-3 py-2">
                  <span>{dateLabel(v.date)}</span>
                  <span className="money">{formatPrice(v.price)}</span>
                  <button type="button" aria-label={`Remove the price from ${dateLabel(v.date)}`} className="text-mute hover:text-ruby" onClick={() => repo && void repo.removeRecord('valuations', v.id)}><Trash2 size={15} /></button>
                </li>
              ))}
            </ul>
          )}
        </Panel>

        <div className="space-y-6">
          {(investment.kind === 'sip' || investment.kind === 'mutual_fund') && (
            <Panel title="Monthly SIP">
              <p className="text-sm text-mute">Set a monthly amount and it appears under Repeating each month, ready to confirm with the units you received.</p>
              <div className="mt-3 flex flex-wrap gap-2">
                <button type="button" className="btn-quiet" onClick={() => setDialog({ kind: 'sip' })}>Set up a monthly SIP</button>
                <button type="button" className="btn-quiet" onClick={() => navigate('/recurring')}>Open Repeating</button>
              </div>
            </Panel>
          )}
        </div>
      </div>

      <section aria-labelledby="trades">
        <h2 id="trades" className="mb-3 font-display text-xl">Purchases and sales</h2>
        {all.length === 0 ? <EmptyState action={<button type="button" className="btn-quiet" onClick={() => setDialog({ kind: 'buy' })}>Add the first purchase</button>}>Nothing bought yet.</EmptyState> : (
          <ul className="panel divide-y divide-hairline">
            {all.map((t) => {
              const reason = exclusionReason(t);
              const sale = t.type === 'investment_redemption';
              return (
                <li key={t.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 text-sm">
                  <span className="w-24 text-mute">{dateLabel(t.date)}</span>
                  <span className="min-w-0 flex-1">{sale ? 'Sold' : 'Bought'} {t.units ? `${formatScaled(t.units)} units` : ''}{reason ? <span className="ml-2 text-xs text-mute">{reason}</span> : null}</span>
                  <span className="money" style={{ color: sale ? '#10A875' : '#1272B8' }}>{sale ? '+' : ''}{formatINR(t.amount ?? 0)}</span>
                  {t.status === 'posted' && (
                    <span className="flex gap-1">
                      <button type="button" aria-label="Edit this trade" className="rounded-lg p-2 text-mute hover:text-ink" onClick={() => setDialog({ kind: 'edit', tx: t })}><Pencil size={15} /></button>
                      <button type="button" aria-label="Delete this trade" className="rounded-lg p-2 text-mute hover:text-ruby" onClick={() => setRemoving(t)}><Trash2 size={15} /></button>
                    </span>
                  )}
                </li>
              );
            })}
          </ul>
        )}
        {counted.length > 0 && <p className="mt-2 text-xs text-mute">Cost is the average of everything bought, so a back-dated purchase corrects later sales automatically.</p>}
      </section>

      {dialog?.kind === 'buy' && <TradeForm mode="buy" investment={investment} txs={books.visible} onClose={() => setDialog(null)} />}
      {dialog?.kind === 'sell' && <TradeForm mode="sell" investment={investment} txs={books.visible} onClose={() => setDialog(null)} />}
      {dialog?.kind === 'edit' && <TradeForm mode={dialog.tx.type === 'investment_redemption' ? 'sell' : 'buy'} investment={investment} txs={books.visible} editing={dialog.tx} onClose={() => setDialog(null)} />}
      {dialog?.kind === 'sip' && <SipDialog investmentId={id} name={investment.name} today={today} onClose={() => setDialog(null)} />}
      <ConfirmDialog open={removing !== null} danger title="Delete this entry?" body="It stops counting right away. You can undo it for a few seconds, or restore it from Recently deleted for 30 days." confirmLabel="Delete" onConfirm={() => (removing ? remove(removing) : undefined)} onClose={() => setRemoving(null)} />
    </div>
  );
}

function PriceForm({ investmentId, today }: { investmentId: string; today: string }) {
  const repo = useApp((s) => s.repo);
  const [date, setDate] = useState(today);
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  const price = parseScaled(text);
  return (
    <form
      className="grid grid-cols-[1fr_1fr_auto] items-end gap-2"
      onSubmit={async (e) => {
        e.preventDefault();
        if (!repo) return;
        if (price === null || price <= 0) return setError('Enter the price per unit, like 1234.50.');
        await repo.saveRecord<Valuation>('valuations', `val_${investmentId}_${date}`, { investmentId, date, price });
        setText('');
        setError('');
        toast('Price saved');
      }}
    >
      <Field label="Date" error={undefined}>{(id) => <input id={id} type="date" className="field" value={date} onChange={(e) => setDate(e.target.value)} />}</Field>
      <Field label="Price per unit (₹)" error={error}>{(id) => <input id={id} className="field money" inputMode="decimal" placeholder="0" value={text} onChange={(e) => { setText(e.target.value); setError(''); }} />}</Field>
      <button type="submit" className="btn-quiet mb-0.5">Save</button>
    </form>
  );
}

function SipDialog({ investmentId, name, today, onClose }: { investmentId: string; name: string; today: string; onClose: () => void }) {
  const repo = useApp((s) => s.repo);
  const [amount, setAmount] = useState<number | null>(null);
  const [date, setDate] = useState(today);
  const [error, setError] = useState('');
  return (
    <Modal open title="Monthly SIP" onClose={onClose}>
      <form
        className="space-y-4"
        onSubmit={async (e) => {
          e.preventDefault();
          if (!repo) return;
          if (!amount) return setError('Enter the monthly amount.');
          await repo.createRecord<RecurringTemplate>('recurring', { flow: 'investment', title: `${name} SIP`, amount, frequency: 'monthly', nextDue: date, anchorDay: Number(date.slice(8, 10)), investmentId, status: 'active' });
          toast('SIP added. Confirm each month under Repeating.');
          onClose();
        }}
      >
        <MoneyField label="Amount each month" value={amount} error={error} onChange={(v) => { setAmount(v); setError(''); }} autoFocus />
        <Field label="First date">{(id) => <input id={id} type="date" className="field" value={date} onChange={(e) => setDate(e.target.value)} />}</Field>
        <div className="flex justify-end gap-2"><button type="button" className="btn-quiet" onClick={onClose}>Cancel</button><button type="submit" className="btn-primary">Set up SIP</button></div>
      </form>
    </Modal>
  );
}

