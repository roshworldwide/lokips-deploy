import { describe, it, expect } from 'vitest';
import { adaptApiReply } from '@/contexts/ReplyContext';
import type { ApiReply } from '@/lib/api/replies';

const BASE: ApiReply = {
  id: 'r1', postId: 'p1', parentReplyId: null, userId: 'bot1', authorName: 'Newsbot',
  authorHandle: 'newsbot', authorAvatar: null, content: 'hi', mentionedUsers: [], isHidden: false,
  hiddenBy: null, timestamp: '2026-09-25T00:00:00Z', createdAt: 0, likes: 0, reposts: 0,
  repliesCount: 0, isLiked: false, isReposted: false,
};

describe('adaptApiReply bot badge fields', () => {
  it('carries authorIsBot / authorBotLabel when present', () => {
    const r = adaptApiReply({ ...BASE, authorIsBot: true, authorBotLabel: 'Bot' });
    expect(r.authorIsBot).toBe(true);
    expect(r.authorBotLabel).toBe('Bot');
  });

  it('leaves them undefined when omitted', () => {
    const r = adaptApiReply(BASE);
    expect(r.authorIsBot).toBeUndefined();
    expect(r.authorBotLabel).toBeUndefined();
  });
});
