import { Plus, RotateCcw } from 'lucide-react';
import { useRef, useState, type ReactNode } from 'react';
import { BackupError, buildBackup, downloadJson, restoreBackup, validateBackup, type BackupFile, type RestoreResult } from '../../data/backup';
import { dateLabel, deviceTimeZone, isValidTimeZone, localDateOf, TIMEZONE_OVERRIDE_KEY } from '../../domain/dates';
import { formatINR, paiseToInput, parseRupees } from '../../domain/money';
import { DEFAULT_REFLECTION_THRESHOLD, type Category } from '../../domain/types';
import { useBooks } from '../../hooks/useBooks';
import { useApp } from '../../state';
import { Field } from '../../ui/kit';
import { ICON_KEYS, iconFor } from '../../ui/look';
import { Modal } from '../../ui/Modal';
import { toast } from '../../ui/Toast';
import { cardTitle } from '../../ui/look';
import { diagnosticsText, readErrors } from './diagnostics';

export function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="panel p-5 md:p-6">
      <h2 className="font-display text-xl">{title}</h2>
      <div className="mt-4 space-y-4">{children}</div>
    </section>
  );
}

// ---- Categories ---------------------------------------------------------------------------------

const PALETTE = ['#F2A65A', '#D94B4B', '#1272B8', '#10A875', '#4FB3BF', '#8B7CF6', '#C97BC4', '#5D6F86'];

export function CategoriesSection() {
  const books = useBooks();
  const repo = useApp((s) => s.repo);
  const [editing, setEditing] = useState<Category | 'expense' | 'income' | null>(null);

  const group = (kind: 'expense' | 'income') => (
    <div>
      <div className="mb-2 flex items-center justify-between"><h3 className="text-sm text-mute">{kind === 'expense' ? 'Expense categories' : 'Income categories'}</h3><button type="button" className="inline-flex items-center gap-1 text-sm text-brand" onClick={() => setEditing(kind)}><Plus size={14} aria-hidden /> Add</button></div>
      <ul className="divide-y divide-hairline rounded-xl border border-hairline">
        {books.categories.filter((c) => c.kind === kind).map((c) => {
          const Icon = iconFor(c.icon);
          return (
            <li key={c.id} className="flex items-center gap-3 px-3 py-2.5 text-sm">
              <span className="grid size-8 place-items-center rounded-lg" style={{ background: `${c.color}22`, color: c.color }} aria-hidden><Icon size={16} /></span>
              <span className={`min-w-0 flex-1 ${c.disabled ? 'text-mute line-through' : ''}`}>{c.name}{c.subs && c.subs.length > 0 && <span className="block truncate text-xs text-mute">{c.subs.join(', ')}</span>}</span>
              <button type="button" className="text-xs text-mute hover:text-ink" onClick={() => setEditing(c)}>Edit</button>
              <button type="button" className="text-xs text-mute hover:text-ink" onClick={() => repo && void repo.updateCategory(c.id, { disabled: !c.disabled })}>{c.disabled ? 'Enable' : 'Hide'}</button>
            </li>
          );
        })}
      </ul>
    </div>
  );

  return (
    <Section title="Categories">
      <p className="text-sm text-mute">Hiding a category keeps it on old entries but removes it from the pickers.</p>
      {group('expense')}
      {group('income')}
      {editing !== null && <CategoryForm target={editing} onClose={() => setEditing(null)} />}
    </Section>
  );
}

function CategoryForm({ target, onClose }: { target: Category | 'expense' | 'income'; onClose: () => void }) {
  const repo = useApp((s) => s.repo);
  const existing = typeof target === 'string' ? null : target;
  const kind = typeof target === 'string' ? target : target.kind;
  const [name, setName] = useState(existing?.name ?? '');
  const [color, setColor] = useState(existing?.color ?? PALETTE[0]);
  const [icon, setIcon] = useState(existing?.icon ?? 'shapes');
  const [subsText, setSubsText] = useState((existing?.subs ?? []).join(', '));
  const [error, setError] = useState('');
  return (
    <Modal open title={existing ? 'Edit category' : 'New category'} onClose={onClose}>
      <form
        className="space-y-4"
        onSubmit={async (e) => {
          e.preventDefault();
          if (!repo) return;
          if (!name.trim()) return setError('Give the category a name.');
          const subs = [...new Map(subsText.split(',').map((x) => x.trim()).filter(Boolean).map((x) => [x.toLowerCase(), x] as [string, string])).values()];
          if (existing) await repo.updateCategory(existing.id, { name: name.trim(), color, icon, subs });
          else await repo.addCategory({ name: name.trim(), kind, color, icon, subs });
          toast('Saved');
          onClose();
        }}
      >
        <Field label="Name" error={error}>{(id) => <input id={id} className="field" autoFocus value={name} onChange={(e) => { setName(e.target.value); setError(''); }} />}</Field>
        {kind === 'expense' && <Field label="Subcategories" hint="Separate with commas, like Burgers, Pizza, Frankies. You can also type a new one while adding an expense.">{(id) => <textarea id={id} className="field" rows={2} value={subsText} onChange={(e) => setSubsText(e.target.value)} />}</Field>}
        <fieldset><legend className="mb-2 text-sm text-mute">Colour</legend><div className="flex flex-wrap gap-2">{PALETTE.map((c) => <button key={c} type="button" aria-label={c} aria-pressed={c === color} onClick={() => setColor(c)} className={`size-8 rounded-full border-2 ${c === color ? 'border-ink' : 'border-transparent'}`} style={{ background: c }} />)}</div></fieldset>
        <fieldset><legend className="mb-2 text-sm text-mute">Icon</legend><div className="flex flex-wrap gap-2">{ICON_KEYS.map((k) => { const I = iconFor(k); return <button key={k} type="button" aria-label={k} aria-pressed={k === icon} onClick={() => setIcon(k)} className={`grid size-9 place-items-center rounded-lg border ${k === icon ? 'border-brand text-brand' : 'border-hairline text-mute'}`}><I size={17} /></button>; })}</div></fieldset>
        <div className="flex justify-end gap-2"><button type="button" className="btn-quiet" onClick={onClose}>Cancel</button><button type="submit" className="btn-primary">Save</button></div>
      </form>
    </Modal>
  );
}

// ---- Notifications ------------------------------------------------------------------------------

export function NotificationsSection() {
  const books = useBooks();
  const repo = useApp((s) => s.repo);
  const s = books.settings;
  const [text, setText] = useState(() => paiseToInput(s?.reflectionThreshold ?? DEFAULT_REFLECTION_THRESHOLD));
  return (
    <Section title="Notices">
      <p className="text-sm text-mute">Only two kinds of notice exist. Nothing about salary, planner items or repeating entries.</p>
      <label className="flex items-start gap-2 text-sm"><input type="checkbox" className="mt-1" checked={s?.notifyBudget !== false} onChange={(e) => repo && void repo.updateSettings({ notifyBudget: e.target.checked })} /><span>A budget reaches 100%</span></label>
      <label className="flex items-start gap-2 text-sm"><input type="checkbox" className="mt-1" checked={s?.notifyReflection !== false} onChange={(e) => repo && void repo.updateSettings({ notifyReflection: e.target.checked })} /><span>Ask whether a large purchase was worth it, a month later</span></label>
      <Field label="Count a purchase as large from (₹)" hint="Applies to expenses at or above this amount.">
        {(id) => <input id={id} className="field money max-w-40" inputMode="decimal" value={text} onChange={(e) => { setText(e.target.value); const v = parseRupees(e.target.value); if (repo && v !== null && v > 0) void repo.updateSettings({ reflectionThreshold: v }); }} />}
      </Field>
    </Section>
  );
}

// ---- Recently deleted ---------------------------------------------------------------------------

export function TrashSection() {
  const books = useBooks();
  const repo = useApp((s) => s.repo);
  const items = [...books.deleted].sort((a, b) => (b.deletedAt ?? 0) - (a.deletedAt ?? 0));
  return (
    <Section title="Recently deleted">
      <p className="text-sm text-mute">Deleted entries are removed for good after 30 days.</p>
      {items.length === 0 ? <p className="text-sm text-mute">Nothing deleted.</p> : (
        <ul className="divide-y divide-hairline rounded-xl border border-hairline">
          {items.map((t) => (
            <li key={t.id} className="flex items-center gap-3 px-3 py-2.5 text-sm">
              <span className="min-w-0 flex-1"><span className="block truncate">{cardTitle(t, t.categoryId ? books.categoryById.get(t.categoryId) : undefined)}</span><span className="text-xs text-mute">{dateLabel(t.date)}{t.amount !== null ? ` · ${formatINR(Math.abs(t.amount))}` : ''}</span></span>
              <button type="button" className="inline-flex items-center gap-1 text-brand" onClick={() => repo && void repo.restoreTransaction(t.id).then(() => toast('Restored'))}><RotateCcw size={14} aria-hidden /> Restore</button>
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}

// ---- Backup and restore -------------------------------------------------------------------------

const lastBackupKey = (mode: string) => `ft-last-backup-${mode}`;

function readLast(mode: string): string | null {
  try {
    return localStorage.getItem(lastBackupKey(mode));
  } catch {
    return null;
  }
}

export function summarizeRestore(file: BackupFile): { total: number; text: string } {
  const counts = Object.values(file.data).reduce<number>((sum, list) => sum + (Array.isArray(list) ? list.length : 0), 0);
  const pictures = file.photos.length;
  return { total: counts, text: `${counts} records${pictures ? ` and ${pictures} picture${pictures === 1 ? '' : 's'}` : ''}, saved ${file.exportedAt.slice(0, 10)}` };
}

export function BackupSection() {
  const db = useApp((s) => s.db);
  const mode = useApp((s) => s.mode);
  const [last, setLast] = useState<string | null>(() => readLast(mode));
  const [pending, setPending] = useState<BackupFile | null>(null);
  const [error, setError] = useState('');
  const [result, setResult] = useState<RestoreResult | null>(null);
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  async function download() {
    if (!db) return;
    const today = localDateOf(Date.now(), deviceTimeZone());
    downloadJson(`money-${mode === 'dummy' ? 'sample' : 'backup'}-${today}.json`, await buildBackup(db, mode));
    try {
      localStorage.setItem(lastBackupKey(mode), today);
    } catch {
      /* not remembered */
    }
    setLast(today);
    toast('Backup saved to your downloads');
  }

  async function pick(file: File | undefined) {
    if (!file) return;
    setError('');
    setResult(null);
    try {
      if (file.size > 100 * 1024 * 1024) throw new BackupError('That file is too large to be a backup from this app.');
      const parsed: unknown = JSON.parse(await file.text());
      setPending(validateBackup(parsed, mode));
    } catch (e) {
      setError(e instanceof BackupError ? e.message : 'That file couldn’t be read as a backup.');
    } finally {
      if (input.current) input.current.value = '';
    }
  }

  async function restore() {
    if (!db || !pending) return;
    setBusy(true);
    try {
      setResult(await restoreBackup(db, pending, { sync: mode === 'real' }));
      setPending(null);
    } catch {
      setError('The restore didn’t finish, and nothing was changed.');
      setPending(null);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Section title="Backup and restore">
      <p className="text-sm text-mute">Download everything on this device as one file, including pictures and deleted items. {last ? `Last backup: ${dateLabel(last)}.` : 'You haven’t made a backup on this device yet.'}</p>
      <div className="flex flex-wrap gap-2">
        <button type="button" className="btn-quiet" onClick={() => void download()}>Download backup</button>
        <label className="btn-quiet cursor-pointer">Restore from a file<input ref={input} type="file" accept="application/json,.json" className="sr-only" onChange={(e) => void pick(e.target.files?.[0])} /></label>
      </div>
      <p className="text-xs text-mute">Restoring only adds what is missing and updates what the file has a newer copy of. It never deletes anything. A {mode === 'real' ? 'Real' : 'sample'} backup can only be restored in {mode === 'real' ? 'Real' : 'sample'} mode.</p>
      {error && <p role="alert" className="text-sm text-ruby">{error}</p>}
      {result && <p role="status" className="text-sm text-emerald">Restored: {result.added} added, {result.updated} updated, {result.kept} already up to date{result.photos ? `, ${result.photos} pictures` : ''}.</p>}
      <Modal open={pending !== null} title="Restore this backup?" onClose={() => setPending(null)}>
        {pending && (
          <div className="space-y-4">
            <p className="text-sm">{summarizeRestore(pending).text}.</p>
            <p className="text-sm text-mute">Nothing on this device is removed. Where both have the same entry, the newer copy is kept and the replaced one is saved in its history.</p>
            <div className="flex justify-end gap-2"><button type="button" className="btn-quiet" onClick={() => setPending(null)}>Cancel</button><button type="button" className="btn-primary" disabled={busy} onClick={() => void restore()}>Restore</button></div>
          </div>
        )}
      </Modal>
    </Section>
  );
}

// ---- Time zone and about ------------------------------------------------------------------------

const ZONES = ['Asia/Kolkata', 'Asia/Dubai', 'Asia/Singapore', 'Asia/Tokyo', 'Europe/London', 'Europe/Berlin', 'America/New_York', 'America/Chicago', 'America/Los_Angeles', 'Australia/Sydney', 'UTC'];

export function TimezoneSection() {
  const current = deviceTimeZone();
  const [value, setValue] = useState(() => {
    try {
      return localStorage.getItem(TIMEZONE_OVERRIDE_KEY) ?? '';
    } catch {
      return '';
    }
  });
  function change(next: string) {
    setValue(next);
    try {
      if (next && isValidTimeZone(next)) localStorage.setItem(TIMEZONE_OVERRIDE_KEY, next);
      else localStorage.removeItem(TIMEZONE_OVERRIDE_KEY);
    } catch {
      /* not remembered */
    }
    toast('Saved. Reload the app to apply it.');
  }
  return (
    <Section title="Time zone">
      <p className="text-sm text-mute">Days start and end at midnight in this zone, and Real mode closes then. Using this device: {Intl.DateTimeFormat().resolvedOptions().timeZone}. Now in use: {current}.</p>
      <Field label="Zone">{(id) => <select id={id} className="field max-w-64" value={value} onChange={(e) => change(e.target.value)}><option value="">Use this device</option>{ZONES.map((z) => <option key={z} value={z}>{z}</option>)}</select>}</Field>
    </Section>
  );
}

export function AboutSection({ version, mode }: { version: string; mode: string }) {
  const errors = readErrors();
  return (
    <Section title="About">
      <dl className="flex items-baseline justify-between text-sm"><dt className="text-mute">Version</dt><dd>{version}</dd></dl>
      <p className="text-sm text-mute">{errors.length === 0 ? 'No problems have been recorded on this device.' : `${errors.length} problem${errors.length === 1 ? '' : 's'} recorded on this device.`} This log never leaves your device and holds no amounts.</p>
      <button type="button" className="btn-quiet" onClick={() => { void navigator.clipboard?.writeText(diagnosticsText(version, mode)).then(() => toast('Copied')).catch(() => toast('Couldn’t copy')); }}>Copy diagnostics</button>
    </Section>
  );
}
