import { Copy, Pencil, RotateCw, Trash2, Undo2 } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { describeChanges } from '../domain/changes';
import { dateLabel, deviceTimeZone, localDateOf, localTimeOf, weekdayShort } from '../domain/dates';
import { exclusionReason } from '../domain/ledger';
import { formatINR } from '../domain/money';
import { refundableAmount, refundedAmount } from '../domain/refunds';
import { makeDuplicateDraft } from '../domain/transactions';
import { FUNDING_SOURCES, PAYMENT_METHODS, REFLECTIONS, type HistoryEntry, type Transaction } from '../domain/types';
import { formatScaled } from '../domain/investments';
import { useBooks } from '../hooks/useBooks';
import { useApp } from '../state';
import { useUi } from '../state/ui';
import { ConfirmDialog, useAttachmentUrl } from './kit';
import { cardSubtitle, cardTitle, iconFor, POOL_NAME, TYPE_LOOK } from './look';
import { toast } from './Toast';

/** React 18's types don't know `inert`; it keeps the hidden side of the card out of reach of keyboard and screen readers. */
const inertWhen = (on: boolean): Record<string, string> => (on ? { inert: '' } : {});

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[7.5rem_1fr] gap-3 py-2 text-sm">
      <dt className="text-mute">{label}</dt>
      <dd className="min-w-0 break-words">{children}</dd>
    </div>
  );
}

const when = (at: number, tz: string): string => `${dateLabel(localDateOf(at, tz))}, ${localTimeOf(at, tz)}`;

export function TxDetailHost() {
  const id = useUi((s) => s.detailId);
  const close = useUi((s) => s.closeDetail);
  const books = useBooks();
  const tx = id ? books.txs.find((t) => t.id === id) : undefined;
  return <FlipDialog key={id ?? 'none'} tx={tx} open={Boolean(id && tx)} onClose={close} />;
}

function FlipDialog({ tx, open, onClose }: { tx: Transaction | undefined; open: boolean; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const books = useBooks();
  const repo = useApp((s) => s.repo);
  const openForm = useUi((s) => s.openForm);
  const openRefund = useUi((s) => s.openRefund);
  const tz = deviceTimeZone();
  const [flipped, setFlipped] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const photo = useAttachmentUrl(tx?.imageRef);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);

  useEffect(() => {
    if (!tx || !repo) return;
    let live = true;
    void repo.historyOf(tx.id).then((h) => live && setHistory(h));
    return () => {
      live = false;
    };
  }, [tx?.id, tx?.updatedAt, repo]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!tx) return <dialog ref={ref} className="flip" aria-label="Details" />;

  const category = tx.categoryId ? books.categoryById.get(tx.categoryId) : undefined;
  const look = TYPE_LOOK[tx.type];
  const Icon = iconFor(category?.icon);
  const tint = category?.color ?? look.color;
  const reason = exclusionReason(tx);
  const deleted = Boolean(tx.deletedAt);
  const method = PAYMENT_METHODS.find((m) => m.id === tx.paymentMethod)?.name;
  const funding = FUNDING_SOURCES.find((f) => f.id === tx.fundingSource)?.name;
  const reflection = REFLECTIONS.find((r) => r.id === tx.reflection);
  const liability = tx.liabilityId ? (books.liabilityById.get(tx.liabilityId)?.name ?? tx.liabilityId) : undefined;
  const investment = tx.investmentId ? books.investmentById.get(tx.investmentId)?.name : undefined;
  const linked = tx.linkedId ? books.txs.find((t) => t.id === tx.linkedId) : undefined;
  const refunded = tx.type === 'expense' ? refundedAmount(tx.id, books.visible) : 0;
  const canRefund = tx.type === 'expense' && !deleted && refundableAmount(tx, books.visible) > 0;
  const splits = tx.splits?.map((s) => `${books.categoryById.get(s.categoryId)?.name ?? 'Uncategorised'} ${formatINR(s.amount)}`).join(' · ');

  const backRows: [string, ReactNode][] = [];
  if (tx.description) backRows.push(['Description', tx.description]);
  if (tx.notes) backRows.push(['Notes', tx.notes]);
  if (splits) backRows.push(['Split', splits]);
  if (method) backRows.push(['Paid with', method]);
  if (funding) backRows.push(['Funded from', funding]);
  if (tx.pool) backRows.push([tx.type === 'transfer' ? 'From' : 'Pool', POOL_NAME[tx.pool]]);
  if (tx.toPool) backRows.push(['To', POOL_NAME[tx.toPool]]);
  if (liability) backRows.push(['Debt', liability]);
  if (tx.incomeSource) backRows.push(['Source', tx.incomeSource]);
  if (tx.salaryMonth) backRows.push(['Salary for', tx.salaryMonth]);
  if (investment) backRows.push(['Holding', investment]);
  if (tx.units) backRows.push(['Units', formatScaled(tx.units)]);
  if (tx.detail?.charges) backRows.push(['Selling charges', formatINR(tx.detail.charges)]);
  if (tx.detail?.costBasis !== undefined && tx.type === 'investment_redemption') backRows.push(['Cost of units sold', formatINR(tx.detail.costBasis)]);
  if (tx.detail?.estimated) backRows.push(['Planned cost', formatINR(tx.detail.estimated)]);
  if (tx.detail?.appliedAmount && tx.type === 'investment_contribution') backRows.push(['Applied amount', formatINR(tx.detail.appliedAmount)]);
  if (refunded > 0) backRows.push(['Refunded', formatINR(refunded)]);
  if (linked) backRows.push(['Refund of', linked.title || 'an expense']);
  if (reflection) backRows.push(['Looking back', `${reflection.name} · ${reflection.hint}`]);
  if (tx.recurringId) backRows.push(['From', 'a repeating entry']);
  backRows.push(['Added', when(tx.createdAt, tz)]);
  if (tx.updatedAt > tx.createdAt + 1000) backRows.push(['Last edited', when(tx.updatedAt, tz)]);

  const finish = () => {
    setFlipped(false);
    onClose();
  };

  async function remove() {
    if (!repo) return;
    await repo.deleteTransaction(tx!.id);
    setConfirm(false);
    finish();
    toast('Deleted. It stays in Recently deleted for 30 days.', { label: 'Undo', run: () => void repo.restoreTransaction(tx!.id) });
  }

  const front = (
    <div className="flip-face flex flex-col gap-5 p-6" aria-hidden={flipped} {...inertWhen(flipped)}>
      <div className="flex items-center gap-3">
        <span className="grid size-12 shrink-0 place-items-center rounded-2xl" style={{ background: `${tint}22`, color: tint }} aria-hidden>
          <Icon size={24} strokeWidth={1.7} />
        </span>
        <div className="min-w-0">
          <h2 className="truncate font-display text-xl leading-tight">{cardTitle(tx, category)}</h2>
          <p className="truncate text-sm text-mute">{cardSubtitle(tx, category)}</p>
        </div>
      </div>
      <p className="money text-5xl leading-none" style={{ color: tx.amount === null ? '#9AA3AE' : look.color }}>
        {tx.amount === null ? '—' : `${look.sign}${formatINR(Math.abs(tx.amount))}`}
      </p>
      <p className="text-sm text-mute">
        {weekdayShort(tx.date)} {dateLabel(tx.date)} · {tx.time}
        {method ? ` · ${method}` : ''}
      </p>
      {(reason || deleted || refunded > 0) && (
        <p className="rounded-xl bg-elevated px-3 py-2 text-xs text-mute">
          {deleted ? 'Deleted. It is not counted anywhere.' : reason ? `${reason}. It is not counted in any total.` : `${formatINR(refunded)} of this has been refunded.`}
        </p>
      )}
      {(photo || tx.imageUrl) && (
        <a href={photo ?? tx.imageUrl} target="_blank" rel="noreferrer noopener" className="block">
          <img src={photo ?? tx.imageUrl} alt="Attached to this entry" referrerPolicy="no-referrer" className="max-h-44 w-full rounded-xl border border-hairline object-cover" />
        </a>
      )}
    </div>
  );

  const back = (
    <div className="flip-face flip-back flex flex-col gap-3 p-6" aria-hidden={!flipped} {...inertWhen(!flipped)}>
      <h3 className="font-display text-lg">More about this entry</h3>
      <dl className="divide-y divide-hairline">
        {backRows.map(([label, value]) => (
          <Row key={label} label={label}>
            {value}
          </Row>
        ))}
      </dl>
      {history.length > 0 && (
        <div>
          <h4 className="mb-1 text-sm text-mute">History</h4>
          <ul className="space-y-2 text-xs">
            {history.slice(0, 8).map((h) => {
              const changes = h.reason === 'edit' ? describeChanges(h.before, h.after, (id) => books.categoryById.get(id)?.name ?? id) : [];
              return (
                <li key={h.id} className="rounded-lg bg-elevated px-3 py-2">
                  <span className="text-mute">{when(h.at, tz)} · {h.reason === 'edit' ? 'Edited' : h.reason === 'delete' ? 'Deleted' : h.reason === 'restore' ? 'Restored' : h.reason === 'import' ? 'Replaced by a restore' : 'Changed on another device'}</span>
                  {changes.map((c) => (
                    <div key={c.field}>{c.label}: {c.from} → {c.to}</div>
                  ))}
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );

  return (
    <>
      <dialog
        ref={ref}
        className="flip"
        aria-label={`Details: ${cardTitle(tx, category)}`}
        onClose={finish}
        onClick={(e) => {
          if (e.target === ref.current) finish();
        }}
      >
        <div className={`flip-card ${flipped ? 'is-flipped' : ''}`}>
          <div className="flip-inner">
            {front}
            {back}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 border-t border-hairline px-4 py-3">
          <button type="button" className="btn-quiet" onClick={() => setFlipped((f) => !f)} aria-pressed={flipped}>
            <RotateCw size={15} aria-hidden /> {flipped ? 'Back' : 'More'}
          </button>
          {deleted ? (
            <button type="button" className="btn-primary" onClick={() => repo && void repo.restoreTransaction(tx.id).then(() => toast('Restored'))}>
              <Undo2 size={15} aria-hidden /> Restore
            </button>
          ) : (
            <>
              <button type="button" className="btn-quiet" onClick={() => { finish(); openForm({ editId: tx.id }); }}>
                <Pencil size={15} aria-hidden /> Edit
              </button>
              <button type="button" className="btn-quiet" onClick={() => { finish(); openForm({ draft: makeDuplicateDraft(tx, Date.now(), tz) }); }}>
                <Copy size={15} aria-hidden /> Duplicate
              </button>
              {canRefund && (
                <button type="button" className="btn-quiet" onClick={() => { finish(); openRefund(tx.id); }}>
                  <Undo2 size={15} aria-hidden /> Refund
                </button>
              )}
              <button type="button" className="btn-quiet ml-auto text-ruby" onClick={() => setConfirm(true)}>
                <Trash2 size={15} aria-hidden /> Delete
              </button>
            </>
          )}
        </div>
      </dialog>
      <ConfirmDialog open={confirm} danger title="Delete this entry?" body="It stops counting in your totals right away. You can bring it back from Recently deleted for 30 days." confirmLabel="Delete" onConfirm={remove} onClose={() => setConfirm(false)} />
    </>
  );
}
