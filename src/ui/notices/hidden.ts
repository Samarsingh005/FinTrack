import type { NoticeState } from '../../domain/types';

/** Notice keys that should stay out of sight right now: dismissed ones, and snoozed ones until they wake. */
export function hiddenNoticeKeys(states: NoticeState[], now: number): Set<string> {
  const hidden = new Set<string>();
  for (const s of states) {
    if (s.deletedAt) continue;
    if (s.state === 'dismissed' || (s.state === 'snoozed' && (s.until ?? 0) > now)) hidden.add(s.key);
  }
  return hidden;
}
