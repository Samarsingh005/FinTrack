import { describe, expect, it } from 'vitest';
import { hiddenNoticeKeys } from './hidden';
import type { NoticeState } from '../../domain/types';

const n = (key: string, state: NoticeState['state'], until?: number, deletedAt?: number): NoticeState => ({ id: key, key, state, until, deletedAt, createdAt: 1, updatedAt: 1 });

describe('hidden notices', () => {
  it('hides dismissed and still-snoozed keys only', () => {
    const hidden = hiddenNoticeKeys([n('a', 'dismissed'), n('b', 'snoozed', 5000), n('c', 'snoozed', 500), n('d', 'dismissed', undefined, 1)], 1000);
    expect([...hidden].sort()).toEqual(['a', 'b']);
  });
});
