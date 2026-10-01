import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { makeApp, signup, type TestUser } from './helpers.js';
import { getDb } from '../src/db.js';
import { resetTrendingTopicsMemo } from '../src/lib/trendingTopics.js';

const BASE = '/api/v1';

type Topic = { tag: string; count: number };
type NewsPost = { id: string; content: string };

const post = async (app: FastifyInstance, who: TestUser, payload: Record<string, unknown>) =>
  (await app.inject({ method: 'POST', url: `${BASE}/posts`, headers: who.auth, payload })).json().post as NewsPost;

const backdate = async (postId: string, createdAt: number) => {
  await getDb().prepare('UPDATE posts SET created_at = ? WHERE id = ?').run(createdAt, postId);
};

describe('trending topics + news posts', () => {
  let app: FastifyInstance;
  beforeAll(async () => {
    app = await makeApp();
  });
  afterAll(async () => {
    await app.close();
  });

  it('ranks hashtags by distinct recent posts and applies the 7-day fallback window', async () => {
    const a = await signup(app);
    const b = await signup(app);

    await post(app, a, { content: 'shipping #ai things' });
    await post(app, b, { content: 'more #ai and some #ml' });
    // #ai twice in ONE post still counts once per post (distinct posts).
    await post(app, a, { content: '#AI #ai again' });

    // 4 days old: outside 72h, inside the 7-day fallback (which applies here
    // because far fewer than 20 tags exist in the 72h window).
    const midweek = await post(app, a, { content: 'older #midweek take' });
    await backdate(midweek.id, Date.now() - 4 * 24 * 60 * 60 * 1000);

    // 10 days old: outside both windows.
    const stale = await post(app, a, { content: 'ancient #stalehistory' });
    await backdate(stale.id, Date.now() - 10 * 24 * 60 * 60 * 1000);

    // Scheduled in the future: not live yet, must not trend.
    await post(app, a, { content: 'embargoed #future', scheduledAt: Date.now() + 60 * 60 * 1000 });

    const res = await app.inject({ method: 'GET', url: `${BASE}/trending/topics` });
    expect(res.statusCode).toBe(200);
    const topics = res.json().topics as Topic[];

    expect(topics[0]).toEqual({ tag: 'ai', count: 3 });
    expect(topics.find((t) => t.tag === 'ml')?.count).toBe(1);
    expect(topics.find((t) => t.tag === 'midweek')?.count).toBe(1); // fallback window
    expect(topics.find((t) => t.tag === 'stalehistory')).toBeUndefined();
    expect(topics.find((t) => t.tag === 'future')).toBeUndefined();
  });

  it('computes the ranking at most once a minute, the same for every viewer', async () => {
    const a = await signup(app);
    const tags = async (who?: TestUser) =>
      ((await app.inject({ method: 'GET', url: `${BASE}/trending/topics`, ...(who ? { headers: who.auth } : {}) })).json()
        .topics as Topic[]).map((t) => t.tag);
    resetTrendingTopicsMemo();
    const first = await tags();
    await post(app, a, { content: 'just in #memoised' });
    expect(await tags(a)).toEqual(first); // still the ranking from moments ago
    const inAMinute = Date.now() + 61_000;
    const clock = vi.spyOn(Date, 'now').mockReturnValue(inAMinute);
    try {
      expect(await tags()).toContain('memoised');
    } finally {
      clock.mockRestore();
    }
  });

  it('GET /posts/news returns only news-tagged posts, newest first, with keyset pagination', async () => {
    const author = await signup(app);
    const viewer = await signup(app);

    const n1 = await post(app, author, { content: 'first #news item' });
    await post(app, author, { content: 'not news at all #ai' });
    const n2 = await post(app, author, { content: 'big #breakingnews drop' });

    const page1 = (await app.inject({ method: 'GET', url: `${BASE}/posts/news?limit=1`, headers: viewer.auth })).json() as {
      posts: NewsPost[];
      nextCursor: string | null;
    };
    expect(page1.posts.map((p) => p.id)).toEqual([n2.id]);
    expect(page1.nextCursor).toBeTruthy();

    const page2 = (
      await app.inject({
        method: 'GET',
        url: `${BASE}/posts/news?limit=50&cursor=${encodeURIComponent(page1.nextCursor!)}`,
        headers: viewer.auth,
      })
    ).json() as { posts: NewsPost[]; nextCursor: string | null };
    expect(page2.posts.map((p) => p.id)).toEqual([n1.id]);
    expect(page2.nextCursor).toBeNull();
  });

  it('GET /posts/news hides blocked authors and rejects out-of-range limits', async () => {
    const author = await signup(app);
    const viewer = await signup(app);
    const tagged = await post(app, author, { content: 'blocked #headline story' });

    await app.inject({ method: 'POST', url: `${BASE}/blocks/${author.user.id}`, headers: viewer.auth });
    const res = (await app.inject({ method: 'GET', url: `${BASE}/posts/news?limit=50`, headers: viewer.auth })).json() as {
      posts: NewsPost[];
    };
    expect(res.posts.find((p) => p.id === tagged.id)).toBeUndefined();

    expect((await app.inject({ method: 'GET', url: `${BASE}/posts/news?limit=51` })).statusCode).toBe(400);
    expect((await app.inject({ method: 'GET', url: `${BASE}/posts/news?limit=0` })).statusCode).toBe(400);
  });
});
