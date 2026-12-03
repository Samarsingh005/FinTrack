import { useEffect } from 'react';
import { generateRecurring } from '../data/actions';
import { useToday } from '../hooks/useBooks';
import { useApp } from '../state';

/**
 * Quiet background upkeep for whichever mode is open: repeating entries that have come due become
 * pending items, and records deleted more than 30 days ago are removed for good.
 */
export function Housekeeping() {
  const repo = useApp((s) => s.repo);
  const today = useToday();

  useEffect(() => {
    if (!repo) return;
    void generateRecurring(repo, today).catch(() => undefined);
  }, [repo, today]);

  useEffect(() => {
    if (!repo) return;
    void repo.purgeExpired().catch(() => undefined);
  }, [repo]);

  return null;
}
