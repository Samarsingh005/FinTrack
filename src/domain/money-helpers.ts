import type { Paise } from './money';

/** Whole or fractional rupees → integer paise (for seeds and tests only). */
export const rupees = (n: number): Paise => Math.round(n * 100);
