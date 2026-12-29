import { Check, ChevronDown, Pencil, Plus, Rocket, Trash2, Undo2 } from 'lucide-react';
import { useMemo, useState, type ReactNode } from 'react';
import { applyIpo, checkSale, moveIpoProfit, editIpo, postponeAllotment, recordAllotment, recordNotAllotted, recordRefundReceived, recordSale, reopenIpo, setPlan, sharesHeldOn, type ApplyInput } from '../data/ipoActions';
import { nowParts } from '../data/actions';
import { addDays, dateLabel, deviceTimeZone } from '../domain/dates';
import { expectedBlocked, isOpenIpo, paiseToScaledPrice, profitMoves, STAGE_LABEL, timeline, totalBlocked, viewIpo, type IpoView } from '../domain/ipo';
import { formatINR, paiseToInput, parseRupees, type Paise } from '../domain/money';
import { CHARGE_LABELS, sumCharges, type ChargeBreakdown, type Ipo, type Transaction, type Valuation } from '../domain/types';
import { ValidationError } from '../domain/validate';
import { useBooks, useToday } from '../hooks/useBooks';
import { useApp } from '../state';
import { ConfirmDialog, EmptyState, Field, PageHeader, Stat } from '../ui/kit';
import { Modal } from '../ui/Modal';
import { POOL_NAME } from '../ui/look';
import { toast } from '../ui/Toast';

const messageOf = (err: unknown): string => (err instanceof ValidationError ? err.issues[0]?.message ?? err.message : err instanceof Error ? err.message : 'That did not work. Try again.');

type Dialog =
  | { kind: 'apply'; ipo?: Ipo }
  | { kind: 'allot'; view: IpoView }
  | { kind: 'wait'; view: IpoView }
  | { kind: 'refund'; view: IpoView }
  | { kind: 'plan'; view: IpoView }
  | { kind: 'sale'; view: IpoView; tx?: Transaction }
  | { kind: 'price'; view: IpoView }
  | { kind: 'profit'; views: IpoView[] }
  | { kind: 'delete'; view: IpoView };

export function IpoPage() {
  const books = useBooks();
  const today = useToday();
  const [dialog, setDialog] = useState<Dialog | null>(null);

  const prices = useMemo(() => {
    const latest = new Map<string, Valuation>();
    for (const v of books.valuations) {
      const cur = latest.get(v.investmentId);
      if (!cur || v.date >= cur.date) latest.set(v.investmentId, v);
    }
    return new Map([...latest].map(([id, v]) => [id, Math.round(v.price / 100)] as [string, Paise]));
  }, [books.valuations]);

  const views = useMemo(
    () => books.ipos.map((ipo) => viewIpo(ipo, { txs: books.visible, today, prices })).sort((a, b) => Number(isOpenIpo(b)) - Number(isOpenIpo(a)) || b.ipo.appliedDate.localeCompare(a.ipo.appliedDate)),
    [books.ipos, books.visible, today, prices],
  );
  const blocked = totalBlocked(books.ipos);
  const netPL = views.reduce((s, v) => s + v.netPL, 0);
  const open = views.filter(isOpenIpo).length;
  const asks = views.filter((v) => v.prompt);

  return (
    <div className="space-y-6">
      <PageHeader
        title="IPOs"
        subtitle="Applications, allotments, sales and profit. Money for an application is shown as blocked; it is not an expense."
        actions={
          <button type="button" className="btn-primary" onClick={() => setDialog({ kind: 'apply' })}>
            <Plus size={16} aria-hidden /> Apply for an IPO
          </button>
        }
      />

      <dl className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        <Stat label="Blocked for IPOs" value={blocked} tone="#C95A13" hint="Not part of your spending" />
        <Stat label="Open applications" value={String(open)} />
        <button type="button" className="rounded-2xl text-left ring-offset-2 hover:bg-mint-100/50" onClick={() => setDialog({ kind: 'profit', views: views.filter((v) => v.ipo.outcome === 'allotted') })}>
          <Stat label="Realised profit or loss" value={`${netPL >= 0 ? '+' : '−'}${formatINR(Math.abs(netPL))}`} tone={netPL < 0 ? '#D94B4B' : '#087A57'} hint="After all charges. Tap to see where it went" />
        </button>
        <Stat label="Applications" value={String(views.length)} />
      </dl>

      {asks.map((v) => (
        <div key={v.ipo.id} role="status" className="panel flex flex-wrap items-center justify-between gap-3 border-orange-400 bg-orange-100/60 p-4">
          <p className="text-sm font-semibold">
            {v.prompt === 'allotment' ? `Did you receive the ${v.ipo.company} allotment?` : `You planned to sell ${v.ipo.company} on ${dateLabel(v.ipo.sellOn as string)}. Did you sell?`}
          </p>
          <div className="flex flex-wrap gap-2">
            {v.prompt === 'allotment' ? (
              <>
                <button type="button" className="btn-primary" onClick={() => setDialog({ kind: 'allot', view: v })}>Yes, allotted</button>
                <button type="button" className="btn-blue" onClick={() => repoNotAllotted(v)}>No, not allotted</button>
                <button type="button" className="btn-quiet" onClick={() => setDialog({ kind: 'wait', view: v })}>Not yet declared</button>
              </>
            ) : (
              <>
                <button type="button" className="btn-primary" onClick={() => setDialog({ kind: 'sale', view: v })}>Record the sale</button>
                <button type="button" className="btn-quiet" onClick={() => setDialog({ kind: 'plan', view: v })}>Change plan</button>
              </>
            )}
          </div>
        </div>
      ))}

      {views.length === 0 ? (
        <EmptyState action={<button type="button" className="btn-primary" onClick={() => setDialog({ kind: 'apply' })}>Add an application</button>}>
          No IPO applications yet. Add one when you apply and the app counts down to the allotment.
        </EmptyState>
      ) : (
        <div className="space-y-4">
          {views.map((v) => (
            <IpoCard key={v.ipo.id} view={v} onOpen={setDialog} />
          ))}
        </div>
      )}

      <IpoDialogs dialog={dialog} onClose={() => setDialog(null)} today={today} />
    </div>
  );

  // The quick "not allotted" answer needs no form: it records today.
  function repoNotAllotted(v: IpoView) {
    setDialog({ kind: 'refund', view: { ...v, stage: 'not_allotted' } });
  }
}

function Badge({ children, tone = 'blue' }: { children: ReactNode; tone?: 'blue' | 'green' | 'orange' | 'grey' }) {
  const cls = { blue: 'bg-blue-100 text-blue-800', green: 'bg-green-100 text-green-800', orange: 'bg-orange-100 text-orange-700', grey: 'bg-elevated text-mute' }[tone];
  return <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${cls}`}>{children}</span>;
}

function IpoCard({ view, onOpen }: { view: IpoView; onOpen: (d: Dialog) => void }) {
  const books = useBooks();
  const repo = useApp((s) => s.repo);
  const [more, setMore] = useState(false);
  const { ipo } = view;
  const steps = timeline(view);
  const sales = books.visible.filter((t) => t.type === 'investment_redemption' && t.investmentId === ipo.investmentId).sort((a, b) => `${a.date}${a.time}`.localeCompare(`${b.date}${b.time}`));
  const tone = view.stage === 'sold' || view.stage === 'refunded' ? 'grey' : view.stage === 'holding' || view.stage === 'allotted' || view.stage === 'partially_sold' ? 'green' : view.prompt || view.stage === 'refund_pending' ? 'orange' : 'blue';
  const countdown = view.daysToAllotment === null ? null : view.daysToAllotment > 0 ? `Allotment in ${view.daysToAllotment} ${view.daysToAllotment === 1 ? 'day' : 'days'}` : view.daysToAllotment === 0 ? 'Allotment is due today' : `Allotment was due ${dateLabel(ipo.allotmentDue)}`;

  return (
    <article className="panel p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="flex items-center gap-2 text-lg font-semibold tracking-tight">
            <Rocket size={17} className="shrink-0 text-brand" aria-hidden />
            <span className="truncate">{ipo.company}</span>
            {ipo.demo && <span className="rounded-full bg-mint-950 px-2 py-0.5 text-[10px] font-semibold text-white">Demo Data</span>}
          </h2>
          <p className="mt-1 text-sm text-mute">
            Applied {dateLabel(ipo.appliedDate)} · {ipo.sharesApplied} {ipo.sharesApplied === 1 ? 'share' : 'shares'} at {formatINR(ipo.issuePrice, { alwaysDecimals: ipo.issuePrice % 100 !== 0 })}
            {ipo.broker ? ` · ${ipo.broker}` : ''}
          </p>
        </div>
        <div className="text-right">
          <Badge tone={tone}>{STAGE_LABEL[view.stage]}</Badge>
          {view.blocked > 0 && <p className="money mt-1.5 text-sm font-semibold text-orange-700">{formatINR(view.blocked)} blocked</p>}
        </div>
      </div>

      <ol className="mt-4 flex flex-wrap gap-x-1 gap-y-2" aria-label="Status">
        {steps.map((s, i) => (
          <li key={s.stage} className="flex items-center gap-1 text-xs" aria-current={s.state === 'current' ? 'step' : undefined}>
            <span className={`grid size-5 place-items-center rounded-full border text-[10px] font-bold ${s.state === 'done' ? 'border-green-600 bg-green-600 text-white' : s.state === 'current' ? 'border-orange-600 bg-orange-600 text-mint-950' : 'border-hairline bg-surface text-mute'}`} aria-hidden>
              {s.state === 'done' ? <Check size={11} strokeWidth={3} /> : i + 1}
            </span>
            <span className={s.state === 'upcoming' ? 'text-mute' : 'font-medium'}>{s.label}</span>
            <span className="sr-only">{s.state === 'done' ? ', done' : s.state === 'current' ? ', current' : ', upcoming'}</span>
            {i < steps.length - 1 && <span className="mx-1 h-px w-3 bg-hairline" aria-hidden />}
          </li>
        ))}
      </ol>

      {countdown && <p className="mt-3 text-sm font-medium text-blue-800">{countdown}</p>}

      {ipo.outcome === 'allotted' && (
        <dl className="mt-4 grid grid-cols-2 gap-x-6 gap-y-3 sm:grid-cols-4">
          <Stat label="Allotted" value={`${view.sharesAllotted} ${view.sharesAllotted === 1 ? 'share' : 'shares'}`} hint={`Held now: ${view.sharesHeld}`} />
          <Stat label="Cost" value={view.cost} />
          <Stat label="Sale proceeds" value={view.proceeds} />
          <Stat label="Charges" value={view.charges} tone="#C95A13" />
          <Stat label="Gross profit or loss" value={`${view.grossPL >= 0 ? '+' : '−'}${formatINR(Math.abs(view.grossPL))}`} tone={view.grossPL < 0 ? '#D94B4B' : '#087A57'} />
          <button type="button" className="min-w-0 rounded-2xl text-left hover:bg-mint-100/50" onClick={() => onOpen({ kind: 'profit', views: [view] })}>
            <Stat label="Net profit or loss" value={`${view.netPL >= 0 ? '+' : '−'}${formatINR(Math.abs(view.netPL))}`} tone={view.netPL < 0 ? '#D94B4B' : '#087A57'} hint="Tap to see where it went" />
          </button>
          {view.unrealised !== null && <Stat label="Unrealised on held shares" value={`${view.unrealised >= 0 ? '+' : '−'}${formatINR(Math.abs(view.unrealised))}`} tone={view.unrealised < 0 ? '#D94B4B' : '#087A57'} hint="At the price you entered" />}
          {ipo.plan && <Stat label="Plan" value={ipo.plan === 'hold' ? 'Hold' : `Sell on ${ipo.sellOn ? dateLabel(ipo.sellOn) : '—'}`} />}
        </dl>
      )}
      {ipo.outcome === 'not_allotted' && <p className="mt-3 text-sm text-mute">Not allotted{ipo.outcomeDate ? ` on ${dateLabel(ipo.outcomeDate)}` : ''}. {ipo.refundedDate ? `Refund received on ${dateLabel(ipo.refundedDate)}.` : 'The money stays blocked until you confirm the refund arrived.'}</p>}

      <div className="mt-4 flex flex-wrap gap-2">
        {!ipo.outcome && (
          <>
            <button type="button" className="btn-primary" onClick={() => onOpen({ kind: 'allot', view })}>Allotted</button>
            <button type="button" className="btn-blue" onClick={() => onOpen({ kind: 'refund', view: { ...view, stage: 'not_allotted' } })}>Not allotted</button>
            <button type="button" className="btn-quiet" onClick={() => onOpen({ kind: 'wait', view })}>Not declared yet</button>
          </>
        )}
        {ipo.outcome === 'not_allotted' && !ipo.refundedDate && (
          <button type="button" className="btn-primary" onClick={() => onOpen({ kind: 'refund', view })}>Refund received</button>
        )}
        {ipo.outcome === 'allotted' && view.sharesHeld > 0 && (
          <>
            <button type="button" className="btn-primary" onClick={() => onOpen({ kind: 'sale', view })}>Record a sale</button>
            <button type="button" className="btn-quiet" onClick={() => onOpen({ kind: 'plan', view })}>Hold or sell later</button>
            <button type="button" className="btn-quiet" onClick={() => onOpen({ kind: 'price', view })}>Enter today’s price</button>
          </>
        )}
        <button type="button" className="btn-quiet ml-auto" aria-expanded={more} onClick={() => setMore((m) => !m)}>
          More <ChevronDown size={14} className={more ? 'rotate-180' : ''} aria-hidden />
        </button>
      </div>

      {more && (
        <div className="mt-3 space-y-3 border-t border-hairline pt-3">
          {sales.length > 0 && (
            <div>
              <h3 className="mb-1 text-sm font-semibold">Sales</h3>
              <ul className="divide-y divide-hairline text-sm">
                {sales.map((t) => (
                  <li key={t.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                    <span>
                      {dateLabel(t.date)} · {Math.round((t.units ?? 0) / 10_000)} shares for {formatINR(t.amount ?? 0)}
                      {t.detail?.charges ? <span className="text-mute"> · charges {formatINR(t.detail.charges)}</span> : null}
                    </span>
                    <span className="flex gap-1">
                      <button type="button" className="btn-quiet" onClick={() => onOpen({ kind: 'sale', view, tx: t })}><Pencil size={13} aria-hidden /> Edit</button>
                      <button type="button" aria-label="Delete this sale" className="btn-quiet text-ruby" onClick={() => repo && void repo.deleteTransaction(t.id).then(() => toast('Sale deleted', { label: 'Undo', run: () => void repo.restoreTransaction(t.id) }))}><Trash2 size={13} aria-hidden /></button>
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {(ipo.reference || ipo.notes) && <p className="text-sm text-mute">{[ipo.reference && `Reference ${ipo.reference}`, ipo.notes].filter(Boolean).join(' · ')}</p>}
          <div className="flex flex-wrap gap-2">
            <button type="button" className="btn-quiet" onClick={() => onOpen({ kind: 'apply', ipo })}><Pencil size={13} aria-hidden /> Edit application</button>
            {ipo.outcome && (
              <button
                type="button"
                className="btn-quiet"
                onClick={() => repo && void reopenIpo(repo, ipo.id).then(() => toast('Answer undone')).catch((e) => toast(messageOf(e)))}
              >
                <Undo2 size={13} aria-hidden /> Undo my answer
              </button>
            )}
            <button type="button" className="btn-quiet text-ruby" onClick={() => onOpen({ kind: 'delete', view })}><Trash2 size={13} aria-hidden /> Delete</button>
          </div>
        </div>
      )}
    </article>
  );
}

/** Small helper: a date input in the app's style. */
function DateField({ label, value, onChange, hint }: { label: string; value: string; onChange: (v: string) => void; hint?: string }) {
  return <Field label={label} hint={hint}>{(id) => <input id={id} type="date" className="field" value={value} onChange={(e) => onChange(e.target.value)} />}</Field>;
}

function TextMoney({ label, value, onChange, hint, placeholder }: { label: string; value: string; onChange: (v: string) => void; hint?: string; placeholder?: string }) {
  const bad = value.trim() !== '' && parseRupees(value) === null;
  return <Field label={label} hint={hint} error={bad ? 'Enter an amount like 250 or 99.50.' : undefined}>{(id) => <input id={id} className="field money" inputMode="decimal" autoComplete="off" placeholder={placeholder ?? '0'} value={value} onChange={(e) => onChange(e.target.value)} />}</Field>;
}

function useSubmit(onClose: () => void) {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const run = async (job: () => Promise<unknown>, done: string) => {
    setBusy(true);
    setError('');
    try {
      await job();
      toast(done);
      onClose();
    } catch (e) {
      setError(messageOf(e));
    } finally {
      setBusy(false);
    }
  };
  return { error, busy, run, setError };
}

function IpoDialogs({ dialog, onClose, today }: { dialog: Dialog | null; onClose: () => void; today: string }) {
  const k = dialog?.kind;
  return (
    <>
      <Modal open={k === 'apply'} title={dialog?.kind === 'apply' && dialog.ipo ? 'Edit application' : 'Apply for an IPO'} onClose={onClose}>
        {dialog?.kind === 'apply' && <ApplyForm ipo={dialog.ipo} today={today} onClose={onClose} />}
      </Modal>
      <Modal open={k === 'allot'} title="Record the allotment" onClose={onClose}>
        {dialog?.kind === 'allot' && <AllotForm view={dialog.view} today={today} onClose={onClose} />}
      </Modal>
      <Modal open={k === 'wait'} title="Not declared yet" onClose={onClose}>
        {dialog?.kind === 'wait' && <WaitForm view={dialog.view} today={today} onClose={onClose} />}
      </Modal>
      <Modal open={k === 'refund'} title={dialog?.kind === 'refund' && dialog.view.ipo.outcome === 'not_allotted' ? 'Refund received' : 'Not allotted'} onClose={onClose}>
        {dialog?.kind === 'refund' && <RefundForm view={dialog.view} today={today} onClose={onClose} />}
      </Modal>
      <Modal open={k === 'plan'} title="Hold or sell" onClose={onClose}>
        {dialog?.kind === 'plan' && <PlanForm view={dialog.view} today={today} onClose={onClose} />}
      </Modal>
      <Modal open={k === 'sale'} title={dialog?.kind === 'sale' && dialog.tx ? 'Edit sale' : 'Record a sale'} onClose={onClose}>
        {dialog?.kind === 'sale' && <SaleForm view={dialog.view} tx={dialog.tx} today={today} onClose={onClose} />}
      </Modal>
      <Modal open={k === 'profit'} title="Where the profit went" onClose={onClose}>
        {dialog?.kind === 'profit' && <ProfitDetails views={dialog.views} today={today} />}
      </Modal>
      <Modal open={k === 'price'} title="Today’s price" onClose={onClose}>
        {dialog?.kind === 'price' && <PriceForm view={dialog.view} today={today} onClose={onClose} />}
      </Modal>
      <DeleteIpo view={dialog?.kind === 'delete' ? dialog.view : null} onClose={onClose} />
    </>
  );
}

function ApplyForm({ ipo, today, onClose }: { ipo?: Ipo; today: string; onClose: () => void }) {
  const repo = useApp((s) => s.repo);
  const { error, busy, run } = useSubmit(onClose);
  const [company, setCompany] = useState(ipo?.company ?? '');
  const [date, setDate] = useState(ipo?.appliedDate ?? today);
  const [shares, setShares] = useState(ipo ? String(ipo.sharesApplied) : '');
  const [price, setPrice] = useState(ipo ? paiseToInput(ipo.issuePrice) : '');
  const [blocked, setBlocked] = useState(ipo ? paiseToInput(ipo.amountBlocked) : '');
  const [lot, setLot] = useState(ipo?.lotSize ? String(ipo.lotSize) : '');
  const [broker, setBroker] = useState(ipo?.broker ?? '');
  const [reference, setReference] = useState(ipo?.reference ?? '');
  const [notes, setNotes] = useState(ipo?.notes ?? '');

  const n = Number(shares);
  const p = parseRupees(price);
  const suggested = Number.isInteger(n) && n > 0 && p ? expectedBlocked(n, p) : null;

  const input = (): ApplyInput => ({
    company,
    appliedDate: date,
    sharesApplied: Number(shares),
    issuePrice: p ?? 0,
    amountBlocked: blocked.trim() ? (parseRupees(blocked) ?? 0) : undefined,
    lotSize: lot.trim() ? Number(lot) : undefined,
    broker,
    reference,
    notes,
  });

  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (repo) void run(() => (ipo ? editIpo(repo, ipo.id, input()) : applyIpo(repo, input())), ipo ? 'Application updated' : 'Application saved');
      }}
    >
      <Field label="Company">{(id) => <input id={id} className="field" autoFocus autoComplete="off" value={company} onChange={(e) => setCompany(e.target.value)} />}</Field>
      <DateField label="Applied on" value={date} onChange={setDate} hint="The allotment is due 4 days later." />
      <div className="grid grid-cols-2 gap-3">
        <Field label="Shares applied">{(id) => <input id={id} className="field money" inputMode="numeric" value={shares} onChange={(e) => setShares(e.target.value)} />}</Field>
        <TextMoney label="Issue price per share" value={price} onChange={setPrice} />
      </div>
      <TextMoney label="Amount blocked" value={blocked} onChange={setBlocked} placeholder={suggested ? paiseToInput(suggested) : '0'} hint={suggested ? `Leave empty to use shares × price = ${formatINR(suggested)}.` : 'Leave empty to use shares × price.'} />
      <div className="grid grid-cols-2 gap-3">
        <Field label="Lot size (optional)">{(id) => <input id={id} className="field money" inputMode="numeric" value={lot} onChange={(e) => setLot(e.target.value)} />}</Field>
        <Field label="Broker (optional)">{(id) => <input id={id} className="field" autoComplete="off" value={broker} onChange={(e) => setBroker(e.target.value)} />}</Field>
      </div>
      <Field label="Application reference (optional)">{(id) => <input id={id} className="field" autoComplete="off" value={reference} onChange={(e) => setReference(e.target.value)} />}</Field>
      <Field label="Notes (optional)">{(id) => <textarea id={id} className="field" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} />}</Field>
      {error && <p role="alert" className="text-sm text-ruby">{error}</p>}
      <button type="submit" className="btn-primary w-full" disabled={busy}>{ipo ? 'Save changes' : 'Save application'}</button>
    </form>
  );
}

function WaitForm({ view, today, onClose }: { view: IpoView; today: string; onClose: () => void }) {
  const repo = useApp((s) => s.repo);
  const { error, busy, run } = useSubmit(onClose);
  const [date, setDate] = useState(addDays(today, 1));
  return (
    <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); if (repo) void run(() => postponeAllotment(repo, view.ipo.id, date), 'I will ask again then'); }}>
      <p className="text-sm text-mute">The {view.ipo.company} allotment has not been declared. Pick the day to be asked again.</p>
      <DateField label="Ask me again on" value={date} onChange={setDate} />
      {error && <p role="alert" className="text-sm text-ruby">{error}</p>}
      <button type="submit" className="btn-primary w-full" disabled={busy}>Remind me then</button>
    </form>
  );
}

function RefundForm({ view, today, onClose }: { view: IpoView; today: string; onClose: () => void }) {
  const repo = useApp((s) => s.repo);
  const { error, busy, run } = useSubmit(onClose);
  const [date, setDate] = useState(today);
  const answered = view.ipo.outcome === 'not_allotted';
  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (repo) void run(() => (answered ? recordRefundReceived(repo, view.ipo.id, date) : recordNotAllotted(repo, view.ipo.id, date)), answered ? 'Refund recorded' : 'Saved. Tell me when the refund arrives.');
      }}
    >
      {answered ? (
        <p className="text-sm text-mute">Confirm the {formatINR(view.ipo.amountBlocked)} for {view.ipo.company} is back in your account. Until then it stays blocked.</p>
      ) : (
        <p className="text-sm text-mute">{view.ipo.company} was not allotted. The {formatINR(view.ipo.amountBlocked)} stays marked as blocked until you confirm the refund arrived.</p>
      )}
      <DateField label={answered ? 'Refund arrived on' : 'Result date'} value={date} onChange={setDate} />
      {error && <p role="alert" className="text-sm text-ruby">{error}</p>}
      <button type="submit" className="btn-primary w-full" disabled={busy}>{answered ? 'Refund received' : 'Save'}</button>
    </form>
  );
}

function AllotForm({ view, today, onClose }: { view: IpoView; today: string; onClose: () => void }) {
  const repo = useApp((s) => s.repo);
  const tz = deviceTimeZone();
  const { error, busy, run } = useSubmit(onClose);
  const ipo = view.ipo;
  const [shares, setShares] = useState(String(ipo.sharesApplied));
  const [price, setPrice] = useState(paiseToInput(ipo.issuePrice));
  const [total, setTotal] = useState('');
  const [date, setDate] = useState(today);
  const [plan, setPlan_] = useState<'hold' | 'sell'>('hold');
  const [sellOn, setSellOn] = useState(addDays(today, 1));
  const n = Number(shares);
  const p = parseRupees(price);
  const suggested = Number.isInteger(n) && n > 0 && p ? Math.round(n * p) : null;

  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (!repo) return;
        const now = nowParts(Date.now(), tz);
        void run(
          () => recordAllotment(repo, ipo.id, { sharesAllotted: n, allotPrice: p ?? 0, totalCost: total.trim() ? (parseRupees(total) ?? 0) : (suggested ?? 0), date, time: now.time, plan, sellOn: plan === 'sell' ? sellOn : undefined }),
          'Allotment recorded',
        );
      }}
    >
      <div className="grid grid-cols-2 gap-3">
        <Field label="Shares allotted">{(id) => <input id={id} className="field money" inputMode="numeric" autoFocus value={shares} onChange={(e) => setShares(e.target.value)} />}</Field>
        <TextMoney label="Price per share" value={price} onChange={setPrice} />
      </div>
      <TextMoney label="Total cost" value={total} onChange={setTotal} placeholder={suggested ? paiseToInput(suggested) : '0'} hint={suggested ? `Leave empty to use ${formatINR(suggested)}. This leaves your bank balance now.` : undefined} />
      <DateField label="Allotted on" value={date} onChange={setDate} />
      <fieldset className="space-y-2">
        <legend className="mb-1 text-sm font-medium">What will you do?</legend>
        <label className="flex items-center gap-2 text-sm"><input type="radio" name="plan" checked={plan === 'hold'} onChange={() => setPlan_('hold')} /> Hold the shares</label>
        <label className="flex items-center gap-2 text-sm"><input type="radio" name="plan" checked={plan === 'sell'} onChange={() => setPlan_('sell')} /> Sell them on a date</label>
        {plan === 'sell' && <DateField label="Remind me to sell on" value={sellOn} onChange={setSellOn} hint="A reminder only. Nothing is sold until you record the sale." />}
      </fieldset>
      {error && <p role="alert" className="text-sm text-ruby">{error}</p>}
      <button type="submit" className="btn-primary w-full" disabled={busy}>Save allotment</button>
    </form>
  );
}

function PlanForm({ view, today, onClose }: { view: IpoView; today: string; onClose: () => void }) {
  const repo = useApp((s) => s.repo);
  const { error, busy, run } = useSubmit(onClose);
  const [plan, setPlan_] = useState<'hold' | 'sell'>(view.ipo.plan ?? 'hold');
  const [sellOn, setSellOn] = useState(view.ipo.sellOn ?? addDays(today, 1));
  return (
    <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); if (repo) void run(() => setPlan(repo, view.ipo.id, plan, sellOn), 'Plan saved'); }}>
      <label className="flex items-center gap-2 text-sm"><input type="radio" name="plan2" checked={plan === 'hold'} onChange={() => setPlan_('hold')} /> Hold the shares</label>
      <label className="flex items-center gap-2 text-sm"><input type="radio" name="plan2" checked={plan === 'sell'} onChange={() => setPlan_('sell')} /> Sell on a date</label>
      {plan === 'sell' && <DateField label="Remind me on" value={sellOn} onChange={setSellOn} />}
      {error && <p role="alert" className="text-sm text-ruby">{error}</p>}
      <button type="submit" className="btn-primary w-full" disabled={busy}>Save</button>
    </form>
  );
}

function SaleForm({ view, tx, today, onClose }: { view: IpoView; tx?: Transaction; today: string; onClose: () => void }) {
  const repo = useApp((s) => s.repo);
  const tz = deviceTimeZone();
  const { error, busy, run, setError } = useSubmit(onClose);
  const initialShares = tx ? Math.round((tx.units ?? 0) / 10_000) : view.sharesHeld;
  const initialPrice = tx && tx.units ? Math.round((tx.amount ?? 0) / (tx.units / 10_000)) : 0;
  const [shares, setShares] = useState(String(initialShares));
  const [price, setPrice] = useState(initialPrice ? paiseToInput(initialPrice) : '');
  const [date, setDate] = useState(tx?.date ?? today);
  const [notes, setNotes] = useState(tx?.notes ?? '');
  const [charges, setCharges] = useState<Record<keyof ChargeBreakdown, string>>(() => {
    const c = tx?.detail?.chargeBreakdown;
    return Object.fromEntries(CHARGE_LABELS.map(({ key }) => [key, c?.[key] ? paiseToInput(c[key]) : ''])) as Record<keyof ChargeBreakdown, string>;
  });

  const parsed: ChargeBreakdown = Object.fromEntries(CHARGE_LABELS.map(({ key }) => [key, parseRupees(charges[key]) ?? 0])) as unknown as ChargeBreakdown;
  const n = Number(shares);
  const p = parseRupees(price);
  const gross = Number.isInteger(n) && n > 0 && p ? Math.round(n * p) : 0;
  const totalCharges = sumCharges(parsed);
  const proceeds = gross - totalCharges;

  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (!repo) return;
        const now = nowParts(Date.now(), tz);
        void run(async () => {
          const input = { shares: n, price: p ?? 0, date, time: tx?.time ?? now.time, charges: parsed, notes };
          if (view.ipo.investmentId) checkSale(input, await sharesHeldOn(repo, view.ipo.investmentId, date, tx?.id));
          return recordSale(repo, view.ipo.id, input, tx?.id);
        }, tx ? 'Sale updated' : 'Sale recorded');
      }}
    >
      <p className="text-sm text-mute">{view.sharesHeld} {view.sharesHeld === 1 ? 'share is' : 'shares are'} held now. You can sell some or all of them.</p>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Shares sold">{(id) => <input id={id} className="field money" inputMode="numeric" autoFocus value={shares} onChange={(e) => { setShares(e.target.value); setError(''); }} />}</Field>
        <TextMoney label="Sale price per share" value={price} onChange={setPrice} />
      </div>
      <DateField label="Sold on" value={date} onChange={setDate} />
      <fieldset className="rounded-xl border border-hairline p-3">
        <legend className="px-1 text-sm font-medium">Charges</legend>
        <div className="grid grid-cols-2 gap-3">
          {CHARGE_LABELS.map(({ key, label }) => <TextMoney key={key} label={label} value={charges[key]} onChange={(v) => setCharges((c) => ({ ...c, [key]: v }))} />)}
        </div>
      </fieldset>
      <dl className="rounded-xl bg-mint-100/60 p-3 text-sm">
        <div className="flex justify-between"><dt>Sale amount</dt><dd className="money">{formatINR(gross)}</dd></div>
        <div className="flex justify-between"><dt>Total charges</dt><dd className="money text-orange-700">−{formatINR(totalCharges)}</dd></div>
        <div className="flex justify-between border-t border-hairline pt-1 font-semibold"><dt>You receive</dt><dd className="money">{formatINR(proceeds)}</dd></div>
      </dl>
      <Field label="Notes (optional)">{(id) => <input id={id} className="field" autoComplete="off" value={notes} onChange={(e) => setNotes(e.target.value)} />}</Field>
      {error && <p role="alert" className="text-sm text-ruby">{error}</p>}
      <button type="submit" className="btn-primary w-full" disabled={busy}>{tx ? 'Save sale' : 'Record sale'}</button>
    </form>
  );
}

function PriceForm({ view, today, onClose }: { view: IpoView; today: string; onClose: () => void }) {
  const repo = useApp((s) => s.repo);
  const { error, busy, run } = useSubmit(onClose);
  const [price, setPrice] = useState('');
  const [date, setDate] = useState(today);
  const id = view.ipo.investmentId;
  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        const p = parseRupees(price);
        if (!repo || !id) return;
        void run(async () => {
          if (!p || p <= 0) throw new Error('Enter the price per share.');
          await repo.saveRecord<Valuation>('valuations', `val_${id}_${date}`, { investmentId: id, date, price: paiseToScaledPrice(p) });
        }, 'Price saved');
      }}
    >
      <p className="text-sm text-mute">The price you type is only used to show the unrealised gain on shares you still hold. It never counts as income.</p>
      <TextMoney label="Price per share" value={price} onChange={setPrice} />
      <DateField label="Price as of" value={date} onChange={setDate} />
      {error && <p role="alert" className="text-sm text-ruby">{error}</p>}
      <button type="submit" className="btn-primary w-full" disabled={busy}>Save price</button>
    </form>
  );
}

function DeleteIpo({ view, onClose }: { view: IpoView | null; onClose: () => void }) {
  const repo = useApp((s) => s.repo);
  return (
    <ConfirmDialog
      open={view !== null}
      danger
      title="Delete this application?"
      body={view?.ipo.outcome === 'allotted' ? 'The allotment entry and any sales stay in your activity. Undo the allotment first if you want them removed too.' : 'The application and its blocked amount are removed.'}
      confirmLabel="Delete"
      onConfirm={async () => {
        if (!repo || !view) return;
        await repo.removeRecord('ipos', view.ipo.id);
        onClose();
        toast('Application deleted', { label: 'Undo', run: () => void repo.restoreRecord('ipos', view.ipo.id) });
      }}
      onClose={onClose}
    />
  );
}

/** For each IPO: what was sold, what it earned, where the money landed, and what has been moved on since. */
function ProfitDetails({ views, today }: { views: IpoView[]; today: string }) {
  const books = useBooks();
  if (views.length === 0) return <p className="text-sm text-mute">No IPO has been allotted yet, so there is no profit to show.</p>;
  return (
    <div className="space-y-5">
      {views.map((v) => (
        <ProfitCard key={v.ipo.id} view={v} txs={books.visible} today={today} />
      ))}
      <p className="text-xs text-mute">IPO profit is not salary and not spending. It stays out of your monthly “salary left” number.</p>
    </div>
  );
}

function ProfitCard({ view, txs, today }: { view: IpoView; txs: Transaction[]; today: string }) {
  const repo = useApp((s) => s.repo);
  const tz = deviceTimeZone();
  const { error, busy, run } = useSubmit(() => setAmount(''));
  const sales = txs.filter((t) => t.type === 'investment_redemption' && t.investmentId === view.ipo.investmentId).sort((a, b) => `${a.date}${a.time}`.localeCompare(`${b.date}${b.time}`));
  const moves = profitMoves(view.ipo.id, txs);
  const moved = moves.reduce((sum, t) => sum + (t.amount ?? 0), 0);
  const left = Math.max(0, view.netPL - moved);
  const [amount, setAmount] = useState('');
  const [to, setTo] = useState<'savings' | 'cash'>('savings');
  const parsed = amount.trim() ? parseRupees(amount) : left;
  const sign = view.netPL >= 0 ? '+' : '−';
  return (
    <section className="rounded-2xl border border-hairline p-4">
      <h3 className="flex items-baseline justify-between gap-3 font-semibold">
        <span className="truncate">{view.ipo.company}</span>
        <span className="money" style={{ color: view.netPL < 0 ? '#D94B4B' : '#087A57' }}>{sign}{formatINR(Math.abs(view.netPL))}</span>
      </h3>
      {sales.length === 0 ? (
        <p className="mt-2 text-sm text-mute">No shares sold yet, so nothing has been earned. Record a sale and the profit shows up here.</p>
      ) : (
        <>
          <dl className="mt-3 space-y-1 text-sm">
            <div className="flex justify-between"><dt>Sold for</dt><dd className="money">{formatINR(view.proceeds)}</dd></div>
            <div className="flex justify-between"><dt>Cost of those shares</dt><dd className="money">−{formatINR(Math.max(0, view.proceeds - view.grossPL))}</dd></div>
            <div className="flex justify-between"><dt>Charges</dt><dd className="money text-orange-700">−{formatINR(view.charges)}</dd></div>
            <div className="flex justify-between border-t border-hairline pt-1 font-semibold"><dt>Profit after charges</dt><dd className="money">{sign}{formatINR(Math.abs(view.netPL))}</dd></div>
          </dl>
          <h4 className="mt-4 text-sm font-semibold">Where the money went</h4>
          <ul className="mt-1 space-y-1.5 text-sm">
            {sales.map((t) => (
              <li key={t.id}>
                {dateLabel(t.date)}: <span className="money">{formatINR((t.amount ?? 0) - (t.detail?.charges ?? 0))}</span> from selling {Math.round((t.units ?? 0) / 10_000)} {Math.round((t.units ?? 0) / 10_000) === 1 ? 'share' : 'shares'} was added to your <b>{POOL_NAME[t.pool ?? 'bank']}</b>.
              </li>
            ))}
            {moves.map((t) => (
              <li key={t.id}>
                {dateLabel(t.date)}: <span className="money">{formatINR(t.amount ?? 0)}</span> of the profit was moved from Bank to <b>{t.toPool ? POOL_NAME[t.toPool] : '?'}</b>.
              </li>
            ))}
          </ul>
          <p className="mt-2 text-sm text-mute">
            {view.netPL <= 0 ? 'There is no profit to move.' : left > 0 ? `${formatINR(left)} of the profit is still in your Bank.` : 'All of the profit has been moved.'}
          </p>
          {view.netPL > 0 && left > 0 && (
            <form
              className="mt-3 flex flex-wrap items-end gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                if (!repo) return;
                const now = nowParts(Date.now(), tz);
                void run(() => {
                  if (parsed === null || parsed > left) throw new Error(`You can move up to ${formatINR(left)}.`);
                  return moveIpoProfit(repo, view.ipo.id, { amount: parsed, toPool: to, date: today, time: now.time });
                }, 'Profit moved');
              }}
            >
              <div className="min-w-28 flex-1">
                <TextMoney label="Move this much" value={amount} onChange={setAmount} placeholder={paiseToInput(left)} />
              </div>
              <Field label="To">
                {(id) => (
                  <select id={id} className="field" value={to} onChange={(e) => setTo(e.target.value as 'savings' | 'cash')}>
                    <option value="savings">Savings</option>
                    <option value="cash">Cash (to spend)</option>
                  </select>
                )}
              </Field>
              <button type="submit" className="btn-primary" disabled={busy}>Move</button>
              {error && <p role="alert" className="w-full text-sm text-ruby">{error}</p>}
            </form>
          )}
        </>
      )}
    </section>
  );
}
