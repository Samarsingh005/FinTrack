import { Plus } from 'lucide-react';
import { useMemo, useState } from 'react';
import { addDays, dateLabel, monthEnd, monthLabel, monthStart, monthKeyOf, weekdayShort } from '../domain/dates';
import { setDayFlag } from '../data/actions';
import { barScale, dayAggregates, monthGrid, weekdayHeaders, yearMonths } from '../domain/calendar';
import { noSpendDays, streakDates, streaks } from '../domain/nospend';
import { formatINR } from '../domain/money';
import { summarizePeriod } from '../domain/ledger';
import { useBooks, useToday } from '../hooks/useBooks';
import { useApp } from '../state';
import { useUi } from '../state/ui';
import { compactINR } from '../ui/format';
import { MonthSwitch, PageHeader, Segmented, Stat } from '../ui/kit';
import { Modal } from '../ui/Modal';
import { TxCard } from '../ui/TxCard';

type View = 'bars' | 'classic';
const VIEW_KEY = 'ft-calendar-view';

function loadView(): View {
  try {
    return localStorage.getItem(VIEW_KEY) === 'classic' ? 'classic' : 'bars';
  } catch {
    return 'bars';
  }
}

export function CalendarPage() {
  const books = useBooks();
  const today = useToday();
  const repo = useApp((s) => s.repo);
  const openForm = useUi((s) => s.openForm);
  const [month, setMonth] = useState(() => monthKeyOf(today));
  const [view, setView] = useState<View>(loadView);
  const [picking, setPicking] = useState(false);
  const [pickYear, setPickYear] = useState(() => Number(month.slice(0, 4)));
  const [day, setDay] = useState<string | null>(null);

  const changeView = (v: View) => {
    setView(v);
    try {
      localStorage.setItem(VIEW_KEY, v);
    } catch {
      /* the choice just isn't remembered */
    }
  };

  const from = monthStart(month);
  const to = monthEnd(month);
  const grid = useMemo(() => monthGrid(month), [month]);
  const aggs = useMemo(() => dayAggregates(books.ledger, books.visible, grid[0][0].date, grid[grid.length - 1][6].date), [books.ledger, books.visible, grid]);
  const scale = useMemo(() => barScale(aggs.values()), [aggs]);
  const summary = useMemo(() => summarizePeriod(books.ledger, from, to), [books.ledger, from, to]);

  const trackingStart = books.settings?.trackingStart ?? '2026-09-01';
  const quiet = useMemo(
    () => noSpendDays(books.visible, books.dayflags, addDays(from, -30), to, today, trackingStart),
    [books.visible, books.dayflags, from, to, today, trackingStart],
  );
  const run = useMemo(() => streaks(quiet, today), [quiet, today]);
  const gold = useMemo(() => streakDates(run.runs), [run.runs]);
  const quietInMonth = [...quiet].filter((d) => d >= from && d <= to).length;

  const dayTxs = day ? books.visible.filter((t) => t.date === day).sort((a, b) => a.time.localeCompare(b.time)) : [];
  const dayFlag = day ? books.dayflags.find((f) => f.date === day)?.kind : undefined;
  const dayIsQuiet = day ? quiet.has(day) : false;
  const dayPast = day ? day < today : false;

  const dayLabel = (date: string) => {
    const a = aggs.get(date);
    const parts: string[] = [dateLabel(date)];
    if (a?.spent) parts.push(`spent ${formatINR(a.spent)}`);
    if (a?.income) parts.push(`received ${formatINR(a.income)}`);
    if (a?.pending) parts.push(`${a.pending} pending`);
    if (quiet.has(date)) parts.push('no spending');
    return parts.join(', ');
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Calendar"
        subtitle={`${monthLabel(month)}: ${formatINR(summary.consumption)} spent, ${quietInMonth} no-spend ${quietInMonth === 1 ? 'day' : 'days'}`}
        actions={
          <>
            <Segmented label="Calendar style" value={view} onChange={changeView} options={[{ id: 'bars', label: 'Bars' }, { id: 'classic', label: 'Classic' }]} />
            <MonthSwitch month={month} onChange={setMonth} onPick={() => { setPickYear(Number(month.slice(0, 4))); setPicking(true); }} />
          </>
        }
      />

      <dl className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        <Stat label="Money in" value={summary.income} tone="#35C98A" />
        <Stat label="Spending" value={summary.consumption} />
        <Stat label="Invested" value={summary.investmentContributions} tone="#D6B56D" />
        <Stat label="Longest no-spend run" value={`${run.longest} ${run.longest === 1 ? 'day' : 'days'}`} tone={run.longest >= 3 ? '#D6B56D' : undefined} />
      </dl>

      <div className="panel p-2 sm:p-4">
        <div className="grid grid-cols-7 gap-1 pb-1 text-center text-[11px] text-mute sm:gap-1.5">
          {weekdayHeaders().map((d) => (
            <span key={d}>{d}</span>
          ))}
        </div>
        <div className="grid grid-cols-7 gap-1 sm:gap-1.5" role="grid" aria-label={`${monthLabel(month)} calendar`}>
          {grid.flat().map(({ date, inMonth }) => {
            const a = aggs.get(date);
            const isToday = date === today;
            const bars = scale(a);
            const streak = gold.has(date);
            const q = quiet.has(date);
            return (
              <button
                key={date}
                type="button"
                role="gridcell"
                aria-label={dayLabel(date)}
                onClick={() => setDay(date)}
                className={`relative flex min-h-[3.6rem] flex-col rounded-xl border p-1.5 text-left transition-colors sm:min-h-[5.6rem] sm:p-2 ${inMonth ? 'bg-obsidian/40 hover:border-gold/30' : 'bg-transparent opacity-35'} ${isToday ? 'border-gold ring-1 ring-gold' : 'border-hairline'}`}
              >
                <span className={`text-xs font-semibold ${isToday ? 'text-gold' : ''}`}>{Number(date.slice(8))}</span>
                {q && inMonth && <span className={`absolute right-1.5 top-1.5 size-1.5 rounded-full ${streak ? 'bg-gold' : 'bg-mute/50'}`} aria-hidden />}
                {view === 'bars' ? (
                  <span className="mt-auto flex h-7 items-end gap-1 sm:h-12" aria-hidden>
                    <span className="w-full rounded-sm bg-emerald/80" style={{ height: `${Math.max(bars.income ? 12 : 0, bars.income * 100)}%` }} />
                    <span className="w-full rounded-sm bg-ink/70" style={{ height: `${Math.max(bars.spent ? 12 : 0, bars.spent * 100)}%` }} />
                  </span>
                ) : (
                  <span className="mt-auto space-y-0.5 text-[10px] leading-tight sm:text-[11px]" aria-hidden>
                    {a && a.income > 0 && <span className="money block text-emerald">+{compactINR(a.income)}</span>}
                    {a && a.spent > 0 && <span className="money block">−{compactINR(a.spent)}</span>}
                    {a && a.pending > 0 && <span className="block text-amber">{a.pending} due</span>}
                  </span>
                )}
              </button>
            );
          })}
        </div>
        <p className="mt-3 flex flex-wrap gap-x-5 gap-y-1 px-1 text-xs text-mute">
          <span><span className="mr-1.5 inline-block size-2 rounded-sm bg-emerald/80" />Money in</span>
          <span><span className="mr-1.5 inline-block size-2 rounded-sm bg-ink/70" />Spending</span>
          <span><span className="mr-1.5 inline-block size-1.5 rounded-full bg-gold" />Part of a 3+ day no-spend run</span>
          <span><span className="mr-1.5 inline-block size-2 rounded-sm border border-gold" />Today</span>
        </p>
      </div>

      <Modal open={picking} title="Choose a month" onClose={() => setPicking(false)}>
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <button type="button" className="btn-quiet" aria-label="Previous year" onClick={() => setPickYear((y) => y - 1)}>‹</button>
            <span className="font-display text-lg">{pickYear}</span>
            <button type="button" className="btn-quiet" aria-label="Next year" onClick={() => setPickYear((y) => y + 1)}>›</button>
          </div>
          <div className="grid grid-cols-3 gap-2">
            {yearMonths(pickYear).map((m) => (
              <button
                key={m}
                type="button"
                aria-pressed={m === month}
                onClick={() => { setMonth(m); setPicking(false); }}
                className={`rounded-xl border px-3 py-3 text-sm ${m === month ? 'border-gold bg-gold/10 text-gold' : m === monthKeyOf(today) ? 'border-gold/40' : 'border-hairline hover:border-gold/30'}`}
              >
                {monthLabel(m, false).slice(0, 3)}
              </button>
            ))}
          </div>
        </div>
      </Modal>

      <Modal open={day !== null} title={day ? `${weekdayShort(day)} ${dateLabel(day)}` : 'Day'} onClose={() => setDay(null)}>
        {day && (
          <div className="space-y-5">
            {dayTxs.length === 0 ? (
              <p className="text-sm text-mute">Nothing recorded on this day.</p>
            ) : (
              <div className="grid grid-cols-2 gap-3">
                {dayTxs.map((tx) => (
                  <TxCard key={tx.id} tx={tx} category={tx.categoryId ? books.categoryById.get(tx.categoryId) : undefined} onOpen={(t) => { setDay(null); useUi.getState().openDetail(t.id); }} />
                ))}
              </div>
            )}
            {dayPast && day >= trackingStart && repo && (
              <div className="rounded-xl bg-elevated px-4 py-3 text-sm">
                <p>{dayIsQuiet ? (dayFlag === 'no_spend' ? 'You marked this as a no-spend day.' : 'No spending was recorded, so this counts as a no-spend day.') : dayFlag === 'spend' ? 'You marked that you did spend on this day.' : 'There is spending on this day.'}</p>
                <div className="mt-2 flex flex-wrap gap-2">
                  {dayIsQuiet ? (
                    <button type="button" className="btn-quiet" onClick={() => void setDayFlag(repo, day, 'spend')}>I did spend</button>
                  ) : (
                    <button type="button" className="btn-quiet" onClick={() => void setDayFlag(repo, day, 'no_spend')}>Count as no-spend</button>
                  )}
                  {dayFlag && <button type="button" className="btn-quiet" onClick={() => void setDayFlag(repo, day, null)}>Go back to automatic</button>}
                </div>
              </div>
            )}
            <button
              type="button"
              className="btn-primary w-full"
              onClick={() => {
                const d = day;
                setDay(null);
                openForm({ type: 'expense', draft: { type: 'expense', date: d, time: '12:00', status: 'posted' } });
              }}
            >
              <Plus size={16} aria-hidden /> Add an entry on {dateLabel(day)}
            </button>
          </div>
        )}
      </Modal>
    </div>
  );
}
