import { Download } from 'lucide-react';
import { useMemo, useState } from 'react';
import { dateLabel } from '../domain/dates';
import { applyFilter, emptyFilter } from '../domain/filters';
import { buildLedger } from '../domain/ledger';
import { formatINR } from '../domain/money';
import { buildReportTable, DEFAULT_REPORT_COLUMNS, REPORT_COLUMNS, TYPE_NAMES, type ReportColumn } from '../domain/reports';
import { PAYMENT_METHODS, type PaymentMethod, type TxType } from '../domain/types';
import { toCsv } from '../export/csv';
import { downloadBlob, MIME } from '../export/download';
import { buildPdf } from '../export/pdf';
import { reportWorkbook } from '../export/xlsx';
import { useBooks, useToday } from '../hooks/useBooks';
import { useApp } from '../state';
import { Compare } from './reports/Compare';
import { Chip, EmptyState, Field, PageHeader, Panel, Segmented, Stat } from '../ui/kit';
import { toast } from '../ui/Toast';
import { PERIOD_OPTIONS, normalizeRange, resolvePeriod, type PeriodChoice } from './home/periods';

const TYPES: TxType[] = ['expense', 'income', 'refund', 'investment_contribution', 'investment_redemption', 'investment_return', 'transfer', 'adjustment'];
const PREVIEW_ROWS = 100;

const toggle = <T,>(list: T[], v: T): T[] => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);

export function ReportsPage() {
  const books = useBooks();
  const today = useToday();
  const mode = useApp((s) => s.mode);
  const [choice, setChoice] = useState<PeriodChoice>('this_month');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [types, setTypes] = useState<TxType[]>([]);
  const [cats, setCats] = useState<string[]>([]);
  const [methods, setMethods] = useState<PaymentMethod[]>([]);
  const [columns, setColumns] = useState<ReportColumn[]>(DEFAULT_REPORT_COLUMNS);
  const [everything, setEverything] = useState(false);

  const range = useMemo(() => normalizeRange(from, to, today), [from, to, today]);
  const period = useMemo(() => resolvePeriod(choice, today, range), [choice, today, range]);

  const entries = useMemo(() => {
    const pool = books.visible.filter((t) => t.type !== 'opening' && (everything || t.status === 'posted'));
    return applyFilter(pool, { ...emptyFilter(), from: period.from, to: period.to, types, categories: cats, methods }, books.categoryById);
  }, [books.visible, books.categoryById, period, types, cats, methods, everything]);

  const table = useMemo(() => {
    const chosen = REPORT_COLUMNS.filter((c) => columns.includes(c.key)).map((c) => c.key);
    // Totals come from exactly the rows shown, so a filtered report adds up.
    return { ...buildReportTable(entries, books.categoryById, chosen, buildLedger(entries), period.from, period.to), amountIndex: chosen.indexOf('amount') };
  }, [entries, books.categoryById, columns, period]);

  const subtitle = `${period.label}${period.kind === 'custom' ? '' : ` (${dateLabel(period.from)} to ${dateLabel(period.to)})`}`;
  const file = (ext: string) => `money-report-${today}.${ext}`;
  const sample = mode === 'dummy';

  function exportAs(kind: 'csv' | 'xlsx' | 'pdf') {
    try {
      if (kind === 'csv') downloadBlob(file('csv'), toCsv(table), MIME.csv);
      if (kind === 'xlsx') downloadBlob(file('xlsx'), reportWorkbook(table, 'Money report', subtitle), MIME.xlsx);
      if (kind === 'pdf') {
        const bytes = buildPdf({
          title: 'Money report',
          subtitle: `${subtitle}${sample ? ' · sample data' : ''} · generated ${dateLabel(today)}`,
          summary: [
            ['Entries', String(table.totals.count)],
            ['Income', formatINR(table.totals.income)],
            ['Spending', formatINR(table.totals.spent)],
            ['Invested', formatINR(table.totals.invested)],
          ],
          table,
          numeric: table.amountIndex >= 0 ? [table.amountIndex] : [],
          footer: 'Generated on this device',
        });
        downloadBlob(file('pdf'), bytes, MIME.pdf);
      }
      toast('Report downloaded');
    } catch {
      toast('Couldn’t create the file. Try again.');
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Reports"
        subtitle="Choose what to include, check the preview, then download it."
        actions={
          <>
            <button type="button" className="btn-quiet" onClick={() => exportAs('csv')} disabled={entries.length === 0}><Download size={15} aria-hidden /> CSV</button>
            <button type="button" className="btn-quiet" onClick={() => exportAs('xlsx')} disabled={entries.length === 0}><Download size={15} aria-hidden /> Excel</button>
            <button type="button" className="btn-primary" onClick={() => exportAs('pdf')} disabled={entries.length === 0}><Download size={15} aria-hidden /> PDF</button>
          </>
        }
      />
      {sample && <p className="rounded-xl bg-orange-100 px-4 py-3 text-sm text-orange-700">This report is made from sample data. Nothing in it is real.</p>}

      <Panel title="What to include">
        <div className="space-y-5">
          <div className="space-y-3">
            <Segmented label="Period" value={choice} onChange={setChoice} options={PERIOD_OPTIONS} />
            {choice === 'custom' && (
              <div className="grid max-w-md grid-cols-2 gap-3">
                <Field label="From">{(id) => <input id={id} type="date" className="field" value={range.from} onChange={(e) => setFrom(e.target.value)} />}</Field>
                <Field label="To">{(id) => <input id={id} type="date" className="field" value={range.to} onChange={(e) => { setFrom(range.from); setTo(e.target.value); }} />}</Field>
              </div>
            )}
          </div>
          <fieldset><legend className="mb-2 text-sm text-mute">Types of entry (none selected means all)</legend><div className="flex flex-wrap gap-2">{TYPES.map((t) => <Chip key={t} active={types.includes(t)} onClick={() => setTypes(toggle(types, t))}>{TYPE_NAMES[t]}</Chip>)}</div></fieldset>
          <fieldset><legend className="mb-2 text-sm text-mute">Categories</legend><div className="flex flex-wrap gap-2">{books.categories.filter((c) => !c.disabled).map((c) => <Chip key={c.id} active={cats.includes(c.id)} onClick={() => setCats(toggle(cats, c.id))}>{c.name}</Chip>)}</div></fieldset>
          <fieldset><legend className="mb-2 text-sm text-mute">Paid with</legend><div className="flex flex-wrap gap-2">{PAYMENT_METHODS.map((m) => <Chip key={m.id} active={methods.includes(m.id)} onClick={() => setMethods(toggle(methods, m.id))}>{m.name}</Chip>)}</div></fieldset>
          <fieldset>
            <legend className="mb-2 text-sm text-mute">Columns</legend>
            <div className="flex flex-wrap gap-x-5 gap-y-2 text-sm">
              {REPORT_COLUMNS.map((c) => (
                <label key={c.key} className="flex items-center gap-2"><input type="checkbox" checked={columns.includes(c.key)} onChange={() => setColumns(toggle(columns, c.key))} />{c.label}</label>
              ))}
            </div>
            <p className="mt-2 text-xs text-mute">Notes and descriptions are left out unless you tick them. Pictures and internal ids are never included.</p>
          </fieldset>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={everything} onChange={(e) => setEverything(e.target.checked)} /> Also include pending and cancelled entries</label>
        </div>
      </Panel>

      <Compare entries={entries} periodLabel={period.label} />

      <dl className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        <Stat label="Entries" value={String(table.totals.count)} />
        <Stat label="Money in" value={table.totals.income} tone="#10A875" />
        <Stat label="Spending" value={table.totals.spent} />
        <Stat label="Invested" value={table.totals.invested} tone="#1272B8" />
      </dl>

      {entries.length === 0 ? (
        <EmptyState>Nothing matches. Try a wider period or fewer filters.</EmptyState>
      ) : (
        <div className="panel overflow-x-auto">
          <table className="w-full min-w-[34rem] text-sm">
            <caption className="sr-only">Preview of the report</caption>
            <thead>
              <tr className="border-b border-hairline text-left text-xs text-mute">{table.headers.map((h, i) => <th key={h} scope="col" className={`px-4 py-3 font-medium ${i === table.amountIndex ? 'text-right' : ''}`}>{h}</th>)}</tr>
            </thead>
            <tbody>
              {table.rows.slice(0, PREVIEW_ROWS).map((r, i) => (
                <tr key={i} className="border-b border-hairline/60 last:border-0">
                  {r.map((v, c) => <td key={c} className={`max-w-[16rem] truncate px-4 py-2.5 ${c === table.amountIndex ? 'money text-right' : ''}`}>{typeof v === 'number' ? formatINR(Math.round(v * 100)) : v}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
          {table.rows.length > PREVIEW_ROWS && <p className="border-t border-hairline px-4 py-3 text-xs text-mute">Showing the first {PREVIEW_ROWS} of {table.rows.length} entries. The download has all of them.</p>}
        </div>
      )}
    </div>
  );
}
