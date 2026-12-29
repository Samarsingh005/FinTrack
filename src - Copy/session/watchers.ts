import { isEditableTarget, TapSequence, type TapOptions } from './tapDetector';

/**
 * Five quick taps anywhere switch to Dummy mode. Only a deliberate tap counts: the finger must
 * barely move (a scroll or drag is not a tap), and taps on form fields are ignored.
 */
export function attachFiveTap(target: Window, onTrigger: () => void, options: Partial<TapOptions> = {}): () => void {
  const sequence = new TapSequence(options);
  const down = new Map<number, { x: number; y: number }>();

  const onDown = (e: PointerEvent) => down.set(e.pointerId, { x: e.clientX, y: e.clientY });
  const onUp = (e: PointerEvent) => {
    const start = down.get(e.pointerId);
    down.delete(e.pointerId);
    if (!start || Math.hypot(e.clientX - start.x, e.clientY - start.y) > 12) return;
    if (isEditableTarget(e.target instanceof Element ? e.target : null)) {
      sequence.reset();
      return;
    }
    if (sequence.register({ at: performance.now(), x: e.clientX, y: e.clientY })) onTrigger();
  };
  const onCancel = (e: PointerEvent) => down.delete(e.pointerId);

  target.addEventListener('pointerdown', onDown, { passive: true });
  target.addEventListener('pointerup', onUp, { passive: true });
  target.addEventListener('pointercancel', onCancel, { passive: true });
  return () => {
    target.removeEventListener('pointerdown', onDown);
    target.removeEventListener('pointerup', onUp);
    target.removeEventListener('pointercancel', onCancel);
  };
}

export interface WatchTarget {
  addEventListener(type: string, listener: () => void): void;
  removeEventListener(type: string, listener: () => void): void;
}

export interface ExpiryWatchOptions {
  check: () => void;
  /** Where to listen for "the app is active again" events. Defaults to document and window. */
  targets?: { target: WatchTarget; events: string[] }[];
  intervalMs?: number;
}

/**
 * Re-checks the session whenever the app could have been asleep or hidden: opening, returning to
 * the tab, waking the device, coming back online, plus a steady heartbeat while it is in use.
 * A device that slept through midnight is caught on the first heartbeat or event after waking.
 */
export function attachExpiryWatch({ check, targets, intervalMs = 5000 }: ExpiryWatchOptions): () => void {
  const defaults =
    typeof document !== 'undefined' && typeof window !== 'undefined'
      ? [
          { target: document as WatchTarget, events: ['visibilitychange', 'resume'] },
          { target: window as WatchTarget, events: ['focus', 'pageshow', 'online'] },
        ]
      : [];
  const list = targets ?? defaults;
  const handler = () => check();
  for (const { target, events } of list) for (const e of events) target.addEventListener(e, handler);
  const timer = setInterval(check, intervalMs);
  check();
  return () => {
    clearInterval(timer);
    for (const { target, events } of list) for (const e of events) target.removeEventListener(e, handler);
  };
}

/** Keeps Real mode in step with the cloud: on coming online, on returning to the app, and every half minute. */
export function attachSyncTriggers(sync: () => void, intervalMs = 30_000): () => void {
  const onVisible = () => {
    if (document.visibilityState === 'visible') sync();
  };
  window.addEventListener('online', sync);
  document.addEventListener('visibilitychange', onVisible);
  const timer = setInterval(sync, intervalMs);
  return () => {
    window.removeEventListener('online', sync);
    document.removeEventListener('visibilitychange', onVisible);
    clearInterval(timer);
  };
}
