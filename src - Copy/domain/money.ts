/**
 * Money is always an integer number of paise (1 rupee = 100 paise).
 * Floating-point is only ever used at the very edge, for display.
 */
export type Paise = number;

export function isPaise(value: unknown): value is Paise {
  return typeof value === 'number' && Number.isSafeInteger(value);
}

/**
 * Parse what a person typed ("1,234.50", "₹500", ".5") into integer paise.
 * Returns null for blank or unusable input (more than two decimals, letters, etc.).
 */
export function parseRupees(input: string | number | null | undefined): Paise | null {
  if (input === null || input === undefined) return null;
  if (typeof input === 'number') {
    return Number.isFinite(input) ? Math.round(input * 100) : null;
  }
  const cleaned = input.replace(/[₹,\s]/g, '').replace(/^rs\.?/i, '');
  if (cleaned === '') return null;
  const match = /^(-)?(\d*)(?:\.(\d{0,2}))?$/.exec(cleaned);
  if (!match) return null;
  const [, negative, whole = '', fraction = ''] = match;
  if (whole === '' && fraction === '') return null;
  const paise = Number(whole === '' ? '0' : whole) * 100 + Number(fraction.padEnd(2, '0') || '0');
  if (!Number.isSafeInteger(paise)) return null;
  return negative ? -paise : paise;
}

const grouping = new Intl.NumberFormat('en-IN');

export interface FormatOptions {
  /** Prefix "+" on positive values (negative values always get "−"). */
  showSign?: boolean;
  /** Always show two decimals, even for whole rupees. */
  alwaysDecimals?: boolean;
}

/** Format paise as Indian-grouped rupees, e.g. 12345600 → "₹1,23,456". */
export function formatINR(paise: Paise | null | undefined, options: FormatOptions = {}): string {
  if (paise === null || paise === undefined) return '—';
  const negative = paise < 0;
  const abs = Math.abs(paise);
  const rupees = Math.trunc(abs / 100);
  const remainder = abs % 100;
  let text = grouping.format(rupees);
  if (remainder !== 0 || options.alwaysDecimals) {
    text += `.${String(remainder).padStart(2, '0')}`;
  }
  const sign = negative ? '−' : options.showSign && paise > 0 ? '+' : '';
  return `${sign}₹${text}`;
}

/** Plain editable text for an amount field, e.g. 123450 → "1234.5". */
export function paiseToInput(paise: Paise | null | undefined): string {
  if (paise === null || paise === undefined) return '';
  const negative = paise < 0;
  const abs = Math.abs(paise);
  const rupees = Math.trunc(abs / 100);
  const remainder = abs % 100;
  const fraction = remainder === 0 ? '' : `.${String(remainder).padStart(2, '0').replace(/0$/, '')}`;
  return `${negative ? '-' : ''}${rupees}${fraction}`;
}

export function sumPaise(values: Iterable<Paise | null | undefined>): Paise {
  let total = 0;
  for (const v of values) if (isPaise(v)) total += v;
  return total;
}
