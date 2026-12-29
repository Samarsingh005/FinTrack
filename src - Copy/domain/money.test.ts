import { describe, expect, it } from 'vitest';
import { formatINR, paiseToInput, parseRupees, sumPaise } from './money';

describe('parseRupees', () => {
  it('parses plain and formatted amounts into integer paise', () => {
    expect(parseRupees('500')).toBe(50000);
    expect(parseRupees('1,234.50')).toBe(123450);
    expect(parseRupees('₹ 99.5')).toBe(9950);
    expect(parseRupees('.5')).toBe(50);
    expect(parseRupees('5.')).toBe(500);
    expect(parseRupees('0.07')).toBe(7);
  });

  it('never goes through floating point', () => {
    expect(parseRupees('1.15')).toBe(115);
    expect(parseRupees('0.29')).toBe(29);
    expect(parseRupees('19.99')).toBe(1999);
  });

  it('returns null for blank or invalid input', () => {
    expect(parseRupees('')).toBeNull();
    expect(parseRupees('   ')).toBeNull();
    expect(parseRupees('abc')).toBeNull();
    expect(parseRupees('1.234')).toBeNull();
    expect(parseRupees('1.2.3')).toBeNull();
    expect(parseRupees(null)).toBeNull();
    expect(parseRupees(undefined)).toBeNull();
    expect(parseRupees('.')).toBeNull();
  });

  it('keeps a leading minus', () => {
    expect(parseRupees('-12.5')).toBe(-1250);
  });
});

describe('formatINR', () => {
  it('uses Indian digit grouping', () => {
    expect(formatINR(12345600)).toBe('₹1,23,456');
    expect(formatINR(100000)).toBe('₹1,000');
    expect(formatINR(0)).toBe('₹0');
  });

  it('shows decimals only when needed', () => {
    expect(formatINR(123450)).toBe('₹1,234.50');
    expect(formatINR(5)).toBe('₹0.05');
    expect(formatINR(50000, { alwaysDecimals: true })).toBe('₹500.00');
  });

  it('handles sign and missing values', () => {
    expect(formatINR(-250000)).toBe('−₹2,500');
    expect(formatINR(250000, { showSign: true })).toBe('+₹2,500');
    expect(formatINR(null)).toBe('—');
  });
});

describe('helpers', () => {
  it('round-trips amounts for editing', () => {
    expect(paiseToInput(123450)).toBe('1234.5');
    expect(paiseToInput(50000)).toBe('500');
    expect(paiseToInput(7)).toBe('0.07');
    expect(parseRupees(paiseToInput(123457))).toBe(123457);
    expect(paiseToInput(null)).toBe('');
  });

  it('sums while ignoring missing values', () => {
    expect(sumPaise([100, null, 250, undefined])).toBe(350);
  });
});
