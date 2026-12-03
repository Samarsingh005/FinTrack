import type { ReportTable } from '../domain/reports';

/**
 * A small PDF writer: Helvetica only, tables only. The standard PDF fonts have no ₹ glyph,
 * so the PDF writes "Rs." and any character outside basic Latin becomes a plain stand-in.
 */

const W = [
  278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 278, 278, 584, 584, 584, 556, 1015,
  667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 278, 278, 278, 469, 556, 333,
  556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556, 556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584,
];
const BOLD_FACTOR = 1.06;

export function pdfText(input: string): string {
  return input
    .replace(/₹/g, 'Rs.')
    .replace(/[–—−]/g, '-')
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/→/g, '->')
    .replace(/…/g, '...')
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001F]/g, ' ')
    .replace(/[^\x20-\x7E\u00A0-\u00FF]/g, '?');
}

export function textWidth(text: string, size: number, bold = false): number {
  let units = 0;
  for (const ch of pdfText(text)) units += W[ch.charCodeAt(0) - 32] ?? 556;
  return (units / 1000) * size * (bold ? BOLD_FACTOR : 1);
}

function fit(text: string, width: number, size: number, bold = false): string {
  const t = pdfText(text);
  if (textWidth(t, size, bold) <= width) return t;
  let out = t;
  while (out.length > 1 && textWidth(`${out}...`, size, bold) > width) out = out.slice(0, -1);
  return `${out.trimEnd()}...`;
}

// Latin-1 letters (é, ü) are written as octal escapes, which WinAnsiEncoding reads back as the same letter.
const escape = (s: string): string =>
  s
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)')
    .replace(/[\u00A0-\u00FF]/g, (c) => `\\${c.charCodeAt(0).toString(8).padStart(3, '0')}`);

export interface PdfReport {
  title: string;
  subtitle: string;
  summary: [string, string][];
  table: Pick<ReportTable, 'headers' | 'rows'>;
  /** Column indexes that hold numbers (right-aligned). */
  numeric: number[];
  footer: string;
}

export function buildPdf(report: PdfReport): Uint8Array {
  const landscape = report.table.headers.length > 6;
  const pageW = landscape ? 842 : 595;
  const pageH = landscape ? 595 : 842;
  const margin = 36;
  const usable = pageW - margin * 2;
  const size = 8.5;
  const rowH = 14;

  // Column widths follow the content, then are scaled to fill the page.
  const natural = report.table.headers.map((h, c) => {
    const longest = Math.max(textWidth(h, size, true), ...report.table.rows.map((r) => textWidth(String(typeof r[c] === 'number' ? (r[c] as number).toFixed(2) : (r[c] ?? '')), size)));
    return Math.min(180, longest + 10);
  });
  const total = natural.reduce((a, b) => a + b, 0);
  const widths = natural.map((w) => (w / total) * usable);

  const pages: string[][] = [];
  let ops: string[] = [];
  let y = 0;
  const text = (x: number, yy: number, s: string, bold = false, sz = size, gray = 0) =>
    ops.push(`BT ${gray} g /${bold ? 'F2' : 'F1'} ${sz} Tf ${x.toFixed(2)} ${yy.toFixed(2)} Td (${escape(pdfText(s))}) Tj ET`);
  const line = (yy: number) => ops.push(`0.8 G 0.5 w ${margin} ${yy.toFixed(2)} m ${pageW - margin} ${yy.toFixed(2)} l S`);

  const header = () => {
    let x = margin;
    report.table.headers.forEach((h, c) => {
      const t = fit(h, widths[c] - 6, size, true);
      text(report.numeric.includes(c) ? x + widths[c] - 3 - textWidth(t, size, true) : x + 3, y, t, true);
      x += widths[c];
    });
    line(y - 4);
    y -= rowH;
  };
  const newPage = (first: boolean) => {
    if (ops.length) pages.push(ops);
    ops = [];
    y = pageH - margin;
    if (first) {
      text(margin, y - 8, report.title, true, 16);
      y -= 26;
      text(margin, y, report.subtitle, false, 9.5, 0.35);
      y -= 20;
      for (const [k, v] of report.summary) {
        text(margin, y, k, false, 9.5, 0.35);
        text(margin + 110, y, v, true, 9.5);
        y -= 14;
      }
      y -= 10;
    }
    header();
  };

  newPage(true);
  for (const r of report.table.rows) {
    if (y < margin + 24) newPage(false);
    let x = margin;
    r.forEach((v, c) => {
      const raw = typeof v === 'number' ? v.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : v;
      const t = fit(String(raw), widths[c] - 6, size);
      text(report.numeric.includes(c) ? x + widths[c] - 3 - textWidth(t, size) : x + 3, y, t);
      x += widths[c];
    });
    y -= rowH;
  }
  if (report.table.rows.length === 0) text(margin + 3, y, 'No entries in this period.', false, size, 0.4);
  pages.push(ops);

  // Footers once the page count is known.
  const count = pages.length;
  pages.forEach((p, i) => {
    p.push(`BT 0.45 g /F1 7.5 Tf ${margin} ${margin - 18} Td (${escape(pdfText(report.footer))}) Tj ET`);
    const label = `Page ${i + 1} of ${count}`;
    p.push(`BT 0.45 g /F1 7.5 Tf ${(pageW - margin - textWidth(label, 7.5)).toFixed(2)} ${margin - 18} Td (${label}) Tj ET`);
  });

  // Object layout: 1 catalog, 2 pages, 3 regular font, 4 bold font, then (page, content) pairs.
  const objects: string[] = [];
  const kids = pages.map((_, i) => `${5 + i * 2} 0 R`).join(' ');
  objects[1] = '<< /Type /Catalog /Pages 2 0 R >>';
  objects[2] = `<< /Type /Pages /Kids [${kids}] /Count ${count} >>`;
  objects[3] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>';
  objects[4] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>';
  pages.forEach((p, i) => {
    const content = p.join('\n');
    objects[5 + i * 2] = `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageW} ${pageH}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${6 + i * 2} 0 R >>`;
    objects[6 + i * 2] = `<< /Length ${content.length} >>\nstream\n${content}\nendstream`;
  });

  let out = '%PDF-1.4\n';
  const offsets: number[] = [];
  for (let i = 1; i < objects.length; i += 1) {
    offsets[i] = out.length;
    out += `${i} 0 obj\n${objects[i]}\nendobj\n`;
  }
  const xref = out.length;
  out += `xref\n0 ${objects.length}\n0000000000 65535 f \n`;
  for (let i = 1; i < objects.length; i += 1) out += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  out += `trailer\n<< /Size ${objects.length} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;

  // Everything written is plain ASCII, so characters and bytes are the same thing.
  const bytes = new Uint8Array(out.length);
  for (let i = 0; i < out.length; i += 1) bytes[i] = out.charCodeAt(i) & 0xff;
  return bytes;
}
