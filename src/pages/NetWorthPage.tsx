import { useMemo } from 'react';
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { addMonths, monthKeyOf, monthLabel } from '../domain/dates';
import { investmentsPoolValue, summarizePortfolio } from '../domain/investments';
import { netWorth } from '../domain/ledger';
import { formatINR } from '../domain/money';
import { netWorthSeries } from '../domain/reports';
import { POOLS } from '../domain/types';
import { useBooks, useToday } from '../hooks/useBooks';
import { compactINR } from '../ui/format';
import { EmptyState, PageHeader, Panel, Stat } from '../ui/kit';
import { POOL_COLOR } from '../ui/look';

export function NetWorthPage() {
  const books = useBooks();
  const today = useToday();

  const portfolio = useMemo(() => summarizePortfolio(books.investments, books.visible, books.valuations), [books.investments, books.visible, books.valuations]);
  const worth = useMemo(
    () => netWorth(books.ledger, { investmentsValue: investmentsPoolValue(books.ledger, books.investments, books.visible, books.valuations) }),
    [books.ledger, books.investments, books.visible, books.valuations],
  );

  const start = books.settings?.trackingStart ?? '2026-09-01';
  const thisMonth = monthKeyOf(today);
  const from = `${[addMonths(thisMonth, -11), monthKeyOf(start)].sort().pop()}-01`;
  const series = useMemo(
    () => netWorthSeries(books.txs, books.investments, books.valuations, from, `${thisMonth}-01`, today).map((p) => ({ ...p, label: monthLabel(p.month, false).slice(0, 3), net: p.netWorth / 100 })),
    [books.txs, books.investments, books.valuations, from, thisMonth, today],
  );

  if (books.loading) return <div className="h-64" aria-busy="true" />;
  if (books.visible.length === 0) return <EmptyState>Add your opening balances and a few entries to see your net worth.</EmptyState>;

  const owing = Object.entries(worth.liabilities).filter(([, v]) => v !== 0);
  const first = series[0];
  const last = series[series.length - 1];

  return (
    <div className="space-y-8">
      <PageHeader title="Net worth" subtitle="Everything you hold minus everything you owe." />
      <section aria-labelledby="nw">
        <h2 id="nw" className="sr-only">Net worth now</h2>
        <p className="money text-5xl leading-none tracking-tight sm:text-6xl">{formatINR(worth.netWorth)}</p>
        <dl className="mt-6 flex flex-wrap gap-x-10 gap-y-4">
          <Stat label="Assets" value={worth.totalAssets} tone="#35C98A" />
          <Stat label="Owed" value={worth.totalLiabilities} tone="#D9A25E" />
          {portfolio.open.length > 0 && <Stat label="Unrealised gain in investments" value={portfolio.unrealised} tone={portfolio.unrealised < 0 ? '#E16B72' : '#D6B56D'} hint="Included here, never counted as income" />}
        </dl>
      </section>

      <Panel title="Month by month">
        {series.length < 2 ? (
          <p className="text-sm text-mute">The history appears once there is more than one month of entries.</p>
        ) : (
          <>
            <div className="h-64" role="img" aria-label={`Net worth went from ${formatINR(first.netWorth)} at the end of ${monthLabel(first.month)} to ${formatINR(last.netWorth)} in ${monthLabel(last.month)}.`}>
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={series} margin={{ top: 8, right: 12, bottom: 0, left: 0 }}>
                  <CartesianGrid stroke="rgba(244,241,234,0.06)" vertical={false} />
                  <XAxis dataKey="label" stroke="#9AA3AE" tickLine={false} axisLine={false} fontSize={12} />
                  <YAxis stroke="#9AA3AE" tickLine={false} axisLine={false} fontSize={12} width={56} tickFormatter={(v: number) => compactINR(v * 100)} />
                  <Tooltip
                    contentStyle={{ background: '#202630', border: '1px solid rgba(244,241,234,0.1)', borderRadius: 12 }}
                    labelStyle={{ color: '#9AA3AE' }}
                    formatter={(v) => [formatINR(Math.round(Number(v) * 100)), 'Net worth']}
                  />
                  <Line type="monotone" dataKey="net" stroke="#D6B56D" strokeWidth={2.5} dot={{ r: 3, fill: '#D6B56D' }} activeDot={{ r: 5 }} />
                </LineChart>
              </ResponsiveContainer>
            </div>
            <table className="sr-only">
              <caption>Net worth at the end of each month</caption>
              <tbody>{series.map((p) => <tr key={p.month}><th>{monthLabel(p.month)}</th><td>{formatINR(p.netWorth)}</td></tr>)}</tbody>
            </table>
          </>
        )}
      </Panel>

      <div className="grid gap-6 lg:grid-cols-2">
        <Panel title="What you hold">
          <ul className="divide-y divide-hairline">
            {POOLS.map((p) => (
              <li key={p.id} className="flex items-center justify-between py-3">
                <span className="flex items-center gap-3 text-sm"><span className="size-2 rounded-full" style={{ background: POOL_COLOR[p.id] }} aria-hidden />{p.name}</span>
                <span className="money text-lg">{formatINR(worth.pools[p.id])}</span>
              </li>
            ))}
          </ul>
        </Panel>
        <Panel title="What you owe">
          {owing.length === 0 ? <p className="text-sm text-mute">You don’t owe anything right now.</p> : (
            <ul className="divide-y divide-hairline">
              {owing.map(([id, v]) => (
                <li key={id} className="flex items-center justify-between py-3">
                  <span className="text-sm">{books.liabilityById.get(id)?.name ?? id}</span>
                  <span className="money text-lg text-amber">{formatINR(v)}</span>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>
      <p className="text-xs text-mute">Net worth is the total of your pools (investments at your latest prices) minus what you owe. It is only as accurate as the entries; it isn’t read from a bank. Gains in value are shown here but are never counted as income.</p>
    </div>
  );
}
