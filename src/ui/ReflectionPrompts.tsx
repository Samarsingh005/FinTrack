import { useState } from 'react';
import { setNotice, setReflection } from '../data/actions';
import { dateLabel } from '../domain/dates';
import { formatINR } from '../domain/money';
import { dueReflections, snoozeUntil } from '../domain/reflections';
import { REFLECTIONS, type Reflection } from '../domain/types';
import { useBooks, useToday } from '../hooks/useBooks';
import { useApp } from '../state';
import { hiddenNoticeKeys } from './notices/hidden';
import { toast } from './Toast';

/** Large purchases a month old, asked once: was it worth it? Renders nothing when there is nothing to ask. */
export function ReflectionPrompts() {
  const books = useBooks();
  const today = useToday();
  const repo = useApp((s) => s.repo);
  const [busy, setBusy] = useState<string | null>(null);

  if (books.loading || !repo || books.settings?.notifyReflection === false) return null;
  const hidden = hiddenNoticeKeys(books.notices, Date.now());
  const due = dueReflections(books.visible, books.settings, today).filter((t) => !hidden.has(`reflect:${t.id}`)).slice(0, 3);
  if (due.length === 0) return null;

  const answer = async (id: string, value: Reflection) => {
    setBusy(id);
    try {
      await setReflection(repo, id, value);
      toast('Thanks, noted.');
    } finally {
      setBusy(null);
    }
  };

  return (
    <section aria-labelledby="reflect" className="panel p-5 md:p-6">
      <h2 id="reflect" className="font-display text-xl">A month on: was it worth it?</h2>
      <ul className="mt-4 grid gap-3 md:grid-cols-3">
        {due.map((t) => (
          <li key={t.id} className="flex flex-col gap-3 rounded-xl border border-hairline bg-obsidian/40 p-3">
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold">{t.title || books.categoryById.get(t.categoryId ?? '')?.name || 'Purchase'}</p>
              <p className="text-xs text-mute">{dateLabel(t.date)}</p>
              <p className="money mt-1 text-lg">{formatINR(t.amount as number)}</p>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {REFLECTIONS.map((r) => (
                <button key={r.id} type="button" disabled={busy === t.id} className="btn-quiet !px-3 !py-1.5 text-xs" title={r.hint} onClick={() => void answer(t.id, r.id)}>
                  {r.name}
                </button>
              ))}
            </div>
            <button type="button" className="self-start text-xs text-mute hover:text-ink" onClick={() => void setNotice(repo, `reflect:${t.id}`, 'snoozed', snoozeUntil(Date.now(), 7))}>
              Not now
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
