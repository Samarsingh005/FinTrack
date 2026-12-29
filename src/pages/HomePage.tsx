import { lazy, Suspense, useMemo, useState, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowUpRight, Plus, Rocket } from 'lucide-react';
import { dateLabel, monthEnd, monthKeyOf, monthLabel, monthStart } from '../domain/dates';
import { totalBlocked, viewIpo } from '../domain/ipo';
import { investmentsPoolValue, summarizePortfolio } from '../domain/investments';
import { netWorth, summarizePeriod } from '../domain/ledger';
import { formatINR, type Paise } from '../domain/money';
import { noSpendDays } from '../domain/nospend';
import { buildInsights, cumulativeSpend, monthlySeries, previousPeriod } from '../domain/reports';
import { previousSavingsAt, salaryForMonth } from '../domain/salary';
import { POOLS } from '../domain/types';
import { useBooks, useToday } from '../hooks/useBooks';
import { useUi } from '../state/ui';
import { EmptyState, Panel, Segmented, Stat } from '../ui/kit';
import { POOL_COLOR } from '../ui/look';
import { NoSpendCard } from '../ui/NoSpendCard';
import { ReflectionPrompts } from '../ui/ReflectionPrompts';
import { TxCard } from '../ui/TxCard';
import { buildSlices, buildTrend, monthBars } from './home/chartData';
import { PERIOD_OPTIONS, normalizeRange, resolvePeriod, visibleEnd, type PeriodChoice } from './home/periods';

// Recharts is only fetched when the dashboard is on screen.
const CategoryDonut = lazy(() => import('./home/Charts').then((m) => ({ default: m.CategoryDonut })));
const MonthlyBars = lazy(() => import('./home/Charts').then((m) => ({ default: m.MonthlyBars })));
const SpendTrend = lazy(() => import('./home/Charts').then((m) => ({ default: m.SpendTrend })));

const Skeleton = ({ className = 'h-56' }: { className?: string }) => <div className={`${className} animate-pulse rounded-2xl bg-elevated/50`} aria-busy="true" aria-label="Loading chart" />;

function Block({ title, children, className = '' }: { title: string; children: ReactNode; className?: string }) {
  return (
    <Panel title={title} className={className}>
      {children}
    </Panel>
  );
}

export function HomePage() {
  const books = useBooks();
  const today = useToday();
  const navigate = useNavigate();
  const openForm = useUi((s) => s.openForm);
  const month = monthKeyOf(today);

  const [choice, setChoice] = useState<PeriodChoice>('this_month');
  const [custom, setCustom] = useState({ from: monthStart(month), to: today });
  const period = useMemo(() => resolvePeriod(choice, today, custom), [choice, today, custom]);

  const computed = useMemo(() => {
    const summary = summarizePeriod(books.ledger, period.from, period.to);
    const nameOf = (id: string) => books.categoryById.get(id)?.name ?? 'Uncategorised';
    const colorOf = (id: string) => books.categoryById.get(id)?.color ?? '#6B7480';
    const { slices, total } = buildSlices(summary.byCategory, 5, nameOf, colorOf);
    const end = visibleEnd(period, today);
    const before = previousPeriod(period);
    const prevCum = cumulativeSpend(books.ledger, before.from, before.to);
    const hasPrevious = (prevCum[prevCum.length - 1]?.total ?? 0) > 0;
    const trend = buildTrend(cumulativeSpend(books.ledger, period.from, end), hasPrevious ? prevCum : [], end);
    const months = monthBars(monthlySeries(books.ledger, period.from, end));
    const trackingStart = books.settings?.trackingStart ?? '2026-09-01';
    const quiet = noSpendDays(books.visible, books.dayflags, period.from, end, today, trackingStart);
    const insights = buildInsights({ ledger: books.ledger, period, today, categoryName: nameOf, noSpendCount: quiet.size });
    return { summary, slices, total, trend, hasPrevious, months, insights };
  }, [books, period, today]);

  if (books.loading) return <div className="h-64" aria-busy="true" />;

  // Investments count at today's value: what the pool tracked plus the unrealised gain or loss.
  const portfolio = summarizePortfolio(books.investments, books.visible, books.valuations);
  const investmentsValue = investmentsPoolValue(books.ledger, books.investments, books.visible, books.valuations);
  const worth = netWorth(books.ledger, { investmentsValue });
  const salary = salaryForMonth(books.visible, month);
  const previous = books.settings
    ? previousSavingsAt(books.visible, month, { trackingStart: books.settings.trackingStart, openingPreviousSavings: books.settings.openingPreviousSavings })
    : 0;
  const blocked = totalBlocked(books.ipos);
  const reminders: { key: string; title: string; detail: string; to: string; icon: ReactNode }[] = [];
  for (const ipo of books.ipos) {
    const v = viewIpo(ipo, { txs: books.visible, today });
    if (v.prompt === 'allotment') reminders.push({ key: `a${ipo.id}`, title: `Did you receive the ${ipo.company} allotment?`, detail: 'Tell the app so the money is tracked correctly.', to: '/ipo', icon: <Rocket size={15} /> });
    else if (v.prompt === 'sell') reminders.push({ key: `s${ipo.id}`, title: `Time to sell ${ipo.company}?`, detail: `Planned for ${ipo.sellOn ? dateLabel(ipo.sellOn) : 'today'}.`, to: '/ipo', icon: <Rocket size={15} /> });
    else if (v.stage === 'refund_pending') reminders.push({ key: `r${ipo.id}`, title: `Has the ${ipo.company} refund arrived?`, detail: 'The money stays blocked until you confirm.', to: '/ipo', icon: <Rocket size={15} /> });
  }
  const daysLeft = Number(monthEnd(month).slice(8)) - Number(today.slice(8)) + 1;
  const recent = [...books.visible].sort((a, b) => `${b.date}${b.time}`.localeCompare(`${a.date}${a.time}`)).slice(0, 10);
  const hasEntries = books.visible.some((t) => t.type !== 'opening');

  // Rail segments are proportions of the salary received; an overspent month fills the rail and flags it.
  const received = salary.received;
  const overspent = salary.remaining < 0;
  const base = Math.max(received, salary.spent + salary.invested, 1);
  const pct = (v: Paise) => `${Math.max(0, (v / base) * 100)}%`;

  const { summary, slices, total } = computed;
  const drill = (categoryId: string) => navigate(`/activity?cat=${encodeURIComponent(categoryId)}&from=${period.from}&to=${period.to}`);
  const range = normalizeRange(custom.from, custom.to, today);

  return (
    <div className="space-y-10">
      {/* On a laptop the hero sits beside a column of quick actions, so the page reads as a dashboard. */}
      <div className="space-y-10 lg:grid lg:grid-cols-[minmax(0,1fr)_21rem] lg:items-stretch lg:gap-6 lg:space-y-0">
      <section aria-labelledby="salary" className="on-blue hdr-art relative overflow-hidden rounded-[28px] p-5 text-white shadow-lift md:p-7" style={{ backgroundImage: 'linear-gradient(135deg, #0E9462 0%, #0A6A49 55%, #07503A 100%)' }}>
        <span aria-hidden className="pointer-events-none absolute -right-12 -top-16 h-52 w-52 rounded-full bg-lime-400/30 blur-3xl" />
        <div className="relative">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h1 id="salary" className="text-sm font-medium text-mint-100">Salary left for {monthLabel(month, false)}</h1>
            <p className="text-xs text-mint-100/90">Previous savings <span className="money ml-1 font-semibold text-white">{formatINR(previous)}</span></p>
          </div>
          <p className={`money mt-2 text-[2.9rem] font-semibold leading-none tracking-tight sm:text-6xl ${overspent ? 'text-orange-400' : 'text-white'}`}>{overspent ? '−' : ''}{formatINR(Math.abs(salary.remaining))}</p>
          {!overspent && received > 0 && daysLeft > 0 && salary.remaining > 0 && (
            <p className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-xs font-medium text-white">
              <span aria-hidden>🗓️</span> About <span className="money">{formatINR(Math.floor(salary.remaining / daysLeft))}</span> a day for the next {daysLeft} {daysLeft === 1 ? 'day' : 'days'}
            </p>
          )}
          {received === 0 && salary.spent + salary.invested === 0 ? (
            <p className="mt-4 text-sm text-mint-100">No salary recorded for {monthLabel(month, false)} yet. <Link to="/income" className="font-semibold text-white underline underline-offset-4">Add it from Income</Link>.</p>
          ) : (
            <>
              <div className="mt-5 flex h-3 overflow-hidden rounded-full bg-white/15" role="img" aria-label={`Of ${formatINR(received)} salary: ${formatINR(salary.spent)} spent, ${formatINR(salary.invested)} invested, ${formatINR(salary.remaining)} left`}>
                <span style={{ width: pct(salary.spent) }} className="bg-orange-600" />
                <span style={{ width: pct(salary.invested) }} className="bg-blue-400" />
                <span style={{ width: pct(Math.max(salary.remaining, 0)) }} className={overspent ? 'bg-red-400' : 'bg-lime-400'} />
              </div>
              <dl className="mt-5 grid grid-cols-3 gap-4">
                <div><dt className="text-xs text-mint-100">Monthly salary</dt><dd className="money mt-1 text-lg font-semibold">{formatINR(received)}</dd></div>
                <div><dt className="text-xs text-mint-100">Spent from salary</dt><dd className="money mt-1 text-lg font-semibold text-orange-400">{formatINR(salary.spent)}</dd></div>
                <div><dt className="text-xs text-mint-100">{overspent ? 'Over by' : 'Remaining'}</dt><dd className="money mt-1 text-lg font-semibold text-lime-400">{formatINR(Math.abs(salary.remaining))}</dd></div>
              </dl>
            </>
          )}
          {(salary.invested > 0 || blocked > 0) && (
            <ul className="mt-4 flex flex-wrap gap-2 text-xs">
              {salary.invested > 0 && <li className="rounded-full bg-white/15 px-3 py-1">Invested from salary <span className="money font-semibold">{formatINR(salary.invested)}</span></li>}
              {blocked > 0 && <li className="rounded-full bg-orange-600 px-3 py-1 font-medium text-mint-950">Blocked for IPOs <span className="money font-semibold">{formatINR(blocked)}</span></li>}
            </ul>
          )}
        </div>
      </section>

      <div className="space-y-10 lg:flex lg:flex-col lg:space-y-4">
      <section aria-label="Quick actions" className="grid grid-cols-3 gap-3 lg:grid-cols-1 lg:[&_.tile]:justify-start lg:[&_.tile]:px-5">
        <button type="button" className="tile bg-orange-600 text-mint-950" onClick={() => openForm({ type: 'expense' })}><span className="tile-icon bg-white/40"><Plus size={20} aria-hidden /></span> Add expense</button>
        <button type="button" className="tile bg-lime-100 text-mint-900" onClick={() => openForm({ type: 'income' })}><span className="tile-icon bg-white"><ArrowUpRight size={20} aria-hidden /></span> Add income</button>
        <Link to="/ipo" className="tile bg-blue-100 text-blue-800"><span className="tile-icon bg-white"><Rocket size={20} aria-hidden /></span> IPOs</Link>
      </section>

      {reminders.length > 0 && (
        <section aria-label="Coming up" className={`grid gap-3 lg:flex-1 lg:grid-cols-1 ${reminders.length > 1 ? 'sm:grid-cols-2' : ''}`}>
          {reminders.map((r) => (
            <Link key={r.key} to={r.to} className="panel flex items-start gap-3 border-orange-400/60 p-4 hover:border-orange-600">
              <span className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-full bg-orange-100 text-orange-700" aria-hidden>{r.icon}</span>
              <span className="min-w-0"><span className="block text-sm font-semibold">{r.title}</span><span className="block text-xs text-mute">{r.detail}</span></span>
            </Link>
          ))}
        </section>
      )}
      </div>
      </div>

      <ReflectionPrompts />

      {!hasEntries && (
        <EmptyState action={<button type="button" className="btn-primary" onClick={() => openForm({ type: 'income' })}>Add your salary</button>}>
          Nothing recorded yet. Add your salary or an expense and this page fills in.
        </EmptyState>
      )}

      <section aria-labelledby="where" className="space-y-5">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 id="where" className="text-xl font-semibold tracking-tight">
              Where it went
            </h2>
            <p className="mt-1 text-sm text-mute">{period.label}</p>
          </div>
          <div className="max-w-full overflow-x-auto">
            <Segmented label="Period" value={choice} onChange={setChoice} options={PERIOD_OPTIONS} />
          </div>
        </div>

        {choice === 'custom' && (
          <div className="flex flex-wrap items-end gap-3">
            <label className="block">
              <span className="mb-1.5 block text-sm text-mute">From</span>
              <input type="date" className="field" value={range.from} onChange={(e) => setCustom((c) => ({ ...c, from: e.target.value }))} />
            </label>
            <label className="block">
              <span className="mb-1.5 block text-sm text-mute">To</span>
              <input type="date" className="field" value={range.to} onChange={(e) => setCustom((c) => ({ ...c, to: e.target.value }))} />
            </label>
          </div>
        )}

        <dl className="panel grid grid-cols-2 gap-x-6 gap-y-5 p-5 sm:grid-cols-4 md:p-6">
          <Stat label="Money in" value={summary.income} tone="#10A875" />
          <Stat label="Spending" value={summary.consumption} />
          <Stat label="Invested" value={summary.investmentContributions} tone="#1272B8" />
          <Stat label="Net cash flow" value={summary.netCashFlow} tone={summary.netCashFlow < 0 ? '#D94B4B' : '#10A875'} hint="Income minus spending" />
        </dl>

        <div className="grid gap-6 lg:grid-cols-2">
          <Block title="Spending by category">
            {slices.length === 0 ? (
              <p className="text-sm text-mute">No spending in this period.</p>
            ) : (
              <div className="grid items-center gap-6 sm:grid-cols-[minmax(0,16rem)_1fr]">
                <Suspense fallback={<Skeleton className="mx-auto aspect-square w-full max-w-64" />}>
                  <CategoryDonut slices={slices} total={total} onDrill={drill} />
                </Suspense>
                <ul className="space-y-3" aria-label="Top categories">
                  {slices.map((s) => {
                    const row = (
                      <>
                        <span className="flex items-baseline justify-between gap-3 text-sm">
                          <span className="flex min-w-0 items-center gap-2">
                            <span className="size-2.5 shrink-0 rounded-sm" style={{ background: s.color }} aria-hidden />
                            <span className="truncate">{s.name}</span>
                          </span>
                          <span className="money shrink-0">
                            {formatINR(s.amount)} <span className="ml-1 text-xs text-mute">{(s.bps / 100).toFixed(0)}%</span>
                          </span>
                        </span>
                        <span className="mt-1.5 block h-1.5 overflow-hidden rounded-full bg-obsidian/70" aria-hidden>
                          <span className="block h-full rounded-full" style={{ width: `${Math.max(2, s.bps / 100)}%`, background: s.color }} />
                        </span>
                      </>
                    );
                    return (
                      <li key={s.id}>
                        {s.id === '__other' ? (
                          <div>{row}</div>
                        ) : (
                          <button type="button" onClick={() => drill(s.id)} className="block w-full rounded-lg text-left hover:opacity-80" aria-label={`${s.name}, ${formatINR(s.amount)}. See these entries`}>
                            {row}
                          </button>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}
          </Block>

          <Block title="Money in and spending by month">
            <Suspense fallback={<Skeleton />}>
              <MonthlyBars data={computed.months} />
            </Suspense>
          </Block>

          <Block title="Spending as the period went on" className="lg:col-span-2">
            <Suspense fallback={<Skeleton />}>
              <SpendTrend data={computed.trend} hasPrevious={computed.hasPrevious} />
            </Suspense>
          </Block>
        </div>

        {computed.insights.length > 0 && (
          <Panel title="Worth noticing">
            <ul className="space-y-2.5 text-sm">
              {computed.insights.map((i) => (
                <li key={i.id} className="flex gap-3">
                  <span className="mt-2 size-1.5 shrink-0 rounded-full bg-brand" aria-hidden />
                  <span>{i.text}</span>
                </li>
              ))}
            </ul>
          </Panel>
        )}
      </section>

      <NoSpendCard />

      <section aria-labelledby="pools" className="panel p-5 md:p-6">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="pools" className="text-lg font-semibold tracking-tight">Where your money sits</h2>
          <p className="text-sm text-mute">Net worth <span className="money ml-1 text-base font-semibold text-ink">{formatINR(worth.netWorth)}</span></p>
        </div>
        <ul className="mt-3 divide-y divide-hairline">
          {POOLS.map((p) => (
            <li key={p.id} className="flex items-center justify-between py-3">
              <span className="flex items-center gap-3 text-sm">
                <span className="size-2 rounded-full" style={{ background: POOL_COLOR[p.id] }} aria-hidden />
                {p.name}
                {p.id === 'investments' && portfolio.unrealised !== 0 && <span className="text-xs text-mute">includes {formatINR(portfolio.unrealised, { showSign: true })} unrealised</span>}
              </span>
              <span className="money text-lg">{formatINR(worth.pools[p.id])}</span>
            </li>
          ))}
          {worth.totalLiabilities !== 0 && (
            <li className="flex items-center justify-between py-3">
              <Link to="/debts" className="flex items-center gap-3 text-sm hover:underline">
                <span className="size-2 rounded-full" style={{ background: '#C95A13' }} aria-hidden />
                Owed
                <span className="text-xs text-mute">see Debts</span>
              </Link>
              <span className="money text-lg" style={{ color: '#C95A13' }}>−{formatINR(worth.totalLiabilities)}</span>
            </li>
          )}
        </ul>
      </section>

      <section aria-labelledby="recent">
        <div className="mb-3 flex items-baseline justify-between">
          <h2 id="recent" className="text-lg font-semibold tracking-tight">
            Recent activity
          </h2>
          <Link to="/activity" className="text-sm text-brand underline-offset-4 hover:underline">
            See all activity
          </Link>
        </div>
        {recent.length === 0 ? (
          <p className="panel p-5 text-sm text-mute">Nothing here yet. Add an expense or your salary to get started.</p>
        ) : (
          <div className="swipe-row swipe-sm-grid">
            {recent.map((tx) => (
              <div key={tx.id} className="w-[72vw] max-w-72 sm:w-auto sm:max-w-none">
                <TxCard tx={tx} category={tx.categoryId ? books.categoryById.get(tx.categoryId) : undefined} />
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

