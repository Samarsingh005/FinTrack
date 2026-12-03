import { beforeEach, describe, expect, it } from 'vitest';
import { clearErrors, diagnosticsText, logError, readErrors } from './diagnostics';

describe('diagnostics log', () => {
  beforeEach(clearErrors);
  it('keeps the latest 20, newest first', () => {
    for (let i = 0; i < 25; i += 1) logError(new Error(`boom ${i}`), i);
    const errors = readErrors();
    expect(errors).toHaveLength(20);
    expect(errors[0].message).toContain('boom 24');
    expect(errors[19].message).toContain('boom 5');
  });
  it('accepts strings and unknown values, and trims long messages', () => {
    logError('plain text');
    logError({ weird: true });
    logError('x'.repeat(1000));
    const [long, unknown, text] = readErrors();
    expect(long.message).toHaveLength(300);
    expect(unknown.message).toBe('Unknown error');
    expect(text.message).toBe('plain text');
  });
  it('writes a short report to copy', () => {
    expect(diagnosticsText('1.0.0', 'dummy', 0)).toContain('No errors recorded.');
    logError(new Error('bad'), 0);
    expect(diagnosticsText('1.0.0', 'real', 0)).toMatch(/Money 1\.0\.0 \(real mode\)[\s\S]*Error: bad/);
  });
});
