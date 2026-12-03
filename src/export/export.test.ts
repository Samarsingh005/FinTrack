import 'fake-indexeddb/auto';
import { unzipSync, strFromU8 } from 'fflate';
import { describe, expect, it } from 'vitest';
import { getDb } from '../data/db';
import { buildBackup, BackupError, restoreBackup, validateBackup } from '../data/backup';
import { Repo } from '../data/repo';
import { toCsv, guardCell } from './csv';
import { buildPdf, pdfText, textWidth } from './pdf';
import { toXlsx, reportWorkbook } from './xlsx';

const table = {
  headers: ['Date', 'Title', 'Amount (INR)'],
  rows: [
    ['2026-12-01', 'Lunch, with "friends"', 450.5],
    ['2026-12-02', '=HYPERLINK("http://evil")', 100],
    ['2026-12-03', '-2+3', 0],
    ['2026-12-04', 'Café ₹ line\nbreak', 1234567.89],
  ] as (string | number)[][],
};

describe('CSV', () => {
  const csv = toCsv(table);
  it('starts with a byte-order mark and uses CRLF', () => {
    expect(csv.charCodeAt(0)).toBe(0xfeff);
    expect(csv.split('\r\n').length).toBe(6);
  });
  it('quotes commas, quotes and line breaks', () => {
    expect(csv).toContain('"Lunch, with ""friends"""');
    expect(csv).toContain('"Café ₹ line\nbreak"');
  });
  it('stops text from running as a formula, but leaves numbers alone', () => {
    expect(csv).toContain("'=HYPERLINK");
    expect(csv).toContain("'-2+3");
    expect(guardCell('normal')).toBe('normal');
    expect(toCsv({ headers: ['a'], rows: [[-5]] })).toContain('-5.00');
  });
});

describe('XLSX', () => {
  const files = unzipSync(toXlsx([{ name: 'Entries', headers: table.headers, rows: table.rows }]));
  it('is a complete workbook package', () => {
    expect(Object.keys(files).sort()).toEqual(['[Content_Types].xml', '_rels/.rels', 'xl/_rels/workbook.xml.rels', 'xl/styles.xml', 'xl/workbook.xml', 'xl/worksheets/sheet1.xml']);
  });
  it('stores amounts as numbers and text as text, escaped', () => {
    const xml = strFromU8(files['xl/worksheets/sheet1.xml']);
    expect(xml).toContain('<v>450.5</v>');
    expect(xml).toContain('<v>1234567.89</v>');
    expect(xml).toContain('&quot;friends&quot;');
    expect(xml).not.toContain('<f>');
  });
  it('builds a report workbook with a summary sheet', () => {
    const f = unzipSync(reportWorkbook({ ...table, totals: { income: 100, spent: 200, invested: 0, count: 4 } }, 'Report', 'Dec 2026'));
    expect(strFromU8(f['xl/workbook.xml'])).toContain('name="Summary"');
  });
});

describe('PDF', () => {
  const rows = Array.from({ length: 120 }, (_, i) => [`2026-12-${String((i % 28) + 1).padStart(2, '0')}`, `Entry ${i} ₹ café`, i * 10.5] as (string | number)[]);
  const bytes = buildPdf({ title: 'Money report', subtitle: 'December 2026', summary: [['Spending', 'Rs. 1,000']], table: { headers: table.headers, rows }, numeric: [2], footer: 'Generated on this device' });
  const text = new TextDecoder('latin1').decode(bytes);
  it('is a well-formed PDF with several pages', () => {
    expect(text.startsWith('%PDF-1.4')).toBe(true);
    expect(text.trimEnd().endsWith('%%EOF')).toBe(true);
    expect(text.match(/\/Type \/Page /g)!.length).toBeGreaterThan(2);
    expect(text).toContain('Page 1 of');
  });
  it('has a cross-reference table that points at the objects', () => {
    const start = Number(/startxref\n(\d+)/.exec(text)![1]);
    expect(text.slice(start, start + 4)).toBe('xref');
    const entries = [...text.slice(start).matchAll(/(\d{10}) 00000 n/g)].map((m) => Number(m[1]));
    entries.forEach((offset, i) => expect(text.slice(offset).startsWith(`${i + 1} 0 obj`)).toBe(true));
  });
  it('uses Rs. instead of the rupee sign, and never emits raw non-Latin text', () => {
    expect(pdfText('₹500 → café 日本')).toBe('Rs.500 -> café ??');
    expect(text).not.toContain('₹');
    expect(text).toContain('Rs.');
  });
  it('measures text', () => {
    expect(textWidth('iii', 10)).toBeLessThan(textWidth('WWW', 10));
  });
});

describe('backup and restore', () => {
  let n = 0;
  const open = (mode: 'dummy' | 'real' = 'real') => {
    n += 1;
    const db = getDb(mode, `backup-test-${n}`);
    let clock = 1_000_000;
    return { db, repo: new Repo(db, { sync: mode === 'real', timezone: 'Asia/Kolkata', now: () => (clock += 1000) }) };
  };

  it('round-trips records, other collections and photos into an empty database', async () => {
    const a = open();
    const img = new Uint8Array([1, 2, 3, 250]).buffer;
    const imageRef = await a.repo.saveAttachment(img, 'image/png');
    const t = await a.repo.addTransaction({ type: 'expense', amount: 500, title: 'x', imageRef });
    await a.repo.saveRecord('budgets', 'budget_2026-12', { month: '2026-12', total: 100, allocations: {} } as never);
    const file = JSON.parse(JSON.stringify(await buildBackup(a.db, 'real')));

    const b = open();
    const r = await restoreBackup(b.db, validateBackup(file, 'real'), { sync: true });
    expect(r).toMatchObject({ added: 2, photos: 1 });
    expect((await b.db.transactions.get(t.id))?.title).toBe('x');
    expect(new Uint8Array((await b.db.attachments.get(imageRef))!.data)).toEqual(new Uint8Array([1, 2, 3, 250]));
    expect(await b.db.outbox.count()).toBeGreaterThanOrEqual(2);
  });

  it('merges: adds what is missing, replaces only older copies, never deletes', async () => {
    const a = open();
    const t = await a.repo.addTransaction({ type: 'expense', amount: 100, title: 'old' });
    const file = JSON.parse(JSON.stringify(await buildBackup(a.db, 'real')));
    await a.repo.updateTransaction(t.id, { title: 'newer' });
    const extra = await a.repo.addTransaction({ type: 'expense', amount: 5, title: 'only here' });

    const kept = await restoreBackup(a.db, validateBackup(file, 'real'), { sync: true });
    expect(kept.updated).toBe(0);
    expect((await a.db.transactions.get(t.id))?.title).toBe('newer');
    expect(await a.db.transactions.get(extra.id)).toBeTruthy();

    file.data.transactions[0].title = 'from file';
    file.data.transactions[0].updatedAt += 10_000_000;
    const replaced = await restoreBackup(a.db, validateBackup(file, 'real'), { sync: true });
    expect(replaced.updated).toBe(1);
    expect((await a.db.transactions.get(t.id))?.title).toBe('from file');
    expect((await a.db.history.toArray()).some((h) => h.reason === 'import')).toBe(true);
  });

  it('refuses the wrong mode, foreign files and damaged data without changing anything', async () => {
    const a = open();
    const sample = JSON.parse(JSON.stringify(await buildBackup(open('dummy').db, 'dummy')));
    expect(() => validateBackup(sample, 'real')).toThrow(/sample-data backup/);
    expect(() => validateBackup({ hello: 1 }, 'real')).toThrow(BackupError);
    expect(() => validateBackup(null, 'real')).toThrow(BackupError);
    const real = JSON.parse(JSON.stringify(await buildBackup(a.db, 'real')));
    expect(() => validateBackup(real, 'dummy')).toThrow(/Real backup/);
    real.data.transactions = [{ nope: true }];
    expect(() => validateBackup(real, 'real')).toThrow(/damaged/);
    real.format = 99;
    expect(() => validateBackup(real, 'real')).toThrow(/newer version/);
  });
});
