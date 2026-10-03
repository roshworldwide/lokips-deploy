import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { makeApp, signup, type TestUser } from './helpers.js';
import { getDb } from '../src/db.js';

const BASE = '/api/v1';

type FeedPost = { id: string; userId: string };
type Feed = { posts: FeedPost[]; nextCursor: string | null; servedAt: number };
type NewPosts = { count: number; authors: { id: string; name: string; username: string; avatar: string | null }[] };

const tick = () => new Promise((r) => setTimeout(r, 5));

// The "N new posts" pill (client spec 2026-10-03): GET /feed/new counts the
// unseen posts that went live after the feed was served; a refresh with the
// same `since` puts them first.
describe('new posts pill', () => {
  let app: FastifyInstance;
  beforeAll(async () => {
    app = await makeApp();
  });
  afterAll(async () => {
    await app.close();
  });

  const post = async (who: TestUser, content: string, extra: Record<string, unknown> = {}) =>
    (await app.inject({ method: 'POST', url: `${BASE}/posts`, headers: who.auth, payload: { content, ...extra } })).json()
      .post as FeedPost;
  const feed = async (who: TestUser | null, qs = '') =>
    (await app.inject({ method: 'GET', url: `${BASE}/feed${qs}`, ...(who ? { headers: who.auth } : {}) })).json() as Feed;
  const fresh = async (who: TestUser | null, since: number, qs = '') => {
    const res = await app.inject({ method: 'GET', url: `${BASE}/feed/new?since=${since}${qs}`, ...(who ? { headers: who.auth } : {}) });
    expect(res.statusCode).toBe(200);
    return res.json() as NewPosts;
  };
  const seen = (who: TestUser, id: string) =>
    getDb().prepare('INSERT INTO post_impressions (post_id, user_id, ts) VALUES (?, ?, ?)').run(id, who.user.id, Date.now());

  it('counts unseen posts that went live after the feed was served, not your own', async () => {
    const [viewer, friend, stranger] = [await signup(app), await signup(app), await signup(app)];
    await app.inject({ method: 'POST', url: `${BASE}/follows/${friend.user.id}`, headers: viewer.auth });
    await post(stranger, 'before the feed was served');
    const first = await feed(viewer);
    expect(typeof first.servedAt).toBe('number');
    expect((await fresh(viewer, first.servedAt)).count).toBe(0);

    await tick();
    const a = await post(friend, 'friend one');
    const b = await post(stranger, 'stranger one');
    await post(viewer, 'my own post');
    await tick();
    const c = await post(friend, 'friend two');

    const now = await fresh(viewer, first.servedAt);
    expect(now.count).toBe(3);
    // Newest author first, each once.
    expect(now.authors.map((u) => u.id)).toEqual([friend.user.id, stranger.user.id]);
    expect(now.authors[0]).toMatchObject({ name: friend.user.name, username: friend.user.username });

    // Seen posts stop counting; so do a muted account's (the feed's own filter).
    await seen(viewer, b.id);
    expect((await fresh(viewer, first.servedAt)).count).toBe(2);
    await seen(viewer, a.id);
    expect((await fresh(viewer, first.servedAt)).count).toBe(1);
    await getDb()
      .prepare('INSERT INTO user_mutes (muter_id, muted_id, created_at) VALUES (?, ?, ?)')
      .run(viewer.user.id, friend.user.id, Date.now());
    expect((await fresh(viewer, first.servedAt)).count).toBe(0);
    expect(c.id).toBeTruthy();
  });

  it('a refresh with the same since puts those posts first, newest first, still ≤20', async () => {
    const [viewer, other] = [await signup(app), await signup(app)];
    for (let i = 0; i < 25; i++) await post(other, `older post ${i}`);
    const first = await feed(viewer);
    await tick();
    const n1 = await post(other, 'new one');
    await tick();
    const n2 = await post(other, 'new two');

    const pill = await fresh(viewer, first.servedAt);
    expect(pill.count).toBe(2);
    const refreshed = await feed(viewer, `?since=${first.servedAt}`);
    expect(refreshed.posts.slice(0, 2).map((p) => p.id)).toEqual([n2.id, n1.id]);
    expect(refreshed.posts.length).toBeLessThanOrEqual(20);
    expect(new Set(refreshed.posts.map((p) => p.id)).size).toBe(refreshed.posts.length);
  });

  it('logged out it counts every new post; contentType=social leaves videos out', async () => {
    const author = await signup(app);
    const first = await feed(null);
    await tick();
    await post(author, 'a text post');
    await post(author, 'a clip', { media: ['https://cdn.example.com/c.mp4'], mediaType: 'video' });
    expect((await fresh(null, first.servedAt)).count).toBe(2);
    expect((await fresh(null, first.servedAt, '&contentType=social')).count).toBe(1);
  });
});
