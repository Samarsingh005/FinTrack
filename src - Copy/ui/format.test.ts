import { describe, expect, it } from 'vitest';
import { compactINR } from './format';

describe('compact rupees', () => {
  it('shortens to k, L and Cr in the Indian way', () => {
    expect(compactINR(95000)).toBe('₹950');
    expect(compactINR(120000)).toBe('₹1.2k');
    expect(compactINR(1_250_000)).toBe('₹13k');
    expect(compactINR(12_000_000)).toBe('₹1.2L');
    expect(compactINR(340_000_000)).toBe('₹34L');
    expect(compactINR(3_400_000_000)).toBe('₹3.4Cr');
    expect(compactINR(-120000)).toBe('−₹1.2k');
    expect(compactINR(0)).toBe('₹0');
  });
});
