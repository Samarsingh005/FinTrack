export interface TapOptions {
  /** Taps needed. */
  count: number;
  /** All the taps must land inside this window. */
  windowMs: number;
  /** Longest pause allowed between two taps. */
  maxGapMs: number;
  /** Every tap must stay within this distance of the first, so tapping around a form doesn't count. */
  radiusPx: number;
}

export const DEFAULT_TAP_OPTIONS: TapOptions = { count: 5, windowMs: 2000, maxGapMs: 700, radiusPx: 90 };

export interface Tap {
  at: number;
  x: number;
  y: number;
}

/** Recognises "five quick taps in roughly the same place". */
export class TapSequence {
  private taps: Tap[] = [];
  private readonly options: TapOptions;

  constructor(options: Partial<TapOptions> = {}) {
    this.options = { ...DEFAULT_TAP_OPTIONS, ...options };
  }

  /** Returns true on the tap that completes the gesture. */
  register(tap: Tap): boolean {
    const { count, windowMs, maxGapMs, radiusPx } = this.options;
    const last = this.taps[this.taps.length - 1];
    const first = this.taps[0];

    const tooSlow = last && tap.at - last.at > maxGapMs;
    const tooLong = first && tap.at - first.at > windowMs;
    const tooFar = first && Math.hypot(tap.x - first.x, tap.y - first.y) > radiusPx;
    if (tooSlow || tooLong || tooFar) this.taps = [];

    this.taps.push(tap);
    if (this.taps.length >= count) {
      this.taps = [];
      return true;
    }
    return false;
  }

  reset(): void {
    this.taps = [];
  }
}

/** Taps while typing, picking a date or nudging a number field must never count. */
export function isEditableTarget(element: Element | null): boolean {
  if (!element) return false;
  const match = element.closest('input, textarea, select, [contenteditable=""], [contenteditable="true"], [role="spinbutton"], [role="slider"]');
  return match !== null;
}
