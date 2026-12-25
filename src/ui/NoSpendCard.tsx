import { useMemo, useState } from 'react';
import { setDayFlag } from '../data/actions';
import { dateLabel, weekdayShort } from '../domain/dates';
import { useBooks, useToday } from '../hooks/useBooks';
import { useApp } from '../state';
import { Modal } from './Modal';
import { Panel } from './kit';
import { buildNoSpend, type CellState } from './notices/strip';

const CELL: Record<CellState, string> = {
  streak: 'bg-reward',
  quiet: 'bg-mute/45',
  spent: 'border border-hairline bg-transparent',
  before: 'bg-transparent opacity-30 border border-dashed border-hairline',
  today: 'border border-dashed border-brand bg-transparent',
};

/** Days with nothing spent, and the runs they form. Detected automatically; a tap lets you overrule a day. */
export function NoSpendCard() {
  const books = useBooks();
  const today = useToday();
  const repo = useApp((s) => s.repo);
  const [day, setDay] = useState<string | null>(null);
  const start = books.settings?.trackingStart ?? '2026-09-01';

  const model = useMemo(() => buildNoSpend({ txs: books.visible, flags: books.dayflags, today, trackingStart: start }), [books.visible, books.dayflags, today, start]);
  const flag = day ? books.dayflags.find((f) => f.date === day)?.kind : undefined;
  const isQuiet = day ? model.quiet.has(day) : false;

  if (books.loading) return null;

  const streakText = model.current >= 1 ? `${model.current} ${model.current === 1 ? 'day' : 'days'}` : 'None right now';

  return (
    <Panel title="No-spend days">
      <dl className="grid grid-cols-3 gap-4">
        <div>
          <dt className="text-xs text-mute">Current streak</dt>
          <dd className="money mt-1 text-xl" style={{ color: model.current >= 3 ? '#B8860B' : undefined }}>{streakText}</dd>
        </div>
        <div>
          <dt className="text-xs text-mute">Longest</dt>
          <dd className="money mt-1 text-xl">{model.longest} {model.longest === 1 ? 'day' : 'days'}</dd>
        </div>
        <div>
          <dt className="text-xs text-mute">This month</dt>
          <dd className="money mt-1 text-xl">{model.monthCount} {model.monthCount === 1 ? 'day' : 'days'}</dd>
        </div>
      </dl>

      <ul className="mt-5 flex flex-wrap gap-1" aria-label="The last 30 days">
        {model.cells.map((c) => (
          <li key={c.date}>
            {c.tappable ? (
              <button type="button" aria-label={c.label} title={c.label} onClick={() => setDay(c.date)} className={`block size-4 rounded-[5px] sm:size-5 ${CELL[c.state]}`} />
            ) : (
              <span role="img" aria-label={c.label} title={c.label} className={`block size-4 rounded-[5px] sm:size-5 ${CELL[c.state]}`} />
            )}
          </li>
        ))}
      </ul>
      <p className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-mute">
        <span><span className="mr-1.5 inline-block size-2 rounded-sm bg-reward" />3 or more in a row</span>
        <span><span className="mr-1.5 inline-block size-2 rounded-sm bg-mute/45" />No spending</span>
        <span><span className="mr-1.5 inline-block size-2 rounded-sm border border-hairline" />Spent</span>
      </p>
      {!model.todaySpent && <p className="mt-3 text-xs text-mute">Nothing spent yet today. It counts as a no-spend day once the day ends.</p>}

      <Modal open={day !== null} title={day ? `${weekdayShort(day)} ${dateLabel(day)}` : 'Day'} onClose={() => setDay(null)}>
        {day && repo && (
          <div className="space-y-4">
            <p className="text-sm">
              {isQuiet
                ? flag === 'no_spend' ? 'You marked this as a no-spend day.' : 'Nothing was spent, so this counts as a no-spend day.'
                : flag === 'spend' ? 'You marked that you did spend on this day.' : 'There is spending recorded on this day.'}
            </p>
            <div className="flex flex-wrap gap-2">
              {isQuiet ? (
                <button type="button" className="btn-quiet" onClick={() => void setDayFlag(repo, day, 'spend').then(() => setDay(null))}>I did spend</button>
              ) : (
                <button type="button" className="btn-quiet" onClick={() => void setDayFlag(repo, day, 'no_spend').then(() => setDay(null))}>Count as no-spend</button>
              )}
              {flag && <button type="button" className="btn-quiet" onClick={() => void setDayFlag(repo, day, null).then(() => setDay(null))}>Go back to automatic</button>}
            </div>
          </div>
        )}
      </Modal>
    </Panel>
  );
}
