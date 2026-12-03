import { useMemo } from 'react';
import { Bar, BarChart, CartesianGrid, Cell, Line, LineChart, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { dateLabel, monthLabel } from '../../domain/dates';
import { formatINR, type Paise } from '../../domain/money';
import { compactINR } from '../../ui/format';
import { OTHER_ID, type Slice, type TrendPoint } from './chartData';
import type { MonthPoint } from '../../domain/reports';

/**
 * The three charts, in one file so Recharts loads only when the dashboard asks for it.
 * Colour never carries meaning alone: every chart has a legend or labelled list beside it and a
 * visually hidden data table, and marks are separated by a 2px gap in the surface colour.
 */

const SURFACE = '#171B22';
const GRID = 'rgba(244, 241, 234, 0.08)';
const TICK = { fill: '#9AA3AE', fontSize: 11 };
const INCOME = '#35C98A';
const SPEND = '#F4F1EA';

const reduceMotion = (): boolean => typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

interface TipProps<T> {
  active?: boolean;
  payload?: { payload: T }[];
  children: (row: T) => React.ReactNode;
}

function Tip<T>({ active, payload, children }: TipProps<T>) {
  if (!active || !payload?.length) return null;
  return <div className="rounded-xl border border-hairline bg-elevated px-3 py-2 text-xs shadow-lift">{children(payload[0].payload)}</div>;
}

function Swatch({ color, dashed }: { color: string; dashed?: boolean }) {
  return <span className="inline-block h-0.5 w-4 align-middle" style={{ background: dashed ? 'transparent' : color, borderTop: dashed ? `2px dashed ${color}` : undefined }} aria-hidden />;
}

// ---- Spending by category ------------------------------------------------------------------------

export function CategoryDonut({ slices, total, onDrill }: { slices: Slice[]; total: Paise; onDrill: (id: string) => void }) {
  const summary = `Spending by category, ${formatINR(total)} in total. ${slices.map((s) => `${s.name} ${formatINR(s.amount)}, ${(s.bps / 100).toFixed(0)}%`).join('. ')}.`;
  return (
    <div className="relative mx-auto aspect-square w-full max-w-64">
      <div role="img" aria-label={summary} className="size-full">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie data={slices} dataKey="amount" nameKey="name" innerRadius="64%" outerRadius="100%" paddingAngle={slices.length > 1 ? 2 : 0} stroke={SURFACE} strokeWidth={2} startAngle={90} endAngle={-270} isAnimationActive={!reduceMotion()} animationDuration={500}>
              {slices.map((s) => (
                <Cell key={s.id} fill={s.color} cursor={s.id === OTHER_ID ? 'default' : 'pointer'} onClick={() => s.id !== OTHER_ID && onDrill(s.id)} />
              ))}
            </Pie>
            <Tooltip content={<Tip<Slice>>{(s) => <><p className="font-semibold">{s.name}</p><p className="money">{formatINR(s.amount)} · {(s.bps / 100).toFixed(0)}%</p></>}</Tip>} />
          </PieChart>
        </ResponsiveContainer>
      </div>
      <div className="pointer-events-none absolute inset-0 grid place-items-center text-center">
        <div>
          <p className="text-xs text-mute">Spent</p>
          <p className="money text-xl">{formatINR(total)}</p>
        </div>
      </div>
      <table className="sr-only">
        <caption>Spending by category</caption>
        <thead><tr><th>Category</th><th>Amount</th><th>Share</th></tr></thead>
        <tbody>{slices.map((s) => <tr key={s.id}><td>{s.name}</td><td>{formatINR(s.amount)}</td><td>{(s.bps / 100).toFixed(0)}%</td></tr>)}</tbody>
      </table>
    </div>
  );
}

// ---- Income vs spending by month -----------------------------------------------------------------

export function MonthlyBars({ data }: { data: (MonthPoint & { label: string })[] }) {
  const summary = `Money in and spending by month. ${data.map((d) => `${monthLabel(d.month)}: in ${formatINR(d.income)}, spent ${formatINR(d.spent)}`).join('. ')}.`;
  return (
    <figure>
      <div role="img" aria-label={summary} className="h-56 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} margin={{ top: 8, right: 4, bottom: 0, left: 0 }} barGap={2} barCategoryGap="28%">
            <CartesianGrid vertical={false} stroke={GRID} />
            <XAxis dataKey="label" tick={TICK} tickLine={false} axisLine={{ stroke: GRID }} interval={0} />
            <YAxis tick={TICK} tickLine={false} axisLine={false} width={48} tickFormatter={(v: number) => compactINR(v)} />
            <Tooltip cursor={{ fill: 'rgba(244,241,234,0.05)' }} content={<Tip<MonthPoint & { label: string }>>{(d) => <><p className="font-semibold">{monthLabel(d.month)}</p><p className="money" style={{ color: INCOME }}>In {formatINR(d.income)}</p><p className="money">Spent {formatINR(d.spent)}</p></>}</Tip>} />
            <Bar dataKey="income" name="Money in" fill={INCOME} radius={[4, 4, 0, 0]} isAnimationActive={false} stroke={SURFACE} strokeWidth={0} maxBarSize={22} />
            <Bar dataKey="spent" name="Spending" fill={SPEND} fillOpacity={0.78} radius={[4, 4, 0, 0]} isAnimationActive={false} maxBarSize={22} />
          </BarChart>
        </ResponsiveContainer>
      </div>
      <figcaption className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-xs text-mute">
        <span><span className="mr-1.5 inline-block size-2 rounded-sm" style={{ background: INCOME }} aria-hidden />Money in</span>
        <span><span className="mr-1.5 inline-block size-2 rounded-sm" style={{ background: SPEND, opacity: 0.78 }} aria-hidden />Spending</span>
      </figcaption>
      <table className="sr-only">
        <caption>Money in and spending by month</caption>
        <thead><tr><th>Month</th><th>Money in</th><th>Spending</th></tr></thead>
        <tbody>{data.map((d) => <tr key={d.month}><td>{monthLabel(d.month)}</td><td>{formatINR(d.income)}</td><td>{formatINR(d.spent)}</td></tr>)}</tbody>
      </table>
    </figure>
  );
}

// ---- Running spend ------------------------------------------------------------------------------

export function SpendTrend({ data, hasPrevious }: { data: TrendPoint[]; hasPrevious: boolean }) {
  const last = [...data].reverse().find((d) => d.current !== null);
  const summary = `Running total of spending through the period${last ? `, ${formatINR(last.current ?? 0)} by ${dateLabel(last.date)}` : ''}${hasPrevious ? ', compared with the previous period' : ''}.`;
  const rows = useMemo(() => data.filter((_, i) => i % Math.max(1, Math.ceil(data.length / 12)) === 0), [data]);
  return (
    <figure>
      <div role="img" aria-label={summary} className="h-56 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
            <CartesianGrid vertical={false} stroke={GRID} />
            <XAxis dataKey="day" tick={TICK} tickLine={false} axisLine={{ stroke: GRID }} minTickGap={24} />
            <YAxis tick={TICK} tickLine={false} axisLine={false} width={48} tickFormatter={(v: number) => compactINR(v)} />
            <Tooltip content={<Tip<TrendPoint>>{(d) => <><p className="font-semibold">Day {d.day}</p>{d.current !== null && <p className="money">{dateLabel(d.date)}: {formatINR(d.current)}</p>}{hasPrevious && d.previous !== null && d.previousDate && <p className="money text-mute">{dateLabel(d.previousDate)}: {formatINR(d.previous)}</p>}</>}</Tip>} />
            {hasPrevious && <Line dataKey="previous" name="Previous period" stroke="#9AA3AE" strokeWidth={2} strokeDasharray="5 4" dot={false} isAnimationActive={false} connectNulls={false} />}
            <Line dataKey="current" name="This period" stroke={SPEND} strokeWidth={2} dot={false} activeDot={{ r: 4, stroke: SURFACE, strokeWidth: 2 }} isAnimationActive={false} connectNulls={false} />
          </LineChart>
        </ResponsiveContainer>
      </div>
      <figcaption className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-xs text-mute">
        <span><Swatch color={SPEND} /> <span className="ml-1">This period</span></span>
        {hasPrevious && <span><Swatch color="#9AA3AE" dashed /> <span className="ml-1">Previous period</span></span>}
      </figcaption>
      <table className="sr-only">
        <caption>Running total of spending</caption>
        <thead><tr><th>Day</th><th>This period</th>{hasPrevious && <th>Previous period</th>}</tr></thead>
        <tbody>{rows.map((d) => <tr key={d.day}><td>{d.day}</td><td>{d.current === null ? '' : formatINR(d.current)}</td>{hasPrevious && <td>{d.previous === null ? '' : formatINR(d.previous)}</td>}</tr>)}</tbody>
      </table>
    </figure>
  );
}
