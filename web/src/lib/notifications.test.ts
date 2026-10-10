import { describe, it, expect } from 'vitest';
import { groupNotifications } from './notifications';
import type { ApiNotification } from '@/lib/api/notifications';

const HOUR = 60 * 60 * 1000;
const n = (id: string, type: string, at: number, over: Partial<ApiNotification> = {}): ApiNotification => ({
  id, type, actorId: `a-${id}`, postId: null, toolId: null, clubId: null, conversationId: null,
  payload: {}, isRead: false, createdAt: at, ...over,
});

describe('groupNotifications', () => {
  it('folds likes on one post and one chat into a row each, within a day, newest first', () => {
    const t = 100 * HOUR;
    const groups = groupNotifications([
      n('1', 'like', t, { postId: 'p' }),
      n('2', 'message', t - HOUR, { conversationId: 'c' }),
      n('3', 'like', t - 2 * HOUR, { postId: 'p' }),
      n('4', 'reply', t - 3 * HOUR, { postId: 'p' }), // replies never group
      n('5', 'message', t - 4 * HOUR, { conversationId: 'c' }),
      n('6', 'like', t - 30 * HOUR, { postId: 'p' }), // a day older than the group's newest
    ]);
    expect(groups.map((g) => g.map((x) => x.id))).toEqual([['1', '3'], ['2', '5'], ['4'], ['6']]);
  });
});
