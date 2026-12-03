import { ArrowLeftRight, HandCoins, Paperclip, TrendingUp, type LucideIcon } from 'lucide-react';
import { exclusionReason } from '../domain/ledger';
import { formatINR } from '../domain/money';
import type { Category, Transaction, TxType } from '../domain/types';
import { useUi } from '../state/ui';
import { cardSubtitle, cardTitle, iconFor, TYPE_LOOK } from './look';

const TYPE_ICON: Partial<Record<TxType, LucideIcon>> = {
  transfer: ArrowLeftRight,
  investment_contribution: TrendingUp,
  investment_redemption: TrendingUp,
  investment_return: TrendingUp,
  liability_create: HandCoins,
  liability_repay: HandCoins,
};

/** Compact card: a small icon, the title, the amount and the category. Opens the full record when pressed. */
export function TxCard({ tx, category, onOpen }: { tx: Transaction; category?: Category; onOpen?: (tx: Transaction) => void }) {
  const openDetail = useUi((s) => s.openDetail);
  const look = TYPE_LOOK[tx.type];
  const Icon = category ? iconFor(category.icon) : (TYPE_ICON[tx.type] ?? iconFor(undefined));
  const tint = category?.color ?? look.color;
  const reason = exclusionReason(tx);
  const negative = tx.type === 'adjustment' && (tx.amount ?? 0) < 0;

  return (
    <button
      type="button"
      onClick={() => (onOpen ? onOpen(tx) : openDetail(tx.id))}
      className="panel flex min-w-0 flex-col gap-2.5 p-3 text-left transition-colors hover:border-gold/30 focus-visible:border-gold/50"
      aria-label={`${cardTitle(tx, category)}, ${tx.amount === null ? 'no amount' : formatINR(Math.abs(tx.amount))}. Open details`}
    >
      <div className="flex min-w-0 items-center gap-2.5">
        <span className="grid size-9 shrink-0 place-items-center rounded-xl" style={{ background: `${tint}22`, color: tint }} aria-hidden>
          <Icon size={18} strokeWidth={1.8} />
        </span>
        <div className="min-w-0 flex-1">
          <h3 className="truncate text-sm font-semibold leading-tight">{cardTitle(tx, category)}</h3>
          <p className="truncate text-xs text-mute">{cardSubtitle(tx, category)}</p>
        </div>
        {(tx.imageRef || tx.imageUrl) && <Paperclip size={13} className="shrink-0 text-mute" aria-label="Has a picture" />}
      </div>
      <p className="money text-lg leading-none" style={{ color: tx.amount === null ? '#9AA3AE' : look.color }}>
        {tx.amount === null ? '—' : `${negative ? '−' : tx.type === 'adjustment' ? '+' : look.sign}${formatINR(Math.abs(tx.amount))}`}
      </p>
      {reason && <p className="text-[11px] leading-tight text-mute">{reason}</p>}
    </button>
  );
}
