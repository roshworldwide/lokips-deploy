import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { makeApp, signup, type TestUser } from './helpers.js';
import { getDb } from '../src/db.js';

const BASE = '/api/v1';

type Video = { id: string; userId: string };
type Page = { posts: Video[]; nextCursor: string | null };

/** The same account back to back, counted over everything served so far. */
const repeats = (served: Video[]) => served.filter((v, i) => i > 0 && served[i - 1].userId === v.userId).length;

// The Videos tab (client spec 2026-09-30): continuous, unwatched first, never
// the same account twice in a row. Every test makes its own videos and reads
// the stream as a viewer who can only see those (it mutes everyone else's).
describe('Videos stream', () => {
  let app: FastifyInstance;
  beforeAll(async () => {
    app = await makeApp();
  });
  afterAll(async () => {
    await app.close();
  });

  const clip = async (who: TestUser) =>
    (
      await app.inject({
        method: 'POST',
        url: `${BASE}/posts`,
        headers: who.auth,
        payload: { content: 'clip', media: ['https://cdn.example.com/v.mp4'], mediaType: 'video' },
      })
    ).json().post as Video;

  /** Accounts with `counts[i]` videos each; returns them and their videos. */
  const accounts = async (counts: number[]) => {
    const users: TestUser[] = [];
    const videos: Video[] = [];
    for (const n of counts) {
      const u = await signup(app);
      users.push(u);
      for (let i = 0; i < n; i++) videos.push(await clip(u));
    }
    return { users, videos };
  };

  /** Hide every other account's videos from `viewer`, so only `users` are in its stream. */
  const onlySee = async (viewer: TestUser, users: TestUser[]) => {
    const keep = [viewer.user.id, ...users.map((u) => u.user.id)];
    await getDb()
      .prepare(
        `INSERT INTO user_mutes (muter_id, muted_id, created_at)
         SELECT ?, u.id, ? FROM users u WHERE NOT (u.id = ANY (?::text[])) ON CONFLICT DO NOTHING`,
      )
      .run(viewer.user.id, Date.now(), keep);
  };

  const page = async (who: TestUser | null, limit: number, cursor?: string | null): Promise<Page> => {
    const res = await app.inject({
      method: 'GET',
      url: `${BASE}/feed?contentType=video&limit=${limit}${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`,
      ...(who ? { headers: who.auth } : {}),
    });
    expect(res.statusCode).toBe(200);
    return res.json() as Page;
  };

  /** Read `pages` pages in a row; `watch` reports each page's videos as seen before the next. */
  const session = async (who: TestUser | null, limit: number, pages: number, watch = false) => {
    const served: Video[] = [];
    const sizes: number[] = [];
    let cursor: string | null = null;
    for (let i = 0; i < pages; i++) {
      const p: Page = await page(who, limit, cursor);
      expect(p.nextCursor).not.toBeNull(); // continuous: never a dead end
      served.push(...p.posts);
      sizes.push(p.posts.length);
      if (watch && who) await markSeen(who, p.posts);
      cursor = p.nextCursor;
    }
    return { served, sizes, cursor };
  };

  const markSeen = async (who: TestUser, videos: Video[]) => {
    for (const v of videos) {
      await getDb().prepare('INSERT INTO post_impressions (post_id, user_id, ts) VALUES (?, ?, ?)').run(v.id, who.user.id, Date.now());
    }
  };

  it('spreads a big account through the stream: never back to back, page after page', async () => {
    // Half of the videos are one account's: only a strict A x A x … works.
    const { users, videos } = await accounts([8, 2, 2, 2, 2]);
    const viewer = await signup(app);
    await onlySee(viewer, users);
    const { served } = await session(viewer, 3, 6);
    expect(served.slice(0, 16).map((v) => v.id).sort()).toEqual(videos.map((v) => v.id).sort());
    expect(repeats(served.slice(0, 16))).toBe(0);
  });

  it('keeps accounts apart with uneven counts, and brings each video back only after the rest', async () => {
    const { users, videos } = await accounts([7, 4, 3, 2, 1, 1]);
    const viewer = await signup(app);
    await onlySee(viewer, users);
    const { served } = await session(viewer, 4, 14, true);
    // All 18 unwatched once, then rewatches (they're all seen by then), round and round…
    expect(new Set(served.slice(0, 18).map((v) => v.id))).toEqual(new Set(videos.map((v) => v.id)));
    expect(served.length).toBe(56);
    // …each coming back only once most of the others have.
    for (let i = 0; i < served.length; i++) {
      const again = served.findIndex((v, j) => j > i && v.id === served[i].id);
      if (again !== -1) expect(again - i).toBeGreaterThanOrEqual(12);
    }
    expect(repeats(served)).toBe(0);
  });

  it('an account with more videos than all the others together plays its extra ones last', async () => {
    const { users } = await accounts([10, 2, 2]);
    const viewer = await signup(app);
    await onlySee(viewer, users);
    const big = users[0].user.id;
    const { served } = await session(viewer, 4, 4);
    const lap = served.slice(0, 14);
    // 10 vs 4: 5 repeats can't be helped — but none before the others run out.
    expect(repeats(lap)).toBe(5);
    const lastOther = lap.reduce((at, v, i) => (v.userId !== big ? i : at), -1);
    const firstRepeat = lap.findIndex((v, i) => i > 0 && lap[i - 1].userId === v.userId);
    expect(firstRepeat).toBeGreaterThan(lastOther);
  });

  it('logged out, it goes round and round too, without the page just shown', async () => {
    const { users } = await accounts([10, 10, 10]);
    // Logged out there are no mutes: work out which of the stream are ours.
    const ours = new Set<string>();
    const mine = (await Promise.all(users.map((u) => getDb().prepare('SELECT id FROM posts WHERE user_id = ?').all(u.user.id)))) as { id: string }[][];
    for (const rows of mine) for (const r of rows) ours.add(r.id);
    const total = ((await getDb().prepare(`SELECT COUNT(*)::int AS n FROM posts WHERE media_type = 'video' AND deleted_at IS NULL`).get()) as { n: number }).n;
    const { served } = await session(null, 10, Math.ceil(total / 10) + 2);
    const lap1 = served.slice(0, total);
    expect(new Set(lap1.map((v) => v.id)).size).toBe(total); // every video once…
    expect([...ours].every((id) => lap1.some((v) => v.id === id))).toBe(true);
    const next = served.slice(total, total + 10);
    expect(next.length).toBeGreaterThan(0); // …then round again,
    const justShown = new Set(lap1.slice(-10).map((v) => v.id));
    expect(next.some((v) => justShown.has(v.id))).toBe(false); // not starting with what was just on screen
    expect(repeats(served)).toBe(0);
  });

  it('a video posted while the viewer rewatches comes next, before any more rewatches', async () => {
    const { users, videos } = await accounts([3, 3]);
    const viewer = await signup(app);
    await onlySee(viewer, users);
    await markSeen(viewer, videos);
    const first = await page(viewer, 2); // everything is seen: rewatches
    expect(first.posts.every((v) => videos.some((x) => x.id === v.id))).toBe(true);
    const fresh = await clip(users[1]);
    const next = await page(viewer, 2, first.nextCursor);
    expect(next.posts[0].id === fresh.id || next.posts[1].id === fresh.id).toBe(true);
    // …once: it isn't brought back again on the page after.
    const after = await page(viewer, 2, next.nextCursor);
    expect(after.posts.some((v) => v.id === fresh.id)).toBe(false);
  });

  it('a tiny pool still never runs dry, and never shows one video twice on a page', async () => {
    const { users } = await accounts([1, 1]);
    const viewer = await signup(app);
    await onlySee(viewer, users);
    const { served, sizes } = await session(viewer, 5, 5);
    expect(sizes.every((n) => n >= 1 && n <= 2)).toBe(true);
    expect(repeats(served)).toBe(0);
  });

  it('takes a cursor from before 2026-10-02 without an error', async () => {
    const { users } = await accounts([2, 2]);
    const viewer = await signup(app);
    await onlySee(viewer, users);
    const legacy = Buffer.from(`vf|${JSON.stringify({ s: 'abc', m: 'u', h: 'f'.repeat(32), id: 'pst_x', a: [users[0].user.id] })}`).toString('base64url');
    const p = await page(viewer, 4, legacy);
    expect(p.posts).toHaveLength(4);
    expect(p.posts[0].userId).not.toBe(users[0].user.id);
    expect((await page(viewer, 4, 'not-a-cursor')).posts).toHaveLength(4);
  });
});

describe('POST /posts/:id/impression — rate limit', () => {
  let app: FastifyInstance;
  beforeAll(async () => {
    app = await makeApp();
  });
  afterAll(async () => {
    await app.close();
  });

  it('allows 300 a minute per account, not per address; logged out it is per address', async () => {
    const [a, b] = [await signup(app), await signup(app)];
    const post = (await app.inject({ method: 'POST', url: `${BASE}/posts`, headers: a.auth, payload: { content: 'seen' } })).json().post;
    const hit = async (who: TestUser | null, remoteAddress = '203.0.113.7') =>
      (
        await app.inject({
          method: 'POST',
          url: `${BASE}/posts/${post.id}/impression`,
          remoteAddress, // not loopback, so not exempt
          ...(who ? { headers: who.auth } : {}),
        })
      ).statusCode;
    for (let i = 0; i < 300; i++) expect(await hit(a)).toBe(200);
    expect(await hit(a)).toBe(429);
    expect(await hit(b)).toBe(200); // the same address (think carrier-grade NAT), its own allowance
    expect(await hit(null)).toBe(200);
    const stored = (await getDb()
      .prepare('SELECT COUNT(*)::int AS n FROM post_impressions WHERE user_id = ?')
      .get(a.user.id)) as { n: number };
    expect(stored.n).toBe(300);
    // Logged out shares one allowance per address.
    for (let i = 0; i < 299; i++) expect(await hit(null, '203.0.113.8')).toBe(200);
    expect(await hit(null, '203.0.113.8')).toBe(200);
    expect(await hit(null, '203.0.113.8')).toBe(429);
  });
});
