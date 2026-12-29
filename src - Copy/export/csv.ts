import type { ReportTable } from '../domain/reports';

/** Spreadsheets run text that starts with these as a formula. A leading apostrophe keeps it text. */
const FORMULA_START = /^[=+\-@\t\r]/;

export const guardCell = (text: string): string => (FORMULA_START.test(text) ? `'${text}` : text);

function field(value: string | number): string {
  const text = typeof value === 'number' ? value.toFixed(2) : guardCell(value);
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/** CSV that opens correctly in Excel: byte-order mark so ₹ and accents survive, CRLF line ends. */
export function toCsv(table: Pick<ReportTable, 'headers' | 'rows'>): string {
  const lines = [table.headers.map(field).join(','), ...table.rows.map((r) => r.map(field).join(','))];
  return `﻿${lines.join('\r\n')}\r\n`;
}
