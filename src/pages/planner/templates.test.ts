import { describe, expect, it } from 'vitest';
import { anchorDayOf, resumeNextDue } from './templates';

describe('repeating entry helpers', () => {
  it('takes the anchor day from the first due date', () => {
    expect(anchorDayOf('2026-12-31')).toBe(31);
    expect(anchorDayOf('2026-12-05')).toBe(5);
  });
  it('resuming jumps to the first date that is not in the past', () => {
    expect(resumeNextDue({ nextDue: '2026-08-31', frequency: 'monthly', anchorDay: 31 }, '2026-12-03')).toBe('2026-12-31');
    expect(resumeNextDue({ nextDue: '2026-12-10', frequency: 'monthly', anchorDay: 10 }, '2026-12-03')).toBe('2026-12-10');
    expect(resumeNextDue({ nextDue: '2026-11-20', frequency: 'weekly', anchorDay: 20 }, '2026-12-03')).toBe('2026-12-04');
    expect(resumeNextDue({ nextDue: '2026-12-03', frequency: 'monthly', anchorDay: 3 }, '2026-12-03')).toBe('2026-12-03');
  });
});
