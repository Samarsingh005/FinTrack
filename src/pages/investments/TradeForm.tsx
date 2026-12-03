import { useMemo, useState, type FormEvent } from 'react';
import { deviceTimeZone, localDateOf, localTimeOf } from '../../domain/dates';
import { formatScaled, parseScaled } from '../../domain/investments';
import { formatINR, type Paise } from '../../domain/money';
import { FUNDING_SOURCES, POOLS, type FundingSource, type Investment, type PoolId, type Transaction } from '../../domain/types';
import { ValidationError } from '../../domain/validate';
import { useApp } from '../../state';
import { Field, MoneyField, Segmented } from '../../ui/kit';
import { Modal } from '../../ui/Modal';
import { toast } from '../../ui/Toast';
import { checkTrade, formatPrice, resolveAmounts, sellPreview, type Basis, type TradeMode } from './calc';

interface Props {
  mode: TradeMode;
  investment: Investment;
  /** Every counted trade of every holding (the resolved list), used for the "you hold" check. */
  txs: Transaction[];
  /** The stored record when editing a trade. */
  editing?: Transaction;
  onClose: () => void;
}

export function TradeForm(props: Props) {
  return <Modal open title={`${props.editing ? 'Edit' : props.mode === 'buy' ? 'Buy' : 'Sell'} · ${props.investment.name}`} onClose={props.onClose}><Form {...props} /></Modal>;
}

const scaledText = (v: number | undefined): string => (v ? formatScaled(v).replace(/,/g, '') : '');

function Form({ mode, investment, txs, editing, onClose }: Props) {
  const repo = useApp((s) => s.repo);
  const tz = deviceTimeZone();
  const [date, setDate] = useState(editing?.date ?? localDateOf(Date.now(), tz));
  const [time, setTime] = useState(editing?.time ?? localTimeOf(Date.now(), tz));
  const [unitsText, setUnitsText] = useState(scaledText(editing?.units));
  const [basis, setBasis] = useState<Basis>(editing ? 'total' : 'price');
  const [priceText, setPriceText] = useState('');
  const [total, setTotal] = useState<Paise | null>(editing?.amount ?? null);
  const [totalOk, setTotalOk] = useState(true);
  const [extra, setExtra] = useState<Paise | null>(mode === 'buy' ? (editing?.detail?.fees ?? null) : (editing?.detail?.charges ?? null));
  const [funding, setFunding] = useState<FundingSource | ''>(editing?.fundingSource ?? (mode === 'buy' ? 'current_salary' : ''));
  const [pool, setPool] = useState<PoolId>(editing?.pool ?? 'bank');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  const units = parseScaled(unitsText);
  const price = parseScaled(priceText);
  const { price: shownPrice, amount } = resolveAmounts(units, basis, price, total);
  const preview = useMemo(
    () => (mode === 'sell' ? sellPreview(txs, investment.id, date, time, units, amount, extra, editing?.id) : null),
    [mode, txs, investment.id, date, time, units, amount, extra, editing?.id],
  );

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!repo || busy) return;
    const found: Record<string, string> = {};
    if (unitsText.trim() !== '' && units === null) found.units = 'Use a number with up to four decimals.';
    if (basis === 'price' && priceText.trim() !== '' && price === null) found.price = 'Use a number with up to four decimals.';
    if (basis === 'total' && !totalOk) found.amount = 'Enter an amount like 250 or 99.50.';
    Object.assign(found, checkTrade({ mode, units, amount, held: preview?.held ?? 0, charges: mode === 'sell' ? extra : null, fees: mode === 'buy' ? extra : null }));
    if (mode === 'buy') delete found.held;
    if (Object.keys(found).length > 0) return setErrors(found);

    setBusy(true);
    try {
      // The cost of what is sold is worked out from the holding's history; it is never stored here.
      const detail = extra ? (mode === 'buy' ? { fees: extra } : { charges: extra }) : undefined;
      const common = { investmentId: investment.id, units: units as number, amount, date, time, pool, detail };
      if (editing) {
        await repo.updateTransaction(editing.id, { ...common, fundingSource: mode === 'buy' ? funding || undefined : undefined });
        toast('Changes saved');
      } else {
        await repo.addTransaction({
          ...common,
          type: mode === 'buy' ? 'investment_contribution' : 'investment_redemption',
          title: `${mode === 'buy' ? 'Bought' : 'Sold'} ${investment.name}`,
          fundingSource: mode === 'buy' ? funding || undefined : undefined,
          status: 'posted',
        });
        toast(mode === 'buy' ? 'Purchase added' : 'Sale added');
      }
      onClose();
    } catch (err) {
      setErrors({ form: err instanceof ValidationError ? err.message : 'Couldn’t save. Try again.' });
    } finally {
      setBusy(false);
    }
  }

  const clear = (k: string) => setErrors((e) => (e[k] || e.form ? { ...e, [k]: '', form: '' } : e));
  const gain = preview?.realised ?? 0;

  return (
    <form onSubmit={submit} className="space-y-4" noValidate>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Date">{(id) => <input id={id} type="date" className="field" value={date} onChange={(e) => setDate(e.target.value)} />}</Field>
        <Field label="Time">{(id) => <input id={id} type="time" className="field" value={time} onChange={(e) => setTime(e.target.value)} />}</Field>
      </div>

      <Field label="Units" error={errors.units} hint={mode === 'sell' ? `You hold ${formatScaled(preview?.held ?? 0)} units on this date.` : undefined}>
        {(id) => (
          <div className="flex gap-2">
            <input id={id} className="field money" inputMode="decimal" autoComplete="off" autoFocus placeholder="0" value={unitsText} onChange={(e) => { setUnitsText(e.target.value); clear('units'); }} />
            {mode === 'sell' && (preview?.held ?? 0) > 0 && (
              <button type="button" className="btn-quiet shrink-0" onClick={() => { setUnitsText(scaledText(preview?.held)); clear('units'); }}>Sell all</button>
            )}
          </div>
        )}
      </Field>

      <div className="space-y-3">
        <Segmented label="How do you know the amount?" value={basis} onChange={setBasis} options={[{ id: 'price', label: 'I know the price' }, { id: 'total', label: 'I know the total' }]} />
        {basis === 'price' ? (
          <Field label="Price per unit (₹)" error={errors.price ?? errors.amount}>
            {(id) => <input id={id} className="field money" inputMode="decimal" autoComplete="off" placeholder="0" value={priceText} onChange={(e) => { setPriceText(e.target.value); clear('price'); clear('amount'); }} />}
          </Field>
        ) : (
          <MoneyField label={mode === 'buy' ? 'Total paid' : 'Total received (before charges)'} value={total} error={errors.amount} onChange={(v, ok) => { setTotal(v); setTotalOk(ok); clear('amount'); }} />
        )}
        <p className="text-sm text-mute" aria-live="polite">
          {amount !== null && units ? (
            basis === 'price' ? <>Total <span className="money text-ink">{formatINR(amount)}</span></> : <>Works out to <span className="money text-ink">{formatPrice(shownPrice)}</span> per unit</>
          ) : 'Enter the units and one of the two to see the other.'}
        </p>
      </div>

      <MoneyField
        label={mode === 'buy' ? 'Fees included in the amount (optional)' : 'Selling charges (optional)'}
        hint={mode === 'buy' ? 'Brokerage and taxes you paid are part of what the units cost.' : 'Brokerage and taxes on the sale reduce your profit.'}
        value={extra}
        error={errors.charges ?? errors.fees}
        onChange={(v) => { setExtra(v); clear('charges'); clear('fees'); }}
      />

      <div className="grid grid-cols-2 gap-3">
        <Field label={mode === 'buy' ? 'Money from' : 'Money into'}>
          {(id) => (
            <select id={id} className="field" value={pool} onChange={(e) => setPool(e.target.value as PoolId)}>
              {POOLS.filter((p) => p.id !== 'investments').map((p) => (
                <option key={p.id} value={p.id}>{p.name}</option>
              ))}
            </select>
          )}
        </Field>
        {mode === 'buy' && (
          <Field label="Funded from">
            {(id) => (
              <select id={id} className="field" value={funding} onChange={(e) => setFunding(e.target.value as FundingSource | '')}>
                <option value="">Not set</option>
                {FUNDING_SOURCES.map((f) => (
                  <option key={f.id} value={f.id}>{f.name}</option>
                ))}
              </select>
            )}
          </Field>
        )}
      </div>

      {mode === 'sell' && preview && units && amount ? (
        <dl className="grid grid-cols-3 gap-3 rounded-xl bg-elevated px-4 py-3 text-sm">
          <div><dt className="text-xs text-mute">Cost of these units</dt><dd className="money mt-0.5">{formatINR(preview.costBasis)}</dd></div>
          <div><dt className="text-xs text-mute">You receive</dt><dd className="money mt-0.5">{formatINR(preview.received)}</dd></div>
          <div><dt className="text-xs text-mute">{gain < 0 ? 'Loss' : 'Profit'}</dt><dd className="money mt-0.5" style={{ color: gain < 0 ? '#E16B72' : '#35C98A' }}>{formatINR(Math.abs(gain))}</dd></div>
        </dl>
      ) : null}

      {errors.form && <p role="alert" className="text-sm text-ruby">{errors.form}</p>}
      <div className="flex justify-end gap-2">
        <button type="button" className="btn-quiet" onClick={onClose}>Cancel</button>
        <button type="submit" className="btn-primary" disabled={busy}>{editing ? 'Save changes' : mode === 'buy' ? 'Add purchase' : 'Add sale'}</button>
      </div>
    </form>
  );
}
