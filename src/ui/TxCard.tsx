import { ArrowLeftRight, Copy, Paperclip, Pencil, Trash2, TrendingUp, Undo2, type LucideIcon } from 'lucide-react';
import { useEffect, useState, type KeyboardEvent, type MouseEvent, type ReactNode } from 'react';
import { categoryEmoji, categoryTones } from '../domain/categories';
import { describeChanges } from '../domain/changes';
import { dateLabel, deviceTimeZone, localDateOf, localTimeOf, weekdayShort } from '../domain/dates';
import { formatScaled } from '../domain/investments';
import { exclusionReason } from '../domain/ledger';
import { formatINR } from '../domain/money';
import { refundableAmount, refundedAmount } from '../domain/refunds';
import { makeDuplicateDraft } from '../domain/transactions';
import { FUNDING_SOURCES, PAYMENT_METHODS, REFLECTIONS, type Category, type HistoryEntry, type Transaction, type TxType } from '../domain/types';
import { useBooks } from '../hooks/useBooks';
import { useApp } from '../state';
import { useUi } from '../state/ui';
import { ConfirmDialog, useAttachmentUrl } from './kit';
import { cardSubtitle, cardTitle, iconFor, POOL_NAME, TYPE_LOOK } from './look';
import { buzz } from './haptics';
import { toast } from './Toast';

const TYPE_ICON: Partial<Record<TxType, LucideIcon>> = {
  transfer: ArrowLeftRight,
  investment_contribution: TrendingUp,
  investment_redemption: TrendingUp,
  investment_return: TrendingUp,
};

/** React 18's types don't know `inert`; it keeps the hidden face out of reach of keyboard and screen readers. */
const inertWhen = (on: boolean): Record<string, string> => (on ? { inert: '' } : {});

const when = (at: number, tz: string): string => `${dateLabel(localDateOf(at, tz))}, ${localTimeOf(at, tz)}`;

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[4.6rem_1fr] gap-2 py-[3px] text-[11.5px] leading-snug">
      <dt className="text-mute">{label}</dt>
      <dd className="min-w-0 break-words">{children}</dd>
    </div>
  );
}

interface TxCardProps {
  tx: Transaction;
  category?: Category;
  /** The larger card used when an entry is opened from elsewhere. */
  large?: boolean;
  startFlipped?: boolean;
  /** Called after an action that removes or moves the entry on (edit, duplicate, delete). */
  onDone?: () => void;
}

/**
 * A purchase card. Tapping anywhere turns it over in place; the details, Edit and Delete live on the back.
 * Pressing an action never turns the card.
 */
export function TxCard({ tx, category: given, large, startFlipped, onDone }: TxCardProps) {
  const books = useBooks();
  // A split purchase takes its colour from its first item.
  const category = given ?? (tx.splits?.[0] ? books.categoryById.get(tx.splits[0].categoryId) : undefined);
  const repo = useApp((s) => s.repo);
  const openForm = useUi((s) => s.openForm);
  const openRefund = useUi((s) => s.openRefund);
  const tz = deviceTimeZone();
  const [flipped, setFlipped] = useState(Boolean(startFlipped));
  const [confirm, setConfirm] = useState(false);
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const photo = useAttachmentUrl(flipped ? tx.imageRef : undefined);

  // The history is only read once the card is turned over.
  useEffect(() => {
    if (!flipped || !repo) return;
    let live = true;
    void repo.historyOf(tx.id).then((h) => live && setHistory(h));
    return () => {
      live = false;
    };
  }, [flipped, tx.id, tx.updatedAt, repo]);

  const look = TYPE_LOOK[tx.type];
  const Icon = category ? iconFor(category.icon) : (TYPE_ICON[tx.type] ?? iconFor(undefined));
  const base = category?.color ?? look.color;
  const tones = categoryTones(base);
  const reason = exclusionReason(tx);
  const deleted = Boolean(tx.deletedAt);
  const negative = tx.type === 'adjustment' && (tx.amount ?? 0) < 0;
  const title = cardTitle(tx, category);
  const itemCount = tx.splits?.length ?? 0;
  const detailLine = itemCount > 1 ? `${itemCount} items` : [tx.subcategory, tx.particular].filter(Boolean).join(' · ') || cardSubtitle(tx, category);
  const amountText = tx.amount === null ? '—' : `${negative ? '−' : tx.type === 'adjustment' ? '+' : look.sign}${formatINR(Math.abs(tx.amount))}`;

  const method = PAYMENT_METHODS.find((m) => m.id === tx.paymentMethod)?.name;
  const funding = FUNDING_SOURCES.find((f) => f.id === tx.fundingSource)?.name;
  const reflection = REFLECTIONS.find((r) => r.id === tx.reflection);
  const investment = tx.investmentId ? books.investmentById.get(tx.investmentId)?.name : undefined;
  const linked = tx.linkedId ? books.txs.find((t) => t.id === tx.linkedId) : undefined;
  const refunded = tx.type === 'expense' ? refundedAmount(tx.id, books.visible) : 0;
  const canRefund = tx.type === 'expense' && !deleted && refundableAmount(tx, books.visible) > 0;
  const catName = (id: string | undefined) => (id ? (books.categoryById.get(id)?.name ?? 'Uncategorised') : 'Uncategorised');

  const rows: [string, ReactNode][] = [];
  if (tx.splits && tx.splits.length > 0) {
    rows.push([
      'Items',
      <ul key="items" className="space-y-0.5">
        {tx.splits.map((s, i) => (
          <li key={i} className="flex justify-between gap-2">
            <span className="min-w-0 truncate">{[s.title, s.subcategory, catName(s.categoryId)].filter(Boolean).join(' · ')}</span>
            <span className="money shrink-0">{formatINR(s.amount)}</span>
          </li>
        ))}
      </ul>,
    ]);
  } else {
    if (category) rows.push(['Category', category.name]);
    if (tx.subcategory) rows.push(['Subcategory', tx.subcategory]);
    if (tx.particular) rows.push(['Bought', tx.particular]);
  }
  if (tx.description) rows.push(['Description', tx.description]);
  if (tx.notes) rows.push(['Notes', tx.notes]);
  if (method) rows.push(['Paid with', method]);
  if (funding) rows.push(['Funded from', funding]);
  if (tx.pool) rows.push([tx.type === 'transfer' ? 'From' : 'Pool', POOL_NAME[tx.pool]]);
  if (tx.toPool) rows.push(['To', POOL_NAME[tx.toPool]]);
  if (tx.liabilityId) rows.push(['Debt', books.liabilityById.get(tx.liabilityId)?.name ?? 'a debt']);
  if (tx.tripId) rows.push(['Trip', books.tripById.get(tx.tripId)?.name ?? 'a deleted trip']);
  if (tx.incomeSource) rows.push(['Source', tx.incomeSource]);
  if (tx.salaryMonth) rows.push(['Salary for', tx.salaryMonth]);
  if (investment) rows.push(['Holding', investment]);
  if (tx.units) rows.push(['Units', formatScaled(tx.units)]);
  if (tx.detail?.charges) rows.push(['Charges', formatINR(tx.detail.charges)]);
  if (tx.detail?.costBasis !== undefined && tx.type === 'investment_redemption') rows.push(['Cost of units', formatINR(tx.detail.costBasis)]);
  if (refunded > 0) rows.push(['Refunded', formatINR(refunded)]);
  if (linked) rows.push(['Refund of', linked.title || 'an expense']);
  if (reflection) rows.push(['Looking back', `${reflection.name} · ${reflection.hint}`]);
  if (tx.recurringId) rows.push(['From', 'a repeating entry']);
  if (tx.demo) rows.push(['Record', 'Demo Data']);
  if (tx.createdAt > 86_400_000) rows.push(['Added', when(tx.createdAt, tz)]);

  const flip = () => {
    buzz(8);
    setFlipped((f) => !f);
  };
  const stop = (e: MouseEvent) => e.stopPropagation();
  const finish = () => {
    setFlipped(false);
    onDone?.();
  };

  async function remove() {
    if (!repo) return;
    await repo.deleteTransaction(tx.id);
    setConfirm(false);
    finish();
    toast('Deleted. It stays in Recently deleted for 30 days.', { label: 'Undo', run: () => void repo.restoreTransaction(tx.id) });
  }

  // A tap on empty space on the back turns the card; taps on buttons and links do their own job.
  const onBackClick = (e: MouseEvent) => {
    if ((e.target as HTMLElement).closest('button, a, input, select, textarea')) return;
    flip();
  };
  const onBackKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape' && flipped) {
      e.stopPropagation();
      setFlipped(false);
    }
  };

  const action = 'inline-flex items-center justify-center gap-1.5 rounded-xl border border-hairline bg-white px-2 py-1.5 text-xs font-semibold hover:border-brand/40 active:scale-[0.97] [&>svg]:shrink-0';

  return (
    <>
      <div className={`flip-card ${large ? 'flip-card-lg' : ''} ${flipped ? 'is-flipped' : ''}`}>
        <div className="flip-inner">
          {/* Front: the whole face is one button. */}
          <button
            type="button"
            onClick={flip}
            tabIndex={flipped ? -1 : 0}
            aria-hidden={flipped}
            aria-label={`${title}, ${tx.amount === null ? 'no amount' : formatINR(Math.abs(tx.amount))}. Turn over for details`}
            className="flip-face flip-front flex w-full flex-col justify-between p-4 text-left text-ink shadow-card"
            style={{ background: tones.gradient, border: `1px solid ${tones.deep}` }}
            {...inertWhen(flipped)}
          >
            <span className="flex items-start gap-3">
              <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-white/80 shadow-sm" style={{ color: base }} aria-hidden>
                {category ? <span className="text-[1.35rem] leading-none">{categoryEmoji(category)}</span> : <Icon size={20} strokeWidth={1.9} />}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[15px] font-semibold leading-tight">{title}</span>
                <span className="mt-0.5 block truncate text-xs text-ink/70">{detailLine}</span>
              </span>
              {(tx.imageRef || tx.imageUrl) && <Paperclip size={14} className="mt-1 shrink-0 text-ink/60" aria-label="Has a picture" />}
            </span>
            <span className="flex items-end justify-between gap-2">
              <span className="min-w-0">
                <span className="money block text-[1.7rem] leading-none" style={{ color: tx.amount === null ? '#5D6F86' : look.color === '#10A875' ? '#087A57' : '#0F2742' }}>
                  {amountText}
                </span>
                <span className="mt-1.5 block text-xs text-ink/70">
                  {weekdayShort(tx.date)} {dateLabel(tx.date)}
                  {tx.time ? ` · ${tx.time}` : ''}
                </span>
              </span>
              <span className="flex flex-col items-end gap-1">
                {tx.demo && <span className="whitespace-nowrap rounded-full bg-mint-950 px-2 py-0.5 text-[10px] font-semibold text-white">Demo Data</span>}
                {(reason || deleted) && <span className="rounded-full bg-white/80 px-2 py-0.5 text-[10px] font-medium text-ink/80">{deleted ? 'Deleted' : reason}</span>}
              </span>
            </span>
          </button>

          {/* Back: details, then the actions. */}
          <div
            className="flip-face flip-back flex flex-col border border-hairline bg-surface text-ink shadow-card"
            aria-hidden={!flipped}
            aria-label={`Details for ${title}`}
            role="group"
            onClick={onBackClick}
            onKeyDown={onBackKey}
            {...inertWhen(!flipped)}
          >
            <div className="thin-scroll min-h-0 flex-1 cursor-pointer overflow-y-auto px-3.5 pt-2.5">
              <p className="mb-0.5 truncate text-[13px] font-semibold">{title}</p>
              <dl className="divide-y divide-hairline">
                {rows.map(([label, value]) => (
                  <Row key={label} label={label}>
                    {value}
                  </Row>
                ))}
              </dl>
              {photo && (
                <a href={photo} target="_blank" rel="noreferrer noopener" className="my-2 block" onClick={stop}>
                  <img src={photo} alt="Attached to this entry" className="max-h-28 rounded-lg border border-hairline object-cover" />
                </a>
              )}
              {history.length > 0 && (
                <ul className="mt-2 space-y-1 pb-2 text-[11px] text-mute">
                  {history.slice(0, 5).map((h) => {
                    const changes = h.reason === 'edit' ? describeChanges(h.before, h.after, (id) => books.categoryById.get(id)?.name ?? id) : [];
                    return (
                      <li key={h.id}>
                        {when(h.at, tz)} · {h.reason === 'edit' ? 'Edited' : h.reason === 'delete' ? 'Deleted' : h.reason === 'restore' ? 'Restored' : h.reason === 'import' ? 'Replaced by a restore' : 'Changed on another device'}
                        {changes.map((c) => (
                          <span key={c.field} className="block pl-2">{c.label}: {c.from} → {c.to}</span>
                        ))}
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
            <div className="grid grid-cols-2 gap-1.5 border-t border-hairline bg-elevated/40 p-2">
              {deleted ? (
                <button type="button" className={action} onClick={() => repo && void repo.restoreTransaction(tx.id).then(() => toast('Restored'))}>
                  <Undo2 size={13} aria-hidden /> Restore
                </button>
              ) : (
                <>
                  <button type="button" className={action} onClick={() => { finish(); openForm({ editId: tx.id }); }}>
                    <Pencil size={13} aria-hidden /> Edit
                  </button>
                  <button type="button" className={action} onClick={() => { finish(); openForm({ draft: makeDuplicateDraft(tx, Date.now(), tz) }); }}>
                    <Copy size={13} aria-hidden /> Duplicate
                  </button>
                  {canRefund && (
                    <button type="button" className={action} onClick={() => { finish(); openRefund(tx.id); }}>
                      <Undo2 size={13} aria-hidden /> Refund
                    </button>
                  )}
                  <button type="button" className={`${action} text-ruby ${canRefund ? '' : 'col-span-2'}`} onClick={() => setConfirm(true)}>
                    <Trash2 size={13} aria-hidden /> Delete
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      </div>
      <ConfirmDialog open={confirm} danger title="Delete this entry?" body="It stops counting in your totals right away. You can bring it back from Recently deleted for 30 days." confirmLabel="Delete" onConfirm={remove} onClose={() => setConfirm(false)} />
    </>
  );
}
