import { ChevronDown, ImagePlus, Plus, Trash2 } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type Dispatch, type FormEvent, type SetStateAction } from 'react';
import { useNavigate } from 'react-router-dom';
import { categoryEmoji, SALARY_CATEGORY_ID } from '../domain/categories';
import { addDays, addMonths, deviceTimeZone, localDateOf, localTimeOf, monthKeyOf, monthLabel } from '../domain/dates';
import { formatINR, paiseToInput, parseRupees, type Paise } from '../domain/money';
import type { TransactionDraft } from '../domain/transactions';
import { FUNDING_SOURCES, PAYMENT_METHODS, POOLS, REFLECTIONS, type CategorySplit, type FundingSource, type PaymentMethod, type PoolId, type Reflection, type Transaction, type TxType } from '../domain/types';
import { ValidationError } from '../domain/validate';
import { imageProblem, imageUrlProblem, prepareImage } from '../data/image';
import { useBooks } from '../hooks/useBooks';
import { TripForm } from './TripForm';
import { useApp } from '../state';
import { useUi } from '../state/ui';
import { buzz } from './haptics';
import { Field, MoneyField, Segmented, useAttachmentUrl } from './kit';
import { Modal } from './Modal';
import { toast } from './Toast';

/** Types a person can create or edit here. Investment trades have their own form on the Investments screen. */
const NEW_TYPES: { id: TxType; label: string }[] = [
  { id: 'expense', label: 'Expense' },
  { id: 'income', label: 'Income' },
  { id: 'transfer', label: 'Transfer' },
  { id: 'liability_create', label: 'Borrow' },
  { id: 'liability_repay', label: 'Repay' },
  { id: 'adjustment', label: 'Adjust' },
];

const TITLES: Record<TxType, string> = {
  expense: 'Expense',
  income: 'Income',
  transfer: 'Transfer',
  adjustment: 'Balance adjustment',
  refund: 'Refund',
  liability_create: 'Borrowed money',
  liability_repay: 'Debt repayment',
  opening: 'Opening balance',
  investment_contribution: 'Investment purchase',
  investment_redemption: 'Investment sale',
  investment_return: 'Investment return',
};

interface SplitLine {
  categoryId: string;
  subcategory: string;
  title: string;
  text: string;
}

const lineAmount = (l: SplitLine): Paise | null => parseRupees(l.text);

interface FormState {
  type: TxType;
  amount: Paise | null;
  amountOk: boolean;
  /** Adjustments: whether the balance goes up or down. */
  direction: 1 | -1;
  title: string;
  date: string;
  time: string;
  categoryId: string;
  method: PaymentMethod | '';
  pool: PoolId | '';
  toPool: PoolId | '';
  liabilityId: string;
  funding: FundingSource | '';
  subcategory: string;
  particular: string;
  incomeSource: string;
  salaryMonth: string;
  description: string;
  notes: string;
  reflection: Reflection | '';
  splitOn: boolean;
  splits: SplitLine[];
  imageRef: string;
  imageUrl: string;
  tripId: string;
}

function initial(source: Transaction | TransactionDraft | null, type: TxType, tz: string): FormState {
  const now = Date.now();
  const s = source;
  const t = (s?.type ?? type) as TxType;
  return {
    type: t,
    amount: s?.amount != null ? Math.abs(s.amount) : null,
    amountOk: true,
    direction: s?.type === 'adjustment' && (s.amount ?? 0) < 0 ? -1 : 1,
    title: s?.title ?? '',
    date: s?.date ?? localDateOf(now, tz),
    time: s?.time ?? localTimeOf(now, tz),
    categoryId: s?.categoryId ?? '',
    method: s?.paymentMethod ?? '',
    pool: s?.pool ?? '',
    toPool: s?.toPool ?? '',
    liabilityId: s?.liabilityId ?? '',
    funding: s?.fundingSource ?? (t === 'expense' && !s ? 'current_salary' : ''),
    subcategory: s?.subcategory ?? '',
    particular: s?.particular ?? '',
    incomeSource: s?.incomeSource ?? '',
    salaryMonth: s?.salaryMonth ?? '',
    description: s?.description ?? '',
    notes: s?.notes ?? '',
    reflection: s?.reflection ?? '',
    splitOn: Boolean(s?.splits && s.splits.length > 0),
    splits: s?.splits?.map((x) => ({ categoryId: x.categoryId, subcategory: x.subcategory ?? '', title: x.title ?? '', text: paiseToInput(x.amount) })) ?? [],
    imageRef: s?.imageRef ?? '',
    imageUrl: s?.imageUrl ?? '',
    tripId: s?.tripId ?? '',
  };
}

export function TxFormHost() {
  const request = useUi((s) => s.form);
  const close = useUi((s) => s.closeForm);
  return <TxFormDialog key={request ? (request.editId ?? 'new') : 'closed'} request={request} onClose={close} />;
}

function TxFormDialog({ request, onClose }: { request: ReturnType<typeof useUi.getState>['form']; onClose: () => void }) {
  const open = request !== null;
  const books = useBooks();
  const repo = useApp((s) => s.repo);
  const tz = deviceTimeZone();
  const navigate = useNavigate();

  const editing = request?.editId ? books.txs.find((t) => t.id === request.editId) : undefined;
  const source = editing ?? request?.draft ?? null;
  const [form, setForm] = useState<FormState>(() => initial(source, request?.type ?? 'expense', tz));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [pendingImage, setPendingImage] = useState<{ data: ArrayBuffer; mime: string; preview: string } | null>(null);
  const [imageError, setImageError] = useState('');
  const [showMore, setShowMore] = useState(false);
  const [newTrip, setNewTrip] = useState(false);
  const loadedFor = useRef<string | null>(null);

  // When editing, the record arrives a moment after the dialog opens.
  useEffect(() => {
    if (request?.editId && editing && loadedFor.current !== editing.id) {
      loadedFor.current = editing.id;
      setForm(initial(editing, editing.type, tz));
      setShowMore(Boolean(editing.description || editing.notes || editing.imageRef || editing.imageUrl || editing.reflection));
    }
  }, [request?.editId, editing, tz]);

  // Investment trades have a form of their own (units, price, charges, IPO steps).
  useEffect(() => {
    if (editing && ['investment_contribution', 'investment_redemption', 'investment_return'].includes(editing.type) && editing.investmentId) {
      onClose();
      navigate(`/investments/${editing.investmentId}?edit=${editing.id}`);
    }
  }, [editing, navigate, onClose]);

  const set = <K extends keyof FormState>(key: K, value: FormState[K]) => {
    setForm((f) => ({ ...f, [key]: value }));
    setErrors((e) => (e[key] || e.form ? { ...e, [key]: '', form: '' } : e));
  };

  const type = form.type;
  const needsCategory = type === 'expense' || type === 'income' || type === 'refund';
  const categories = books.categories.filter((c) => !c.disabled && (type === 'income' ? c.kind === 'income' : c.kind === 'expense'));
  const isSalary = type === 'income' && form.categoryId === SALARY_CATEGORY_ID;
  const credit = type === 'expense' && form.method === 'credit_card';
  const debtNeeded = type === 'liability_create' || type === 'liability_repay' || credit || (type === 'opening' && !form.pool);
  const baseMonth = monthKeyOf(form.date || localDateOf(Date.now(), tz));
  const existingPhoto = useAttachmentUrl(form.imageRef || undefined);
  const photoSrc = pendingImage?.preview ?? existingPhoto ?? (form.imageUrl && !imageUrlProblem(form.imageUrl) ? form.imageUrl : null);

  const splitTotal = form.splits.reduce((sum, s) => sum + (lineAmount(s) ?? 0), 0);
  const splitLeft = (form.amount ?? 0) - splitTotal;

  // Subcategory suggestions: the ones set on the category plus anything used before.
  const subOptions = useMemo(() => {
    const out = new Map<string, Set<string>>();
    const add = (cat: string | undefined, sub: string | undefined) => {
      if (!cat || !sub?.trim()) return;
      if (!out.has(cat)) out.set(cat, new Set());
      (out.get(cat) as Set<string>).add(sub.trim());
    };
    for (const c of books.categories) for (const sub of c.subs ?? []) add(c.id, sub);
    for (const t of books.visible) {
      add(t.categoryId, t.subcategory);
      for (const sp of t.splits ?? []) add(sp.categoryId, sp.subcategory);
    }
    return out;
  }, [books.categories, books.visible]);
  const merchants = useMemo(() => [...new Set(books.visible.filter((t) => t.type === 'expense' && t.title).map((t) => t.title as string))].slice(0, 200), [books.visible]);

  // One-tap helpers for a new expense: the places you go most, and the categories you use most.
  const recentSpots = useMemo(() => {
    const cutoff = addDays(localDateOf(Date.now(), tz), -120);
    const seen = new Map<string, { count: number; latest: Transaction }>();
    for (const t of books.visible) {
      if (t.type !== 'expense' || !t.title?.trim() || t.date < cutoff) continue;
      const key = t.title.trim().toLowerCase();
      const hit = seen.get(key);
      if (!hit) seen.set(key, { count: 1, latest: t });
      else {
        hit.count += 1;
        if (t.date > hit.latest.date || (t.date === hit.latest.date && t.time > hit.latest.time)) hit.latest = t;
      }
    }
    return [...seen.values()].sort((a, b) => b.count - a.count || (b.latest.date + b.latest.time).localeCompare(a.latest.date + a.latest.time)).slice(0, 5).map((x) => x.latest);
  }, [books.visible, tz]);
  const quickCategories = useMemo(() => {
    const counts = new Map<string, number>();
    for (const t of books.visible) if (t.type === 'expense' && t.categoryId) counts.set(t.categoryId, (counts.get(t.categoryId) ?? 0) + 1);
    const usable = books.categories.filter((c) => !c.disabled && c.kind === 'expense');
    return [...usable].sort((a, b) => (counts.get(b.id) ?? 0) - (counts.get(a.id) ?? 0)).slice(0, 6);
  }, [books.categories, books.visible]);
  const todayStr = localDateOf(Date.now(), tz);
  const yesterdayStr = addDays(todayStr, -1);
  const showAgain = !editing && !request?.draft && type === 'expense' && form.amount === null && !form.title && recentSpots.length > 0;
  const again = (t: Transaction) =>
    setForm((f) => ({ ...initial(t, 'expense', tz), date: f.date, time: f.time, funding: 'current_salary', reflection: '', notes: '', imageRef: '', imageUrl: '', description: '' }));

  const defaultPool: PoolId = form.method === 'cash' ? 'cash' : 'bank';
  const poolValue = (form.pool || defaultPool) as PoolId;

  async function pickFile(file: File | undefined) {
    if (!file) return;
    const problem = imageProblem(file);
    if (problem) {
      setImageError(problem);
      return;
    }
    setImageError('');
    const prepared = await prepareImage(file);
    setPendingImage({ ...prepared, preview: URL.createObjectURL(new Blob([prepared.data], { type: prepared.mime })) });
    setForm((f) => ({ ...f, imageUrl: '' }));
  }

  useEffect(() => () => void (pendingImage && URL.revokeObjectURL(pendingImage.preview)), [pendingImage]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!repo || busy) return;
    const next: Record<string, string> = {};
    if (!form.amountOk) next.amount = 'Enter an amount like 250 or 99.50.';
    if (form.imageUrl && imageUrlProblem(form.imageUrl)) next.imageUrl = imageUrlProblem(form.imageUrl) as string;
    if (form.splitOn && form.splits.some((l) => !l.categoryId)) next.splits = 'Pick a category for every line.';
    else if (form.splitOn && form.amount !== null && splitLeft !== 0) next.splits = splitLeft > 0 ? `${formatINR(splitLeft)} is still unassigned.` : `The categories add up to ${formatINR(-splitLeft)} more than the total.`;
    if ((type === 'liability_create' || type === 'liability_repay') && !form.liabilityId) next.liabilityId = 'Choose which debt this is for. Add one on the Debts page if it isn’t listed.';
    if (type === 'adjustment' && !form.description.trim()) next.description = 'Say why the balance is being adjusted.';
    if (Object.values(next).some(Boolean)) {
      setErrors(next);
      if (next.description || next.imageUrl) setShowMore(true);
      return;
    }

    setBusy(true);
    try {
      let imageRef = form.imageRef || undefined;
      if (pendingImage) imageRef = await repo.saveAttachment(pendingImage.data, pendingImage.mime);
      const poolToSave = (): PoolId | undefined => {
        if (type === 'expense' && credit) return undefined; // a card purchase adds to the debt, not a pool
        if (type === 'expense' || type === 'income' || type === 'refund') return (form.pool || defaultPool) as PoolId;
        if (type === 'liability_create' || type === 'liability_repay') return (form.pool || 'bank') as PoolId;
        return form.pool || undefined; // transfer, adjustment, opening
      };
      const signed = form.amount === null ? null : type === 'adjustment' ? form.amount * form.direction : form.amount;
      const splits: CategorySplit[] | undefined = form.splitOn && form.splits.length > 0 ? form.splits.map((s) => ({ categoryId: s.categoryId, amount: lineAmount(s) ?? 0, subcategory: s.subcategory.trim() || undefined, title: s.title.trim() || undefined })) : undefined;
      const common = {
        type,
        title: form.title.trim() || undefined,
        amount: signed,
        date: form.date,
        time: form.time || '00:00',
        categoryId: needsCategory && !splits ? form.categoryId || undefined : undefined,
        subcategory: type === 'expense' && !splits ? form.subcategory.trim() || undefined : undefined,
        particular: type === 'expense' && !splits ? form.particular.trim() || undefined : undefined,
        splits,
        paymentMethod: type === 'expense' || type === 'income' || type === 'refund' ? form.method || undefined : undefined,
        pool: poolToSave(),
        toPool: type === 'transfer' ? form.toPool || undefined : undefined,
        liabilityId: debtNeeded ? form.liabilityId || (credit ? 'credit_card' : undefined) : undefined,
        fundingSource: type === 'expense' ? form.funding || undefined : undefined,
        incomeSource: type === 'income' ? form.incomeSource.trim() || undefined : undefined,
        salaryMonth: isSalary ? form.salaryMonth || baseMonth : undefined,
        description: form.description.trim() || undefined,
        notes: form.notes.trim() || undefined,
        imageRef,
        imageUrl: form.imageUrl.trim() || undefined,
        reflection: type === 'expense' ? form.reflection || undefined : undefined,
        tripId: type === 'expense' ? form.tripId || undefined : undefined,
      };
      if (editing) {
        await repo.updateTransaction(editing.id, { ...common, status: editing.status });
        toast('Changes saved');
      } else {
        await repo.addTransaction({ ...common, status: 'posted' });
        toast(`${TITLES[type]} added`);
      }
      buzz();
      onClose();
    } catch (err) {
      if (err instanceof ValidationError) {
        const map: Record<string, string> = {};
        for (const i of err.issues) map[i.field] = i.message;
        setErrors({ ...map, form: err.issues.length ? '' : 'Couldn’t save. Try again.' });
        if (map.description) setShowMore(true);
      } else setErrors({ form: 'Couldn’t save. Try again.' });
    } finally {
      setBusy(false);
    }
  }

  const title = editing ? `Edit ${TITLES[type].toLowerCase()}` : request?.draft ? `Duplicate ${TITLES[type].toLowerCase()}` : 'Add entry';
  const poolOptions = useMemo(() => POOLS.map((p) => ({ id: p.id, name: p.name })), []);

  return (
    <Modal open={open} onClose={onClose} title={title}>
      {open && (
        <form onSubmit={submit} className="space-y-4" noValidate>
          {!editing && (
            <div className="-mx-1 overflow-x-auto px-1 pb-1">
              <Segmented label="Type of entry" value={NEW_TYPES.some((t) => t.id === type) ? type : 'expense'} options={NEW_TYPES} onChange={(v) => setForm((f) => ({ ...f, type: v, categoryId: '', liabilityId: '', funding: v === 'expense' && !f.funding ? 'current_salary' : v === 'expense' ? f.funding : '' }))} />
            </div>
          )}

          {type === 'adjustment' && (
            <Segmented label="Direction" value={form.direction === 1 ? 'up' : 'down'} options={[{ id: 'up', label: 'Add to balance' }, { id: 'down', label: 'Remove from balance' }]} onChange={(v) => set('direction', v === 'up' ? 1 : -1)} />
          )}

          {showAgain && (
            <div>
              <p className="mb-1.5 text-sm text-mute">Again?</p>
              <div className="swipe-row swipe-in-sheet" role="group" aria-label="Recent places">
                {recentSpots.map((t) => (
                  <button key={t.id} type="button" className="sticker" onClick={() => again(t)}>
                    <span aria-hidden>{categoryEmoji(books.categoryById.get(t.categoryId ?? t.splits?.[0]?.categoryId ?? ''))}</span>
                    {t.title}
                    <span className="money text-mute">{formatINR(t.amount)}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          <MoneyField label="Amount" big autoFocus value={form.amount} error={errors.amount} onChange={(v, ok) => { setForm((f) => ({ ...f, amount: v, amountOk: ok })); setErrors((x) => ({ ...x, amount: '' })); }} />

          <Field label={type === 'expense' ? 'Shop or place' : 'Title'} error={errors.title}>
            {(id) => <input id={id} className="field" autoComplete="off" list={type === 'expense' ? 'merchant-list' : undefined} placeholder={type === 'income' ? 'Salary, freelance…' : type === 'expense' ? 'Burger King, Zepto, Metro…' : 'Optional'} value={form.title} onChange={(e) => set('title', e.target.value)} />}
          </Field>
          {type === 'expense' && <datalist id="merchant-list">{merchants.map((m) => <option key={m} value={m} />)}</datalist>}

          {!editing && (
            <div className="flex gap-2" role="group" aria-label="When">
              <button type="button" className="sticker" aria-pressed={form.date === todayStr} onClick={() => set('date', todayStr)}>Today</button>
              <button type="button" className="sticker" aria-pressed={form.date === yesterdayStr} onClick={() => set('date', yesterdayStr)}>Yesterday</button>
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <Field label="Date" error={errors.date}>
              {(id) => <input id={id} className="field" type="date" value={form.date} onChange={(e) => set('date', e.target.value)} />}
            </Field>
            <Field label="Time" error={errors.time}>
              {(id) => <input id={id} className="field" type="time" value={form.time} onChange={(e) => set('time', e.target.value)} />}
            </Field>
          </div>

          {type === 'expense' && (
            <Field label="Trip or event (optional)" hint="Groups this with the rest of a trip. Your balances don’t change.">
              {(id) => (
                <select
                  id={id}
                  className="field"
                  value={form.tripId}
                  onChange={(e) => (e.target.value === '__new' ? setNewTrip(true) : set('tripId', e.target.value))}
                >
                  <option value="">Not part of a trip</option>
                  {[...books.trips].filter((t) => !t.deletedAt || t.id === form.tripId).sort((a, b) => b.endDate.localeCompare(a.endDate)).map((t) => (
                    <option key={t.id} value={t.id}>{t.emoji ?? '✈️'} {t.name}</option>
                  ))}
                  <option value="__new">＋ New trip…</option>
                </select>
              )}
            </Field>
          )}

          {type === 'expense' ? (
            <ItemsEditor
              form={form}
              setForm={setForm}
              categories={categories}
              quick={quickCategories.map((c) => ({ id: c.id, name: c.name, emoji: categoryEmoji(c) }))}
              subOptions={subOptions}
              splitLeft={splitLeft}
              error={errors.splits}
              clearError={() => setErrors((x) => ({ ...x, splits: '' }))}
            />
          ) : (
            needsCategory && (
              <Field label="Category">
                {(id) => (
                  <select id={id} className="field" value={form.categoryId} onChange={(e) => set('categoryId', e.target.value)}>
                    <option value="">None</option>
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>{c.name}</option>
                    ))}
                  </select>
                )}
              </Field>
            )
          )}

          {(type === 'expense' || type === 'income') && (
            <div className="grid grid-cols-2 gap-3">
              <Field label={type === 'expense' ? 'Paid with' : 'Received by'}>
                {(id) => (
                  <select id={id} className="field" value={form.method} onChange={(e) => set('method', e.target.value as PaymentMethod | '')}>
                    <option value="">Not set</option>
                    {PAYMENT_METHODS.filter((m) => type === 'expense' || m.id !== 'credit_card').map((m) => (
                      <option key={m.id} value={m.id}>{m.name}</option>
                    ))}
                  </select>
                )}
              </Field>
              {!credit && (
                <Field label={type === 'expense' ? 'Money from' : 'Into'}>
                  {(id) => (
                    <select id={id} className="field" value={poolValue} onChange={(e) => set('pool', e.target.value as PoolId)}>
                      {poolOptions.map((p) => (
                        <option key={p.id} value={p.id}>{p.name}</option>
                      ))}
                    </select>
                  )}
                </Field>
              )}
              {type === 'expense' && (
                <Field label="Funded from">
                  {(id) => (
                    <select id={id} className="field" value={form.funding} onChange={(e) => set('funding', e.target.value as FundingSource | '')}>
                      <option value="">Not set</option>
                      {FUNDING_SOURCES.map((f) => (
                        <option key={f.id} value={f.id}>{f.name}</option>
                      ))}
                    </select>
                  )}
                </Field>
              )}
            </div>
          )}

          {type === 'transfer' && (
            <div className="grid grid-cols-2 gap-3">
              <Field label="From" error={errors.pool}>
                {(id) => (
                  <select id={id} className="field" value={form.pool} onChange={(e) => set('pool', e.target.value as PoolId)}>
                    <option value="">Choose…</option>
                    {poolOptions.filter((p) => p.id !== 'investments').map((p) => (
                      <option key={p.id} value={p.id}>{p.name}</option>
                    ))}
                  </select>
                )}
              </Field>
              <Field label="To" error={errors.toPool}>
                {(id) => (
                  <select id={id} className="field" value={form.toPool} onChange={(e) => set('toPool', e.target.value as PoolId)}>
                    <option value="">Choose…</option>
                    {poolOptions.filter((p) => p.id !== 'investments').map((p) => (
                      <option key={p.id} value={p.id}>{p.name}</option>
                    ))}
                  </select>
                )}
              </Field>
              <p className="col-span-2 -mt-1 text-xs text-mute">Moving money between Bank, Cash and Savings. Investments are bought from the Investments screen.</p>
            </div>
          )}

          {(type === 'adjustment' || type === 'liability_create' || type === 'liability_repay') && (
            <Field label={type === 'adjustment' ? 'Pool to adjust' : type === 'liability_create' ? 'Money arrives in' : 'Paid from'} error={errors.pool}>
              {(id) => (
                <select id={id} className="field" value={form.pool || (type === 'adjustment' ? '' : 'bank')} onChange={(e) => set('pool', e.target.value as PoolId)}>
                  {type === 'adjustment' && <option value="">Choose…</option>}
                  {poolOptions.map((p) => (
                    <option key={p.id} value={p.id}>{p.name}</option>
                  ))}
                </select>
              )}
            </Field>
          )}

          {debtNeeded && (
            <Field label={credit ? 'Charged to' : 'Debt'} error={errors.liabilityId}>
              {(id) => (
                <select id={id} className="field" value={form.liabilityId || (credit ? 'credit_card' : '')} onChange={(e) => set('liabilityId', e.target.value)}>
                  {!credit && <option value="">Choose…</option>}
                  {books.liabilities.filter((l) => !l.closed).map((l) => (
                    <option key={l.id} value={l.id}>{l.name}</option>
                  ))}
                </select>
              )}
            </Field>
          )}

          {isSalary && (
            <Field label="This salary is for" hint="A salary received late in the month can belong to the next one.">
              {(id) => (
                <select id={id} className="field" value={form.salaryMonth || baseMonth} onChange={(e) => set('salaryMonth', e.target.value)}>
                  {[-1, 0, 1].map((o) => (
                    <option key={o} value={addMonths(baseMonth, o)}>{monthLabel(addMonths(baseMonth, o))}</option>
                  ))}
                </select>
              )}
            </Field>
          )}

          {type === 'adjustment' && (
            <Field label="Why is it being adjusted?" error={errors.description} hint="Kept with the entry and in its history.">
              {(id) => <input id={id} className="field" autoComplete="off" placeholder="Lost a note, bank charge, found cash…" value={form.description} onChange={(e) => set('description', e.target.value)} />}
            </Field>
          )}

          {type !== 'adjustment' && (
            <div className="rounded-2xl border border-hairline">
              <button type="button" onClick={() => setShowMore((v) => !v)} aria-expanded={showMore} className="flex w-full items-center justify-between px-4 py-3 text-sm font-medium">
                Additional details
                <ChevronDown size={16} className={`transition-transform ${showMore ? 'rotate-180' : ''}`} aria-hidden />
              </button>
              {showMore && (
                <div className="space-y-4 border-t border-hairline p-4">
                  {type === 'income' && (
                    <Field label="Who paid you?">
                      {(id) => <input id={id} className="field" autoComplete="off" value={form.incomeSource} onChange={(e) => set('incomeSource', e.target.value)} />}
                    </Field>
                  )}
                  <Field label="Description">
                    {(id) => <input id={id} className="field" autoComplete="off" value={form.description} onChange={(e) => set('description', e.target.value)} />}
                  </Field>
                  <Field label="Notes">
                    {(id) => <textarea id={id} className="field min-h-20" value={form.notes} onChange={(e) => set('notes', e.target.value)} />}
                  </Field>

                  {type === 'expense' && (
                    <Field label="Was it worth it?" hint="You can also answer later, when the app asks.">
                      {(id) => (
                        <select id={id} className="field" value={form.reflection} onChange={(e) => set('reflection', e.target.value as Reflection | '')}>
                          <option value="">Not yet</option>
                          {REFLECTIONS.map((r) => (
                            <option key={r.id} value={r.id}>{r.name} · {r.hint}</option>
                          ))}
                        </select>
                      )}
                    </Field>
                  )}

                  <div>
                    <span className="mb-1.5 block text-sm text-mute">Picture</span>
                    {photoSrc ? (
                      <div className="flex items-center gap-3">
                        <img src={photoSrc} alt="Attached to this entry" className="size-16 rounded-xl border border-hairline object-cover" referrerPolicy="no-referrer" />
                        <button type="button" className="btn-quiet" onClick={() => { setPendingImage(null); setForm((f) => ({ ...f, imageRef: '', imageUrl: '' })); }}>Remove picture</button>
                      </div>
                    ) : (
                      <label className="btn-quiet cursor-pointer">
                        <ImagePlus size={16} aria-hidden /> Add a picture
                        <input type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" onChange={(e) => void pickFile(e.target.files?.[0])} />
                      </label>
                    )}
                    {imageError && <p role="alert" className="mt-1 text-xs text-ruby">{imageError}</p>}
                    {!photoSrc && (
                      <Field label="…or a link to one" error={errors.imageUrl} className="mt-3">
                        {(id) => <input id={id} className="field" inputMode="url" placeholder="https://" value={form.imageUrl} onChange={(e) => set('imageUrl', e.target.value)} />}
                      </Field>
                    )}
                    <p className="mt-1 text-xs text-mute">JPG, PNG or WebP, up to 5 MB. One picture per entry.</p>
                  </div>
                </div>
              )}
            </div>
          )}

          {errors.form && <p role="alert" className="text-sm text-ruby">{errors.form}</p>}
          {Object.entries(errors).some(([k, v]) => v && !['amount', 'title', 'date', 'time', 'form', 'splits', 'description', 'imageUrl', 'pool', 'toPool'].includes(k)) && (
            <p role="alert" className="text-sm text-ruby">{Object.entries(errors).filter(([, v]) => v).map(([, v]) => v).join(' ')}</p>
          )}

          <div className="sticky -bottom-6 -mx-6 -mb-6 flex justify-end gap-2 border-t border-hairline bg-white/95 px-6 py-3 backdrop-blur">
            <button type="button" className="btn-quiet" onClick={onClose}>Cancel</button>
            <button type="submit" className="btn-primary" disabled={busy}>{editing ? 'Save changes' : 'Save'}</button>
          </div>
        </form>
      )}
      <TripForm open={newTrip} onClose={() => setNewTrip(false)} onSaved={(t) => set('tripId', t.id)} />
    </Modal>
  );
}

type SubOptions = Map<string, Set<string>>;

function SubField({ id, categoryId, value, onChange, subOptions, label }: { id: string; categoryId: string; value: string; onChange: (v: string) => void; subOptions: SubOptions; label: string }) {
  const options = [...(subOptions.get(categoryId) ?? [])].sort();
  return (
    <>
      <input id={id} aria-label={label} className="field" autoComplete="off" list={`${id}-list`} placeholder="Subcategory" value={value} onChange={(e) => onChange(e.target.value)} />
      <datalist id={`${id}-list`}>{options.map((o) => <option key={o} value={o} />)}</datalist>
    </>
  );
}

/** What was bought. One item by default; split it when a single payment covers several categories or products. */
function ItemsEditor({ form, setForm, categories, quick, subOptions, splitLeft, error, clearError }: { form: FormState; setForm: Dispatch<SetStateAction<FormState>>; categories: { id: string; name: string }[]; quick: { id: string; name: string; emoji: string }[]; subOptions: SubOptions; splitLeft: number; error?: string; clearError: () => void }) {
  const catSelect = (value: string, onChange: (v: string) => void, label: string) => (
    <select aria-label={label} className="field" value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="">Category…</option>
      {categories.map((c) => (
        <option key={c.id} value={c.id}>{c.name}</option>
      ))}
    </select>
  );
  const patchLine = (i: number, patch: Partial<SplitLine>) => {
    clearError();
    setForm((f) => ({ ...f, splits: f.splits.map((x, j) => (j === i ? { ...x, ...patch } : x)) }));
  };

  if (!form.splitOn) {
    return (
      <div className="space-y-3">
        <div className="swipe-row swipe-in-sheet" role="group" aria-label="Quick categories">
          {quick.map((c) => (
            <button key={c.id} type="button" className="sticker" aria-pressed={form.categoryId === c.id} onClick={() => setForm((f) => ({ ...f, categoryId: f.categoryId === c.id ? '' : c.id, subcategory: f.categoryId === c.id ? f.subcategory : '' }))}>
              <span aria-hidden>{c.emoji}</span> {c.name}
            </button>
          ))}
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Category">{(id) => <select id={id} className="field" value={form.categoryId} onChange={(e) => setForm((f) => ({ ...f, categoryId: e.target.value }))}>
            <option value="">None</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </select>}</Field>
          <Field label="Subcategory">{(id) => <SubField id={id} label="Subcategory" categoryId={form.categoryId} value={form.subcategory} onChange={(v) => setForm((f) => ({ ...f, subcategory: v }))} subOptions={subOptions} />}</Field>
        </div>
        <Field label="What you bought" hint="The particular item, like Whopper Meal or Dairy Milk.">
          {(id) => <input id={id} className="field" autoComplete="off" placeholder="Item or purchase" value={form.particular} onChange={(e) => setForm((f) => ({ ...f, particular: e.target.value }))} />}
        </Field>
        <button
          type="button"
          className="inline-flex items-center gap-1 text-sm font-medium text-brand"
          onClick={() => setForm((f) => ({ ...f, splitOn: true, splits: [{ categoryId: f.categoryId, subcategory: f.subcategory, title: f.particular, text: '' }, { categoryId: '', subcategory: '', title: '', text: '' }] }))}
        >
          <Plus size={14} aria-hidden /> Split into several items
        </button>
      </div>
    );
  }

  return (
    <fieldset className="space-y-3">
      <legend className="mb-1 text-sm font-medium">Items in this purchase</legend>
      {form.splits.map((l, i) => (
        <div key={i} className="space-y-2 rounded-xl border border-hairline bg-surface p-3">
          <div className="grid grid-cols-2 gap-2">
            {catSelect(l.categoryId, (v) => patchLine(i, { categoryId: v }), `Category for item ${i + 1}`)}
            <SubField id={`sub-${i}`} label={`Subcategory for item ${i + 1}`} categoryId={l.categoryId} value={l.subcategory} onChange={(v) => patchLine(i, { subcategory: v })} subOptions={subOptions} />
          </div>
          <div className="grid grid-cols-[1fr_7rem_auto] items-center gap-2">
            <input aria-label={`Item ${i + 1}`} className="field" autoComplete="off" placeholder="Item" value={l.title} onChange={(e) => patchLine(i, { title: e.target.value })} />
            <input aria-label={`Amount for item ${i + 1}`} className="field money" inputMode="decimal" placeholder="0" value={l.text} onChange={(e) => patchLine(i, { text: e.target.value })} />
            <button type="button" aria-label={`Remove item ${i + 1}`} className="rounded-lg p-2.5 text-mute hover:text-ruby" onClick={() => setForm((f) => ({ ...f, splits: f.splits.filter((_, j) => j !== i) }))}>
              <Trash2 size={16} />
            </button>
          </div>
        </div>
      ))}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className="flex gap-3">
          <button type="button" className="inline-flex items-center gap-1 font-medium text-brand" onClick={() => setForm((f) => ({ ...f, splits: [...f.splits, { categoryId: '', subcategory: '', title: '', text: '' }] }))}>
            <Plus size={14} aria-hidden /> Add an item
          </button>
          {splitLeft > 0 && form.splits.length > 0 && (
            <button type="button" className="font-medium text-brand" onClick={() => setForm((f) => {
              const last = f.splits.length - 1;
              return { ...f, splits: f.splits.map((x, j) => (j === last ? { ...x, text: paiseToInput((lineAmount(x) ?? 0) + splitLeft) } : x)) };
            })}>
              Put the rest on the last item
            </button>
          )}
          <button type="button" className="font-medium text-mute hover:text-ink" onClick={() => setForm((f) => { const first = f.splits[0]; return { ...f, splitOn: false, categoryId: first?.categoryId ?? f.categoryId, subcategory: first?.subcategory ?? '', particular: first?.title ?? '' }; })}>
            Back to one item
          </button>
        </span>
        <span className={splitLeft === 0 && form.amount !== null ? 'text-emerald' : 'text-mute'}>{form.amount === null ? 'Enter the total first' : splitLeft === 0 ? 'Adds up to the total' : splitLeft > 0 ? `${formatINR(splitLeft)} left to assign` : `${formatINR(-splitLeft)} too much`}</span>
      </div>
      {error && <p role="alert" className="text-xs text-ruby">{error}</p>}
    </fieldset>
  );
}
