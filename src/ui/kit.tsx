import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useEffect, useId, useState, type ReactNode } from 'react';
import { addMonths, monthLabel } from '../domain/dates';
import { formatINR, paiseToInput, parseRupees, type Paise } from '../domain/money';
import { useApp } from '../state';
import { Modal } from './Modal';

/** Small shared building blocks, so every screen reads the same way. */

/** Each page gets its own shade of green, picked from its title, so the headers are not all one colour. */
const HEADER_GREENS = [
  'linear-gradient(135deg, #0B8A5C 0%, #0A6A49 55%, #08533F 100%)',
  'linear-gradient(135deg, #0B8577 0%, #0A6A66 55%, #0A5256 100%)',
  'linear-gradient(135deg, #2F8A3A 0%, #1F6B35 55%, #124F2A 100%)',
];
const headerGreen = (title: string) => HEADER_GREENS[[...title].reduce((n, c) => n + c.charCodeAt(0), 0) % HEADER_GREENS.length];

export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: ReactNode; actions?: ReactNode }) {
  return (
    <header className="on-blue hdr-art relative overflow-hidden rounded-[28px] px-5 py-5 text-white shadow-card md:px-8 md:py-7" style={{ backgroundImage: headerGreen(title) }}>
      <span aria-hidden className="pointer-events-none absolute -right-10 -top-12 h-40 w-40 rounded-full bg-lime-400/25 blur-2xl" />
      <span aria-hidden className="pointer-events-none absolute -bottom-14 right-24 h-32 w-32 rounded-full bg-orange-600/20 blur-2xl" />
      <div className="relative flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <h1 className="font-display text-[1.9rem] font-bold leading-none tracking-tight md:text-[2.4rem]">{title}</h1>
          {subtitle && <div className="mt-1.5 text-sm text-mint-100/90 [&_.text-mute]:text-mint-100/80">{subtitle}</div>}
        </div>
        {actions && <div className="flex flex-wrap items-center gap-2 [&_[role=radiogroup]]:border-white/25 [&_[role=radiogroup]]:bg-white/10 [&_[role=radio]]:text-mint-100 [&_[role=radio]:hover]:text-white [&_[role=radio][aria-checked=true]]:bg-white [&_[role=radio][aria-checked=true]]:text-mint-950">{actions}</div>}
      </div>
    </header>
  );
}

export function Stat({ label, value, tone, hint }: { label: string; value: Paise | string; tone?: string; hint?: string }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-mute">{label}</dt>
      <dd className="money mt-1 text-xl" style={{ color: tone }}>
        {typeof value === 'number' ? formatINR(value) : value}
      </dd>
      {hint && <p className="mt-0.5 text-[11px] text-mute">{hint}</p>}
    </div>
  );
}

export function Panel({ title, action, children, className = '' }: { title?: string; action?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`panel p-5 md:p-6 ${className}`}>
      {(title || action) && (
        <div className="mb-3 flex items-baseline justify-between gap-3">
          {title && <h2 className="text-lg font-semibold tracking-tight">{title}</h2>}
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

export function EmptyState({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="panel p-8 text-center">
      <p className="text-mute">{children}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function Field({ label, hint, error, children, className = '' }: { label: string; hint?: string; error?: string; children: (id: string) => ReactNode; className?: string }) {
  const id = useId();
  return (
    <div className={className}>
      <label htmlFor={id} className="mb-1.5 block text-sm text-mute">
        {label}
      </label>
      {children(id)}
      {hint && !error && <p className="mt-1 text-xs text-mute">{hint}</p>}
      {error && (
        <p role="alert" className="mt-1 text-xs text-ruby">
          {error}
        </p>
      )}
    </div>
  );
}

/** A rupee amount typed as text. Calls back with paise, or null while empty or invalid. */
export function MoneyField({ label, value, onChange, error, hint, placeholder = '0', autoFocus, big, className }: {
  label: string;
  value: Paise | null | undefined;
  onChange: (value: Paise | null, valid: boolean) => void;
  error?: string;
  hint?: string;
  placeholder?: string;
  autoFocus?: boolean;
  big?: boolean;
  className?: string;
}) {
  const [text, setText] = useState(() => paiseToInput(value ?? null));
  // Keep the text in step when the value is changed from outside (a reset, switching records).
  useEffect(() => {
    const parsed = parseRupees(text);
    if ((value ?? null) !== parsed && !(text.trim() === '' && value == null)) setText(paiseToInput(value ?? null));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);
  const invalid = text.trim() !== '' && parseRupees(text) === null;
  return (
    <Field label={label} hint={hint} error={error ?? (invalid ? 'Enter an amount like 250 or 99.50.' : undefined)} className={className}>
      {(id) => (
        <input
          id={id}
          className={`field money ${big ? 'text-2xl' : ''}`}
          inputMode="decimal"
          autoComplete="off"
          placeholder={placeholder}
          value={text}
          autoFocus={autoFocus}
          onChange={(e) => {
            const t = e.target.value;
            setText(t);
            const parsed = parseRupees(t);
            onChange(t.trim() === '' ? null : parsed, t.trim() === '' || parsed !== null);
          }}
        />
      )}
    </Field>
  );
}

export function Segmented<T extends string>({ value, onChange, options, label }: { value: T; onChange: (v: T) => void; options: { id: T; label: string }[]; label: string }) {
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex flex-wrap gap-1 rounded-xl border border-hairline bg-obsidian/50 p-1">
      {options.map((o) => (
        <button
          key={o.id}
          type="button"
          role="radio"
          aria-checked={value === o.id}
          onClick={() => onChange(o.id)}
          className={`rounded-lg px-3 py-1.5 text-sm font-medium transition-colors ${value === o.id ? 'bg-elevated text-ink shadow-sm' : 'text-mute hover:text-ink'}`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Chip({ children, tone, onClick, active }: { children: ReactNode; tone?: string; onClick?: () => void; active?: boolean }) {
  const cls = `inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs ${active ? 'border-brand/60 bg-brand/10 text-brand' : 'border-hairline text-mute'}`;
  return onClick ? (
    <button type="button" onClick={onClick} className={cls} aria-pressed={active}>
      {children}
    </button>
  ) : (
    <span className={cls} style={tone ? { color: tone } : undefined}>
      {children}
    </span>
  );
}

/** ‹ December 2026 › */
export function MonthSwitch({ month, onChange, onPick }: { month: string; onChange: (m: string) => void; onPick?: () => void }) {
  return (
    <div className="flex items-center rounded-xl border border-hairline bg-surface text-ink">
      <button type="button" aria-label="Previous month" className="p-2.5 text-mute hover:text-ink" onClick={() => onChange(addMonths(month, -1))}>
        <ChevronLeft size={18} />
      </button>
      {onPick ? (
        <button type="button" onClick={onPick} className="min-w-32 px-1 text-center text-sm font-medium hover:text-brand" aria-label={`${monthLabel(month)}. Pick a month`}>
          {monthLabel(month)}
        </button>
      ) : (
        <span className="min-w-32 text-center text-sm font-medium">{monthLabel(month)}</span>
      )}
      <button type="button" aria-label="Next month" className="p-2.5 text-mute hover:text-ink" onClick={() => onChange(addMonths(month, 1))}>
        <ChevronRight size={18} />
      </button>
    </div>
  );
}

export function ConfirmDialog({ open, title, body, confirmLabel, danger, onConfirm, onClose }: {
  open: boolean;
  title: string;
  body: ReactNode;
  confirmLabel: string;
  danger?: boolean;
  onConfirm: () => void | Promise<void>;
  onClose: () => void;
}) {
  const [busy, setBusy] = useState(false);
  return (
    <Modal open={open} title={title} onClose={onClose}>
      <div className="space-y-5">
        <div className="text-sm text-mute">{body}</div>
        <div className="flex justify-end gap-2">
          <button type="button" className="btn-quiet" onClick={onClose}>
            Cancel
          </button>
          <button
            type="button"
            disabled={busy}
            className={danger ? 'btn bg-ruby text-obsidian hover:opacity-90 disabled:opacity-50' : 'btn-primary'}
            onClick={async () => {
              setBusy(true);
              try {
                await onConfirm();
              } finally {
                setBusy(false);
              }
            }}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </Modal>
  );
}

/** A blob URL for a photo kept on this device, or null while loading or when there is none. */
export function useAttachmentUrl(ref: string | undefined): string | null {
  const db = useApp((s) => s.db);
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    let revoked = false;
    let made: string | null = null;
    setUrl(null);
    if (!ref || !db) return;
    void db.attachments.get(ref).then((row) => {
      if (!row || revoked) return;
      made = URL.createObjectURL(new Blob([row.data], { type: row.mime }));
      setUrl(made);
    });
    return () => {
      revoked = true;
      if (made) URL.revokeObjectURL(made);
    };
  }, [ref, db]);
  return url;
}
