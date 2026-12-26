import { ChevronDown, Plus } from 'lucide-react';
import { useMemo, useState } from 'react';
import { addDays, dateLabel, monthEnd, monthLabel, monthStart, monthKeyOf, weekdayShort } from '../domain/dates';
import { setDayFlag } from '../data/actions';
import { dayAggregates, monthGrid, weekdayHeaders, yearMonths } from '../domain/calendar';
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

type View = 'classic' | 'list';
const VIEW_KEY = 'ft-calendar-view-2';
const EMPTY_KEY = 'ft-calendar-empty-dates';

function loadView(): View {
  try {
    return localStorage.getItem(VIEW_KEY) === 'list' ? 'list' : 'classic';
  } catch {
    return 'classic';
  }
}
function loadEmpty(): boolean {
  try {
    return localStorage.getItem(EMPTY_KEY) === '1';
  } catch {
    return false;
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
  const [showEmpty, setShowEmpty] = useState(loadEmpty);
  const [openDates, setOpenDates] = useState<Set<string>>(() => new Set([today]));

  const changeView = (v: View) => {
    setView(v);
    try {
      localStorage.setItem(VIEW_KEY, v);
    } catch {
      /* the choice just isn't remembered */
    }
  };

  const changeEmpty = (on: boolean) => {
    setShowEmpty(on);
    try {
      localStorage.setItem(EMPTY_KEY, on ? '1' : '0');
    } catch {
      /* not remembered */
    }
  };
  const toggleDate = (d: string) => setOpenDates((cur) => { const n = new Set(cur); if (n.has(d)) n.delete(d); else n.add(d); return n; });
  const addOn = (d: string) => openForm({ type: 'expense', draft: { type: 'expense', date: d, time: '12:00', status: 'posted' } });

  const from = monthStart(month);
  const to = monthEnd(month);
  const grid = useMemo(() => monthGrid(month), [month]);
  const aggs = useMemo(() => dayAggregates(books.ledger, books.visible, grid[0][0].date, grid[grid.length - 1][6].date), [books.ledger, books.visible, grid]);
  const summary = useMemo(() => summarizePeriod(books.ledger, from, to), [books.ledger, from, to]);

  const trackingStart = books.settings?.trackingStart ?? '2026-09-01';
  const quiet = useMemo(
    () => noSpendDays(books.visible, books.dayflags, addDays(from, -30), to, today, trackingStart),
    [books.visible, books.dayflags, from, to, today, trackingStart],
  );
  const run = useMemo(() => streaks(quiet, today), [quiet, today]);
  const gold = useMemo(() => streakDates(run.runs), [run.runs]);
  const quietInMonth = [...quiet].filter((d) => d >= from && d <= to).length;

  // The Date List shows exactly the entries the grid does: everything on the book for that date.
  const byDate = useMemo(() => {
    const m = new Map<string, typeof books.visible>();
    for (const t of books.visible) {
      if (t.date < from || t.date > to) continue;
      const list = m.get(t.date) ?? [];
      list.push(t);
      m.set(t.date, list);
    }
    for (const list of m.values()) list.sort((a, b) => a.time.localeCompare(b.time));
    return m;
  }, [books.visible, from, to]);
  const listDates = useMemo(() => {
    const out: string[] = [];
    for (let d = to; d >= from; d = addDays(d, -1)) if (showEmpty || byDate.has(d)) out.push(d);
    return out;
  }, [byDate, from, to, showEmpty]);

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
            <Segmented label="Calendar style" value={view} onChange={changeView} options={[{ id: 'classic', label: 'Classic' }, { id: 'list', label: 'Date list' }]} />
            <MonthSwitch month={month} onChange={setMonth} onPick={() => { setPickYear(Number(month.slice(0, 4))); setPicking(true); }} />
          </>
        }
      />

      <dl className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        <Stat label="Money in" value={summary.income} tone="#10A875" />
        <Stat label="Spending" value={summary.consumption} />
        <Stat label="Invested" value={summary.investmentContributions} tone="#1272B8" />
        <Stat label="Longest no-spend run" value={`${run.longest} ${run.longest === 1 ? 'day' : 'days'}`} tone={run.longest >= 3 ? '#B8860B' : undefined} />
      </dl>

      {view === 'classic' && (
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
                        const streak = gold.has(date);
            const q = quiet.has(date);
            return (
              <button
                key={date}
                type="button"
                role="gridcell"
                aria-label={dayLabel(date)}
                onClick={() => setDay(date)}
                className={`relative flex min-h-[3.6rem] flex-col rounded-xl border p-1.5 text-left transition-colors sm:min-h-[5.6rem] sm:p-2 ${inMonth ? 'bg-surface hover:border-brand/40' : 'bg-transparent opacity-35'} ${isToday ? 'border-brand ring-1 ring-brand' : 'border-hairline'}`}
              >
                <span className={`text-xs font-semibold ${isToday ? 'text-brand' : ''}`}>{Number(date.slice(8))}</span>
                {q && inMonth && <span className={`absolute right-1.5 top-1.5 size-1.5 rounded-full ${streak ? 'bg-reward' : 'bg-mute/50'}`} aria-hidden />}
                <span className="mt-auto space-y-0.5 text-[10px] leading-tight sm:text-[11px]" aria-hidden>
                  {a && a.income > 0 && <span className="money block text-emerald">+{compactINR(a.income)}</span>}
                  {a && a.spent > 0 && <span className="money block">−{compactINR(a.spent)}</span>}
                  {a && a.pending > 0 && <span className="block text-amber">{a.pending} due</span>}
                </span>
              </button>
            );
          })}
        </div>
        <p className="mt-3 flex flex-wrap gap-x-5 gap-y-1 px-1 text-xs text-mute">
          <span><span className="money mr-1.5 text-emerald">+₹</span>Money in</span>
          <span><span className="money mr-1.5">−₹</span>Spending</span>
          <span><span className="mr-1.5 inline-block size-1.5 rounded-full bg-reward" />Part of a 3+ day no-spend run</span>
          <span><span className="mr-1.5 inline-block size-2 rounded-sm border border-brand" />Today</span>
        </p>
      </div>
      )}

      {view === 'list' && (
        <section aria-label="Entries by date" className="space-y-2">
          <label className="flex items-center gap-2 text-sm text-mute">
            <input type="checkbox" checked={showEmpty} onChange={(e) => changeEmpty(e.target.checked)} />
            Show dates with no transactions
          </label>
          {listDates.length === 0 && <p className="panel p-5 text-sm text-mute">Nothing recorded in {monthLabel(month)}. Turn on “Show dates with no transactions” to add an entry on any day.</p>}
          {listDates.map((d) => {
            const list = byDate.get(d) ?? [];
            const a = aggs.get(d);
            const isOpen = openDates.has(d);
            return (
              <div key={d} className={`panel overflow-hidden ${d === today ? 'border-brand' : ''}`}>
                <div className="flex items-center gap-1 bg-blue-100/60 pr-3">
                  <button type="button" aria-expanded={isOpen} aria-controls={`date-${d}`} onClick={() => toggleDate(d)} className="flex min-w-0 flex-1 items-center gap-3 px-4 py-3 text-left">
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-semibold">{weekdayShort(d)} {dateLabel(d)}{d === today ? ' · Today' : ''}</span>
                      <span className="block text-xs text-mute">{list.length === 0 ? 'No transactions' : `${list.length} ${list.length === 1 ? 'entry' : 'entries'}`}</span>
                    </span>
                    <span className="text-right text-xs">
                      {a && a.income > 0 && <span className="money block text-emerald">+{formatINR(a.income)}</span>}
                      {a && a.spent > 0 && <span className="money block">−{formatINR(a.spent)}</span>}
                    </span>
                  </button>
                  <button type="button" aria-label={`Add an entry on ${dateLabel(d)}`} onClick={() => addOn(d)} className="grid size-9 shrink-0 place-items-center rounded-full bg-orange-600 text-blue-950 hover:bg-orange-400">
                    <Plus size={18} strokeWidth={2.4} aria-hidden />
                  </button>
                  <button type="button" tabIndex={-1} aria-hidden onClick={() => toggleDate(d)} className="grid size-9 shrink-0 place-items-center rounded-full text-ink hover:bg-white/60">
                    <ChevronDown size={20} className={`transition-transform ${isOpen ? '' : '-rotate-90'}`} aria-hidden />
                  </button>
                </div>
                {isOpen && (
                  <div id={`date-${d}`} className="p-3">
                    {list.length === 0 ? (
                      <p className="px-1 py-2 text-sm text-mute">Nothing recorded on this day.</p>
                    ) : (
                      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                        {list.map((tx) => (
                          <TxCard key={tx.id} tx={tx} category={tx.categoryId ? books.categoryById.get(tx.categoryId) : undefined} />
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </section>
      )}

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
                className={`rounded-xl border px-3 py-3 text-sm ${m === month ? 'border-brand bg-brand/10 text-brand' : m === monthKeyOf(today) ? 'border-brand/40' : 'border-hairline hover:border-brand/30'}`}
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
              <div className="grid gap-3">
                {dayTxs.map((tx) => (
                  <TxCard key={tx.id} tx={tx} category={tx.categoryId ? books.categoryById.get(tx.categoryId) : undefined} onDone={() => setDay(null)} />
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
                addOn(d);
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
