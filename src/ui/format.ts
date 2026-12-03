import type { Paise } from '../domain/money';

/** ₹950, ₹1.2k, ₹12k, ₹1.2L, ₹3.4Cr. Used where space is tight (calendar cells, chart axes). */
export function compactINR(paise: Paise): string {
  const r = Math.abs(paise) / 100;
  const sign = paise < 0 ? '−' : '';
  const trim = (n: number) => String(Math.round(n * 10) / 10).replace(/\.0$/, '');
  if (r >= 1e7) return `${sign}₹${trim(r / 1e7)}Cr`;
  if (r >= 1e5) return `${sign}₹${trim(r / 1e5)}L`;
  if (r >= 1e4) return `${sign}₹${Math.round(r / 1e3)}k`;
  if (r >= 1e3) return `${sign}₹${trim(r / 1e3)}k`;
  return `${sign}₹${Math.round(r)}`;
}
