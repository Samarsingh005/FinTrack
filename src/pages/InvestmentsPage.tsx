import { Plus, Rocket } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from 'recharts';
import { dateLabel } from '../domain/dates';
import { formatScaled, mulDivRound, reservedAmount, summarizeHolding, summarizePortfolio, type HoldingSummary } from '../domain/investments';
import { formatINR } from '../domain/money';
import type { InvestmentKind, Transaction } from '../domain/types';
import { INVESTMENT_KINDS } from '../domain/types';
import { useBooks } from '../hooks/useBooks';
import { EmptyState, PageHeader, Panel, Stat } from '../ui/kit';
import { formatBps, formatPrice } from './investments/calc';
import { NewHolding } from './investments/NewHolding';

const GAIN = '#35C98A';
const LOSS = '#E16B72';
const GOLD = '#D6B56D';
const SLICES = ['#D6B56D', '#35C98A', '#8B7CF6', '#D9A25E', '#9AA3AE', '#E16B72', '#B79A55', '#5BD6A5'];
const tone = (n: number) => (n < 0 ? LOSS : n > 0 ? GAIN : undefined);
const kindName = (k: InvestmentKind) => INVESTMENT_KINDS.find((x) => x.id === k)?.name ?? k;

export function InvestmentsPage() {
  const books = useBooks();
  const [dialog, setDialog] = useState<InvestmentKind | null>(null);

  const portfolio = useMemo(() => summarizePortfolio(books.investments, books.visible, books.valuations), [books.investments, books.visible, books.valuations]);

  // Every holding, including ones with no purchases yet (the portfolio only lists those with trades).
  const all = useMemo(() => books.investments.map((i) => summarizeHolding(i, books.visible, books.valuations)), [books.investments, books.visible, books.valuations]);
  const waiting = useMemo(() => {
    const reserved = books.visible.filter((t) => t.status === 'reserved' && t.type === 'investment_contribution' && t.investmentId);
    return reserved.map((t) => ({ tx: t, name: books.investmentById.get(t.investmentId as string)?.name ?? 'IPO application' }));
  }, [books.visible, books.investmentById]);
  const waitingIds = new Set(waiting.map((w) => w.tx.investmentId));
  const isClosed = (h: HoldingSummary) => Boolean(h.investment.closed) || (h.invested > 0 && h.units === 0) || h.investment.ipo?.status === 'not_allotted';
  const open = all.filter((h) => !waitingIds.has(h.investmentId) && !isClosed(h)).sort((a, b) => b.value - a.value);
  const closed = all.filter((h) => !waitingIds.has(h.investmentId) && isClosed(h));
  const reserved = reservedAmount(books.visible);
  const bps = portfolio.cost > 0 ? mulDivRound(portfolio.unrealised, 10_000, portfolio.cost) : null;

  if (books.loading) return <div className="h-64" aria-busy="true" />;

  return (
    <div className="space-y-8">
      <PageHeader
        title="Investments"
        subtitle="What you put in, what it is worth now, and what you have made."
        actions={
          <>
            <button type="button" className="btn-quiet" onClick={() => setDialog('ipo')}>
              <Rocket size={15} aria-hidden /> Apply for an IPO
            </button>
            <button type="button" className="btn-primary" onClick={() => setDialog('stock')}>
              <Plus size={16} aria-hidden /> New holding
            </button>
          </>
        }
      />

      {all.length === 0 ? (
        <EmptyState action={<button type="button" className="btn-primary" onClick={() => setDialog('stock')}>Add your first holding</button>}>
          Add a stock, a mutual fund or an IPO application. Then record what you buy and sell, and update the price whenever you like. No live feed is needed.
        </EmptyState>
      ) : (
        <>
          <Panel>
            <dl className="grid grid-cols-2 gap-x-6 gap-y-5 lg:grid-cols-4">
              <Stat label="Invested (cost of what you hold)" value={portfolio.cost} />
              <Stat label="Worth now" value={portfolio.value} tone={GOLD} />
              <Stat
                label="Unrealised gain or loss"
                value={`${portfolio.unrealised > 0 ? '+' : portfolio.unrealised < 0 ? '−' : ''}${formatINR(Math.abs(portfolio.unrealised))}${bps === null ? '' : ` (${formatBps(bps)})`}`}
                tone={tone(portfolio.unrealised)}
                hint="Not counted as income. It only becomes a profit when you sell."
              />
              <Stat label="Profit booked by selling" value={`${portfolio.realised > 0 ? '+' : portfolio.realised < 0 ? '−' : ''}${formatINR(Math.abs(portfolio.realised))}`} tone={tone(portfolio.realised)} hint={portfolio.charges > 0 ? `After ${formatINR(portfolio.charges)} in selling charges.` : 'After selling charges.'} />
            </dl>
            {reserved > 0 && <p className="mt-4 text-sm text-mute">{formatINR(reserved)} is reserved for IPO applications and is not part of these figures yet.</p>}
          </Panel>

          {portfolio.allocation.length > 0 && (
            <Panel title="Where it is invested">
              <div className="grid items-center gap-6 md:grid-cols-[14rem_1fr]">
                <div className="h-56" role="img" aria-label="Share of current value by holding">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie data={portfolio.allocation.map((a) => ({ name: a.name, value: a.value / 100 }))} dataKey="value" nameKey="name" innerRadius="62%" outerRadius="92%" paddingAngle={2} stroke="none">
                        {portfolio.allocation.map((a, i) => (
                          <Cell key={a.investmentId} fill={SLICES[i % SLICES.length]} />
                        ))}
                      </Pie>
                      <Tooltip formatter={(v) => formatINR(Math.round(Number(v) * 100))} contentStyle={{ background: '#202630', border: '1px solid rgba(244,241,234,.12)', borderRadius: 12, color: '#F4F1EA' }} itemStyle={{ color: '#F4F1EA' }} />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
                <ul className="divide-y divide-hairline">
                  {portfolio.allocation.map((a, i) => (
                    <li key={a.investmentId} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                      <Link to={`/investments/${a.investmentId}`} className="flex min-w-0 items-center gap-3 hover:text-gold">
                        <span className="size-2.5 shrink-0 rounded-full" style={{ background: SLICES[i % SLICES.length] }} aria-hidden />
                        <span className="truncate">{a.name}</span>
                      </Link>
                      <span className="shrink-0 text-mute">
                        <span className="money mr-3 text-ink">{formatINR(a.value)}</span>
                        {(a.bps / 100).toFixed(1)}%
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            </Panel>
          )}

          {waiting.length > 0 && (
            <section aria-labelledby="waiting">
              <h2 id="waiting" className="mb-3 font-display text-xl">Waiting for allotment</h2>
              <ul className="grid gap-3 sm:grid-cols-2">
                {waiting.map(({ tx, name }) => (
                  <WaitingCard key={tx.id} tx={tx} name={name} />
                ))}
              </ul>
            </section>
          )}

          <section aria-labelledby="holdings">
            <h2 id="holdings" className="mb-3 font-display text-xl">Holdings</h2>
            {open.length === 0 ? (
              <p className="panel p-5 text-sm text-mute">Nothing held right now.</p>
            ) : (
              <HoldingTable rows={open} />
            )}
          </section>

          {closed.length > 0 && (
            <section aria-labelledby="closed">
              <h2 id="closed" className="mb-3 font-display text-xl">Closed</h2>
              <HoldingTable rows={closed} />
            </section>
          )}
        </>
      )}

      <NewHolding open={dialog !== null} initialKind={dialog ?? 'stock'} onClose={() => setDialog(null)} />
    </div>
  );
}

function WaitingCard({ tx, name }: { tx: Transaction; name: string }) {
  return (
    <li>
      <Link to={`/investments/${tx.investmentId}`} className="panel flex items-center justify-between gap-3 p-4 transition-colors hover:border-gold/30">
        <div className="min-w-0">
          <p className="truncate font-semibold">{name}</p>
          <p className="text-xs text-mute">Applied {dateLabel(tx.date)}. Tell us the allotment when you know it.</p>
        </div>
        <p className="money shrink-0 text-lg" style={{ color: GOLD }}>{tx.amount === null ? '—' : formatINR(tx.amount)}</p>
      </Link>
    </li>
  );
}

function priceNote(h: HoldingSummary): string {
  if (h.quote.source === 'valuation') return `your price from ${dateLabel(h.quote.date as string)}`;
  if (h.quote.source === 'trade') return 'last traded price';
  return 'no price yet';
}

function HoldingTable({ rows }: { rows: HoldingSummary[] }) {
  return (
    <ul className="grid gap-3 lg:grid-cols-2">
      {rows.map((h) => {
        const bps = h.unrealisedBps;
        return (
          <li key={h.investmentId}>
            <Link to={`/investments/${h.investmentId}`} className="panel block p-4 transition-colors hover:border-gold/30">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <h3 className="truncate font-semibold">{h.investment.name}</h3>
                  <p className="text-xs text-mute">{kindName(h.investment.kind)}{h.investment.symbol ? ` · ${h.investment.symbol}` : ''}</p>
                </div>
                <p className="money shrink-0 text-xl" style={{ color: h.units > 0 ? GOLD : undefined }}>{h.units > 0 ? formatINR(h.value) : '—'}</p>
              </div>
              {h.invested === 0 && h.units === 0 ? (
                <p className="mt-3 text-sm text-mute">No purchases yet.</p>
              ) : (
                <dl className="mt-3 grid grid-cols-3 gap-x-3 gap-y-2 text-xs">
                  <div><dt className="text-mute">Units</dt><dd className="money mt-0.5 text-sm">{formatScaled(h.units)}</dd></div>
                  <div><dt className="text-mute">Average cost</dt><dd className="money mt-0.5 text-sm">{h.units > 0 ? formatPrice(h.averageCost) : '—'}</dd></div>
                  <div><dt className="text-mute">Latest price</dt><dd className="money mt-0.5 text-sm">{formatPrice(h.quote.price)}</dd></div>
                  <div>
                    <dt className="text-mute">Unrealised</dt>
                    <dd className="money mt-0.5 text-sm" style={{ color: tone(h.unrealised) }}>{h.units > 0 ? `${h.unrealised < 0 ? '−' : h.unrealised > 0 ? '+' : ''}${formatINR(Math.abs(h.unrealised))}${bps === null ? '' : ` (${formatBps(bps)})`}` : '—'}</dd>
                  </div>
                  <div><dt className="text-mute">Booked by selling</dt><dd className="money mt-0.5 text-sm" style={{ color: tone(h.realised) }}>{h.proceeds > 0 ? `${h.realised < 0 ? '−' : h.realised > 0 ? '+' : ''}${formatINR(Math.abs(h.realised))}` : '—'}</dd></div>
                  <div><dt className="text-mute">Price source</dt><dd className="mt-0.5 text-sm text-mute">{priceNote(h)}</dd></div>
                </dl>
              )}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
