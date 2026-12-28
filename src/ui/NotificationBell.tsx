import { Bell } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { setNotice, setReflection } from '../data/actions';
import { formatINR, type Paise } from '../domain/money';
import { deriveNotices, type Notice } from '../domain/notices';
import { DEFAULT_REFLECTION_THRESHOLD, REFLECTIONS } from '../domain/types';
import { useBooks, useToday } from '../hooks/useBooks';
import { useApp } from '../state';
import { MoneyField } from './kit';
import { Modal } from './Modal';
import { toast } from './Toast';

const DAY = 86_400_000;

function Settings() {
  const books = useBooks();
  const repo = useApp((s) => s.repo);
  const s = books.settings;
  const [threshold, setThreshold] = useState<Paise | null>(s?.reflectionThreshold ?? DEFAULT_REFLECTION_THRESHOLD);
  const [ok, setOk] = useState(true);
  if (!repo) return null;

  return (
    <section aria-labelledby="notif-settings" className="space-y-3 border-t border-hairline pt-4">
      <h3 id="notif-settings" className="text-sm text-mute">Notification settings</h3>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={s?.notifyBudget !== false} onChange={(e) => void repo.updateSettings({ notifyBudget: e.target.checked })} />
        Tell me when a budget reaches 100%
      </label>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={s?.notifyReflection !== false} onChange={(e) => void repo.updateSettings({ notifyReflection: e.target.checked })} />
        Ask me about large purchases after a month
      </label>
      <div className="flex items-end gap-2">
        <MoneyField className="flex-1" label="Ask about purchases of at least (₹)" value={threshold} onChange={(v, valid) => { setThreshold(v); setOk(valid); }} />
        <button
          type="button"
          className="btn-quiet"
          disabled={!ok || threshold === null || threshold <= 0 || threshold === (s?.reflectionThreshold ?? DEFAULT_REFLECTION_THRESHOLD)}
          onClick={() => void repo.updateSettings({ reflectionThreshold: threshold as Paise }).then(() => toast('Saved'))}
        >
          Save
        </button>
      </div>
    </section>
  );
}

function Item({ notice, onClose }: { notice: Notice; onClose: () => void }) {
  const repo = useApp((s) => s.repo);
  if (!repo) return null;
  return (
    <li className="rounded-xl border border-hairline bg-obsidian/40 p-3">
      <p className="text-sm font-semibold">{notice.title}</p>
      <p className="mt-0.5 text-xs text-mute">{notice.detail}</p>
      {notice.kind === 'reflection' && notice.txId && (
        <div className="mt-2 flex flex-wrap gap-1.5">
          {REFLECTIONS.map((r) => (
            <button key={r.id} type="button" className="btn-quiet !px-3 !py-1.5 text-xs" title={r.hint} onClick={() => void setReflection(repo, notice.txId as string, r.id)}>
              {r.name}
            </button>
          ))}
        </div>
      )}
      <div className="mt-2 flex flex-wrap items-center gap-4 text-xs">
        <Link to={notice.to} onClick={onClose} className="text-brand hover:underline">{notice.kind === 'budget' ? 'See budgets' : notice.kind === 'ipo' ? 'Open IPOs' : 'See activity'}</Link>
        <button type="button" className="text-mute hover:text-ink" onClick={() => void setNotice(repo, notice.key, 'snoozed', Date.now() + DAY)}>Snooze 1 day</button>
        <button type="button" className="text-mute hover:text-ink" onClick={() => void setNotice(repo, notice.key, 'dismissed')}>Dismiss</button>
      </div>
    </li>
  );
}

/** A bell with a count of what needs attention: a budget at 100%, or a month-old purchase to look back on. */
export function NotificationBell() {
  const books = useBooks();
  const today = useToday();
  const [open, setOpen] = useState(false);

  const notices = books.loading
    ? []
    : deriveNotices({
        ledger: books.ledger,
        txs: books.visible,
        budgets: books.budgets,
        categories: books.categories,
        settings: books.settings,
        states: books.notices,
        ipos: books.ipos,
        today,
        now: Date.now(),
        money: formatINR,
      });

  return (
    <>
      <button type="button" onClick={() => setOpen(true)} aria-label={notices.length ? `Notifications, ${notices.length} waiting` : 'Notifications'} className="relative rounded-full p-2 text-mint-100 hover:bg-white/10 hover:text-white">
        <Bell size={19} strokeWidth={1.8} aria-hidden />
        {notices.length > 0 && (
          <span className="absolute right-0.5 top-0.5 grid min-w-4 place-items-center rounded-full bg-orange-600 px-1 text-[10px] font-bold leading-4 text-mint-950">{notices.length > 9 ? '9+' : notices.length}</span>
        )}
      </button>
      <Modal open={open} title="Notifications" onClose={() => setOpen(false)}>
        <div className="space-y-4">
          {notices.length === 0 ? (
            <p className="text-sm text-mute">You’re all caught up.</p>
          ) : (
            <ul className="space-y-3">
              {notices.map((n) => (
                <Item key={n.key} notice={n} onClose={() => setOpen(false)} />
              ))}
            </ul>
          )}
          <Settings />
        </div>
      </Modal>
    </>
  );
}
