import { FUNDING_SOURCES, PAYMENT_METHODS, POOLS, REFLECTIONS, type Category, type TxStatus, type TxType } from '../domain/types';
import { emptyFilter, type TxFilter } from '../domain/filters';
import { TYPE_NAMES } from '../domain/reports';
import { paiseToInput, parseRupees } from '../domain/money';
import { useState } from 'react';
import { Chip, Field } from './kit';
import { Modal } from './Modal';

const STATUS_NAMES: Record<TxStatus, string> = { posted: 'Counted', pending: 'Pending', reserved: 'Reserved', cancelled: 'Cancelled' };

function toggle<T>(list: T[], v: T): T[] {
  return list.includes(v) ? list.filter((x) => x !== v) : [...list, v];
}

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <fieldset className="space-y-2">
      <legend className="mb-2 text-sm text-mute">{title}</legend>
      <div className="flex flex-wrap gap-2">{children}</div>
    </fieldset>
  );
}

export function FilterSheet({ open, filter, onChange, onClose, categories, types }: {
  open: boolean;
  filter: TxFilter;
  onChange: (f: TxFilter) => void;
  onClose: () => void;
  categories: Category[];
  /** Which entry types this screen can show; the type filter appears only when there is a choice. */
  types: TxType[];
}) {
  const [resetKey, setResetKey] = useState(0);
  const set = (patch: Partial<TxFilter>) => onChange({ ...filter, ...patch });
  return (
    <Modal open={open} title="Filters" onClose={onClose}>
      <div className="space-y-6">
        {types.length > 1 && (
          <Group title="Type">
            {types.map((t) => (
              <Chip key={t} active={filter.types.includes(t)} onClick={() => set({ types: toggle(filter.types, t) })}>{TYPE_NAMES[t]}</Chip>
            ))}
          </Group>
        )}
        <Group title="Category">
          {categories.filter((c) => !c.disabled || filter.categories.includes(c.id)).map((c) => (
            <Chip key={c.id} active={filter.categories.includes(c.id)} onClick={() => set({ categories: toggle(filter.categories, c.id) })}>{c.name}</Chip>
          ))}
        </Group>
        <Group title="Paid with">
          {PAYMENT_METHODS.map((m) => (
            <Chip key={m.id} active={filter.methods.includes(m.id)} onClick={() => set({ methods: toggle(filter.methods, m.id) })}>{m.name}</Chip>
          ))}
        </Group>
        <Group title="Pool">
          {POOLS.map((p) => (
            <Chip key={p.id} active={filter.pools.includes(p.id)} onClick={() => set({ pools: toggle(filter.pools, p.id) })}>{p.name}</Chip>
          ))}
        </Group>
        <Group title="Funded from">
          {FUNDING_SOURCES.map((f) => (
            <Chip key={f.id} active={filter.funding.includes(f.id)} onClick={() => set({ funding: toggle(filter.funding, f.id) })}>{f.name}</Chip>
          ))}
        </Group>
        <Group title="Looking back">
          {REFLECTIONS.map((r) => (
            <Chip key={r.id} active={filter.reflection.includes(r.id)} onClick={() => set({ reflection: toggle(filter.reflection, r.id) })}>{r.name}</Chip>
          ))}
        </Group>
        <Group title="Status">
          {(Object.keys(STATUS_NAMES) as TxStatus[]).map((s) => (
            <Chip key={s} active={filter.statuses.includes(s)} onClick={() => set({ statuses: toggle(filter.statuses, s) })}>{STATUS_NAMES[s]}</Chip>
          ))}
        </Group>
        <div key={resetKey} className="grid grid-cols-2 gap-3">
          <Field label="From date">{(id) => <input id={id} type="date" className="field" value={filter.from ?? ''} onChange={(e) => set({ from: e.target.value || undefined })} />}</Field>
          <Field label="To date">{(id) => <input id={id} type="date" className="field" value={filter.to ?? ''} onChange={(e) => set({ to: e.target.value || undefined })} />}</Field>
          <Field label="At least (₹)">{(id) => <input id={id} className="field money" inputMode="decimal" defaultValue={paiseToInput(filter.min)} onChange={(e) => set({ min: parseRupees(e.target.value) ?? undefined })} />}</Field>
          <Field label="At most (₹)">{(id) => <input id={id} className="field money" inputMode="decimal" defaultValue={paiseToInput(filter.max)} onChange={(e) => set({ max: parseRupees(e.target.value) ?? undefined })} />}</Field>
        </div>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={filter.hasImage} onChange={(e) => set({ hasImage: e.target.checked })} /> Only entries with a picture
        </label>
        <div className="flex justify-between gap-2">
          <button type="button" className="btn-quiet" onClick={() => { onChange(emptyFilter()); setResetKey((k) => k + 1); }}>Clear all</button>
          <button type="button" className="btn-primary" onClick={onClose}>Show results</button>
        </div>
      </div>
    </Modal>
  );
}
