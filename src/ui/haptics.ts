/** A tiny tap of vibration on phones that support it. Never throws; does nothing elsewhere. */
export function buzz(ms = 12): void {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') navigator.vibrate(ms);
  } catch {
    /* vibration is a nicety, never a requirement */
  }
}
