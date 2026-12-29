import { useMemo, useState } from 'react';
import { allLines, filterLines, groupLines, knownValues, type GroupBy } from '../../domain/lines';
import { formatINR } from '../../domain/money';
import type { Transaction } from '../../domain/types';
import { useBooks } from '../../hooks/useBooks';
import { Field, Panel, Segmented } from '../../ui/kit';
import { CHART_COLORS } from '../../ui/look';

const BY: { id: GroupBy; label: string }[] = [
  { id: 'subcategory', label: 'Subcategory' },
  { id: 'merchant', label: 'Shop or place' },
  { id: 'item', label: 'Item' },
  { id: 'category', label: 'Category' },
];

/**
 * Compares what was bought across shops, items and subcategories, over the period chosen above.
 * It reads the individual lines of each purchase, so a Zepto order split into snacks and groceries
 * counts each part where it belongs.
 */
export function Compare({ entries, periodLabel }: { entries: Transaction[]; periodLabel: string }) {
  const books = useBooks();
  const [by, setBy] = useState<GroupBy>('merchant');
  const [categoryId, setCategoryId] = useState('');
  const [subcategory, setSubcategory] = useState('');
  const [merchant, setMerchant] = useState('');
  const [q, setQ] = useState('');

  const lines = useMemo(() => allLines(entries, books.categoryById), [entries, books.categoryById]);
  const subs = useMemo(() => knownValues(lines, 'subcategory', categoryId || undefined), [lines, categoryId]);
  const merchants = useMemo(() => knownValues(lines, 'merchant', categoryId || undefined), [lines, categoryId]);
  const shown = useMemo(() => filterLines(lines, { categoryId: categoryId || undefined, subcategory: subcategory || undefined, merchant: merchant || undefined, q }), [lines, categoryId, subcategory, merchant, q]);
  const groups = useMemo(() => groupLines(shown, by), [shown, by]);
  const total = shown.reduce((s, l) => s + l.amount, 0);
  const top = groups[0]?.total ?? 1;

  return (
    <Panel title="Compare what you bought">
      <p className="mb-4 text-sm text-mute">Spending lines for {periodLabel.toLowerCase()}. Try Subcategory “Burgers” grouped by shop to compare Burger King and McDonald’s.</p>
      <div className="space-y-4">
        <Segmented label="Group by" value={by} onChange={setBy} options={BY} />
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Field label="Category">{(id) => <select id={id} className="field" value={categoryId} onChange={(e) => { setCategoryId(e.target.value); setSubcategory(''); setMerchant(''); }}><option value="">All categories</option>{books.categories.filter((c) => c.kind === 'expense' && !c.disabled).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>}</Field>
          <Field label="Subcategory">{(id) => <select id={id} className="field" value={subcategory} onChange={(e) => setSubcategory(e.target.value)}><option value="">All</option>{subs.map((v) => <option key={v} value={v}>{v}</option>)}</select>}</Field>
          <Field label="Shop or place">{(id) => <select id={id} className="field" value={merchant} onChange={(e) => setMerchant(e.target.value)}><option value="">All</option>{merchants.map((v) => <option key={v} value={v}>{v}</option>)}</select>}</Field>
          <Field label="Search items">{(id) => <input id={id} className="field" autoComplete="off" placeholder="Frankie, chocolate…" value={q} onChange={(e) => setQ(e.target.value)} />}</Field>
        </div>

        {groups.length === 0 ? (
          <p className="rounded-xl bg-elevated px-4 py-6 text-center text-sm text-mute">No matching purchases in this period.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[30rem] text-sm">
              <caption className="sr-only">Spending grouped by {BY.find((b) => b.id === by)?.label.toLowerCase()}</caption>
              <thead>
                <tr className="border-b border-hairline text-left text-xs text-mute">
                  <th scope="col" className="py-2 pr-3 font-medium">{BY.find((b) => b.id === by)?.label}</th>
                  <th scope="col" className="px-3 py-2 text-right font-medium">Times</th>
                  <th scope="col" className="px-3 py-2 text-right font-medium">Average</th>
                  <th scope="col" className="px-3 py-2 text-right font-medium">Total</th>
                  <th scope="col" className="w-32 py-2 pl-3 font-medium"><span className="sr-only">Share</span></th>
                </tr>
              </thead>
              <tbody>
                {groups.map((g, i) => (
                  <tr key={g.key} className="border-b border-hairline/60 last:border-0">
                    <th scope="row" className="py-2.5 pr-3 text-left font-medium">{g.label}</th>
                    <td className="money px-3 py-2.5 text-right">{g.count}</td>
                    <td className="money px-3 py-2.5 text-right">{formatINR(g.average)}</td>
                    <td className="money px-3 py-2.5 text-right font-semibold">{formatINR(g.total)}</td>
                    <td className="py-2.5 pl-3" aria-hidden>
                      <span className="block h-2 overflow-hidden rounded-full bg-elevated"><span className="block h-full rounded-full" style={{ width: `${Math.max(3, (g.total / top) * 100)}%`, background: CHART_COLORS[i % CHART_COLORS.length] }} /></span>
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="border-t border-hairline text-sm font-semibold"><td className="py-2.5 pr-3">All shown</td><td className="money px-3 text-right">{shown.length}</td><td /><td className="money px-3 text-right">{formatINR(total)}</td><td /></tr>
              </tfoot>
            </table>
          </div>
        )}
      </div>
    </Panel>
  );
}
