import { describe, it, expect } from 'vitest';
import { adaptApiPost, type ApiPost } from '@/lib/api/posts';

const BASE: ApiPost = {
  id: 'p1', userId: 'u1', authorName: 'Ada', authorHandle: 'ada', authorAvatar: null,
  content: 'hello', media: [], mediaType: null, hashtags: [], clubId: null, threadId: null,
  parentId: null, isThreadHead: true, replySettings: { permission: 'everyone', canChange: true },
  timestamp: '2026-09-25T00:00:00Z', createdAt: 0, likes: 3, reposts: 1, comments: 2, shares: 0,
  impressions: 10, isLiked: false, isReposted: false, isSaved: false,
};

describe('adaptApiPost bot badge fields', () => {
  it('carries authorIsBot / authorBotLabel when the server sends them', () => {
    const post = adaptApiPost({ ...BASE, authorIsBot: true, authorBotLabel: 'Automated' });
    expect(post.authorIsBot).toBe(true);
    expect(post.authorBotLabel).toBe('Automated');
  });

  it('leaves them undefined when omitted (human author, or badge switched off)', () => {
    const post = adaptApiPost(BASE);
    expect(post.authorIsBot).toBeUndefined();
    expect(post.authorBotLabel).toBeUndefined();
  });

  it('keeps the visible counters untouched', () => {
    const post = adaptApiPost({ ...BASE, authorIsBot: true, authorBotLabel: 'Automated' });
    expect(post).toMatchObject({ likes: 3, comments: 2, reposts: 1, impressions: 10 });
  });
});
