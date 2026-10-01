import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { makeApp, signup, uniqueSuffix, type TestUser } from './helpers.js';
import { getDb } from '../src/db.js';
import { makeId } from '../src/lib/paginate.js';

// GET /feed, owner spec 2026-09-30: the three-phase social feed and the
// Videos-tab session. Authors and posts are written straight to the database —
// timestamps, hashtags and media under the test's control, and no bcrypt per
// author — while viewers sign up for real and use the API.

const BASE = '/api/v1';

type FeedPost = { id: string; userId: string; hashtags: string[]; mediaType: string | null };
type Page = { posts: FeedPost[]; nextCursor: string | null };

let tick = 0;
const T0 = Date.now() - 60 * 60 * 1000; // inside the 72h trending window
const nextTs = () => T0 + ++tick * 1000; // strictly increasing: newest = created last

async function author(): Promise<string> {
  const id = makeId('usr');
  const s = uniqueSuffix().replace(/[^a-z0-9]/g, '');
  const now = Date.now();
  await getDb()
    .prepare(
      `INSERT INTO users (id, name, username, email, password_hash, joined_date, created_at, updated_at)
       VALUES (?, ?, ?, ?, 'x', '2026-09-30', ?, ?)`,
    )
    .run(id, `Author ${s}`, `fa${s}`.slice(0, 20), `fa${s}@example.com`, now, now);
  return id;
}

/** `at`: the post's created_at, by default the next tick of the test clock (an hour ago). */
async function addPost(
  userId: string,
  opts: { tags?: string[]; video?: boolean; text?: string; at?: number } = {},
): Promise<string> {
  const id = makeId('pst');
  const tags = opts.tags ?? [];
  const db = getDb();
  await db
    .prepare(
      `INSERT INTO posts (id, user_id, content, media_json, media_type, hashtags_json, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      id,
      userId,
      opts.text ?? `post ${id}${tags.map((t) => ` #${t}`).join('')}`,
      JSON.stringify(opts.video ? ['https://cdn.example.com/clip.mp4'] : []),
      opts.video ? 'video' : null,
      JSON.stringify(tags),
      opts.at ?? nextTs(),
    );
  for (const t of tags) await db.prepare('INSERT INTO post_hashtags (post_id, tag) VALUES (?, ?)').run(id, t);
  return id;
}

const follow = (who: TestUser, userId: string) =>
  getDb()
    .prepare('INSERT INTO follows (follower_id, followed_id, created_at) VALUES (?, ?, ?)')
    .run(who.user.id, userId, Date.now());

/** Mark posts as shown to `who` at `ts`, without going through the API. */
async function seen(who: TestUser, ids: string[], ts = Date.now()) {
  for (const id of ids) {
    await getDb().prepare('INSERT INTO post_impressions (post_id, user_id, ts) VALUES (?, ?, ?)').run(id, who.user.id, ts);
  }
}

/**
 * The Videos tab's author rule, literally: the same account twice in a row
 * only when no other account's video was left anywhere in the pass
 * (`seq[0..passEnd)` is one whole pass).
 */
function expectAuthorsApart(seq: FeedPost[], passEnd: number) {
  for (let i = 0; i + 1 < passEnd; i++) {
    if (seq[i].userId !== seq[i + 1].userId) continue;
    for (const p of seq.slice(i + 1, passEnd)) expect(p.userId).toBe(seq[i].userId);
  }
}

/**
 * Split phase 2 into its topic groups,
 * asserting each post carries exactly one of `topics` and each topic's posts
 * are contiguous.
 */
function topicGroups(posts: FeedPost[], topics: string[]): { tag: string; size: number }[] {
  const groups: { tag: string; size: number }[] = [];
  for (const p of posts) {
    const tags = p.hashtags.filter((t) => topics.includes(t));
    expect(tags).toHaveLength(1);
    const last = groups[groups.length - 1];
    if (last && last.tag === tags[0]) last.size++;
    else groups.push({ tag: tags[0], size: 1 });
  }
  expect(new Set(groups.map((g) => g.tag)).size).toBe(groups.length); // one block per topic
  return groups;
}

describe('social feed — three phases', () => {
  let app: FastifyInstance;
  let viewer: TestUser; // follows F1, F2
  let loner: TestUser; // follows nobody
  let muter: TestUser;
  const followedPosts: string[] = []; // oldest first
  const topicPosts: Record<string, string[]> = {};
  const others: string[] = [];
  let ownPost: string;
  let n1: string;
  let n2: string;
  let allEligible: Set<string>;

  const feed = async (who: TestUser | null, qs = ''): Promise<Page> => {
    const res = await app.inject({ method: 'GET', url: `${BASE}/feed${qs}`, ...(who ? { headers: who.auth } : {}) });
    expect(res.statusCode).toBe(200);
    return res.json() as Page;
  };

  beforeAll(async () => {
    app = await makeApp();
    viewer = await signup(app);
    loner = await signup(app);
    muter = await signup(app);
    const [f1, f2] = [await author(), await author()];
    const ns = [await author(), await author(), await author(), await author()];
    [n1, n2] = ns;
    await follow(viewer, f1);
    await follow(viewer, f2);

    for (let i = 0; i < 7; i++) followedPosts.push(await addPost(i % 2 ? f2 : f1));
    // Top 4 topics by post count: alpha (5 + the viewer's own), bravo, charlie,
    // delta (5 each). echo (2) ranks fifth and never takes part.
    let k = 0;
    for (const tag of ['alpha', 'bravo', 'charlie', 'delta', 'echo']) {
      topicPosts[tag] = [];
      for (let i = 0; i < (tag === 'echo' ? 2 : 5); i++) topicPosts[tag].push(await addPost(ns[k++ % 4], { tags: [tag] }));
    }
    for (let i = 0; i < 15; i++) others.push(await addPost(ns[i % 4]));
    ownPost = await addPost(viewer.user.id, { tags: ['alpha'] });
    allEligible = new Set([...followedPosts, ...Object.values(topicPosts).flat(), ...others]);
  });
  afterAll(async () => {
    await app.close();
  });

  it('serves 5 followed + 10 trending + 5 others, in that order, as one page', async () => {
    const top = (await app.inject({ method: 'GET', url: `${BASE}/trending/topics` })).json().topics as { tag: string }[];
    expect(top.slice(0, 4).map((t) => t.tag)).toEqual(['alpha', 'bravo', 'charlie', 'delta']);

    const { posts, nextCursor } = await feed(viewer, '?limit=20');
    expect(nextCursor).toBeNull();
    expect(posts).toHaveLength(20);
    expect(new Set(posts.map((p) => p.id)).size).toBe(20);

    // Phase 1: the 5 newest followed posts, newest first.
    expect(posts.slice(0, 5).map((p) => p.id)).toEqual(followedPosts.slice(-5).reverse());

    // Phase 2: the top 4 topics, grouped, two topics × 3 and two × 2.
    const groups = topicGroups(posts.slice(5, 15), ['alpha', 'bravo', 'charlie', 'delta']);
    expect(groups.map((g) => g.tag).sort()).toEqual(['alpha', 'bravo', 'charlie', 'delta']);
    expect(groups.map((g) => g.size).sort()).toEqual([2, 2, 3, 3]);

    // Phase 3: accounts the viewer doesn't follow.
    const followedSet = new Set(followedPosts);
    for (const p of posts.slice(15)) expect(followedSet.has(p.id)).toBe(false);
    expect(posts.map((p) => p.id)).not.toContain(ownPost);
  });

  it('draws different topic splits and orders across refreshes (random, not fixed)', async () => {
    const shapes = new Set<string>();
    for (let i = 0; i < 8; i++) {
      const { posts } = await feed(viewer);
      shapes.add(topicGroups(posts.slice(5, 15), ['alpha', 'bravo', 'charlie', 'delta']).map((g) => `${g.tag}${g.size}`).join());
    }
    expect(shapes.size).toBeGreaterThan(1);
  });

  it('a viewer who follows nobody gets 0 + 10 + 10', async () => {
    const { posts } = await feed(loner);
    expect(posts).toHaveLength(20);
    const groups = topicGroups(posts.slice(0, 10), ['alpha', 'bravo', 'charlie', 'delta']);
    expect(groups.map((g) => g.size).sort()).toEqual([2, 2, 3, 3]);
  });

  it('a short topic hands its slots to the others (max 3 each); what is left over goes to phase 3', async () => {
    // loner has now seen 4 of delta's 5 posts: delta 1, the others 3 each.
    await seen(loner, topicPosts.delta.slice(0, 4));
    let { posts } = await feed(loner);
    expect(posts).toHaveLength(20);
    let groups = topicGroups(posts.slice(0, 10), ['alpha', 'bravo', 'charlie', 'delta']);
    expect(Object.fromEntries(groups.map((g) => [g.tag, g.size]))).toEqual({ alpha: 3, bravo: 3, charlie: 3, delta: 1 });

    // One unseen post per topic: phase 2 is 4 posts and phase 3 fills to 20.
    for (const tag of ['alpha', 'bravo', 'charlie']) await seen(loner, topicPosts[tag].slice(0, 4));
    await seen(loner, [ownPost]); // the viewer's #alpha post is just another post to loner
    ({ posts } = await feed(loner));
    expect(posts).toHaveLength(20);
    groups = topicGroups(posts.slice(0, 4), ['alpha', 'bravo', 'charlie', 'delta']);
    expect(groups.map((g) => g.size)).toEqual([1, 1, 1, 1]);
    for (const p of posts.slice(4)) expect(p.hashtags.some((t) => ['alpha', 'bravo', 'charlie', 'delta'].includes(t))).toBe(false);
  });

  it('never gives a topic more than 3, even when only two topics have posts left', async () => {
    const picky = await signup(app);
    await seen(picky, [...topicPosts.charlie, ...topicPosts.delta]);
    const { posts } = await feed(picky);
    expect(posts).toHaveLength(20);
    const groups = topicGroups(posts.slice(0, 6), ['alpha', 'bravo', 'charlie', 'delta']);
    expect(groups.map((g) => g.tag).sort()).toEqual(['alpha', 'bravo']);
    expect(groups.map((g) => g.size)).toEqual([3, 3]);
    // The 4 slots no topic could take went to phase 3.
    for (const p of posts.slice(6)) expect(p.hashtags.some((t) => ['charlie', 'delta'].includes(t))).toBe(false);
  });

  it('never shows a post again once it was on screen (POST /posts/:id/impression); fewer than 3 followed are shown as they are', async () => {
    const first = (await feed(viewer)).posts.map((p) => p.id);
    for (const id of first) {
      const r = await app.inject({ method: 'POST', url: `${BASE}/posts/${id}/impression`, headers: viewer.auth });
      expect(r.statusCode).toBe(200);
    }
    const { posts } = await feed(viewer);
    const ids = posts.map((p) => p.id);
    for (const id of first) expect(ids).not.toContain(id);
    // Only 2 unseen followed posts are left — shown as-is, not padded.
    expect(ids.slice(0, 2)).toEqual(followedPosts.slice(0, 2).reverse());
    expect(posts).toHaveLength(20);
  });

  it('serves only unseen posts until none are left, then falls back to seen ones, least recently seen first', async () => {
    // The first feed's views (previous case) become the oldest ones.
    await getDb().prepare('UPDATE post_impressions SET ts = ts - 3600000 WHERE user_id = ?').run(viewer.user.id);
    const shown = new Set<string>();
    let fellBack: FeedPost[] | null = null;
    for (let round = 0; round < 10 && !fellBack; round++) {
      const { posts, nextCursor } = await feed(viewer);
      expect(nextCursor).toBeNull();
      expect(posts.length).toBeGreaterThan(0);
      expect(posts.map((p) => p.id)).not.toContain(ownPost);
      const repeats = posts.filter((p) => shown.has(p.id));
      const dbSeen = new Set(
        ((await getDb().prepare('SELECT post_id FROM post_impressions WHERE user_id = ?').all(viewer.user.id)) as { post_id: string }[]).map(
          (r) => r.post_id,
        ),
      );
      const alreadySeen = posts.filter((p) => dbSeen.has(p.id));
      if (alreadySeen.length > 0) {
        // The fallback comes only once EVERY eligible post has been seen, and
        // then serves nothing but seen posts.
        for (const id of allEligible) expect(dbSeen.has(id)).toBe(true);
        expect(alreadySeen).toHaveLength(posts.length);
        fellBack = posts;
        break;
      }
      expect(repeats).toHaveLength(0);
      for (const p of posts) shown.add(p.id);
      // Stagger the view times so "least recently seen" is unambiguous.
      await seen(viewer, posts.map((p) => p.id), Date.now() - (10 - round) * 60_000);
    }
    expect(fellBack).not.toBeNull();
    expect(fellBack!.length).toBeGreaterThan(0);
    expect(fellBack!.length).toBeLessThanOrEqual(20);
    // Phase 1 of the fallback: the 5 least recently seen followed posts (the
    // first feed's), still newest first.
    expect(fellBack!.slice(0, 5).map((p) => p.id)).toEqual(followedPosts.slice(-5).reverse());
  });

  it('honours mutes and blocks, and still fills the page', async () => {
    await app.inject({ method: 'POST', url: `${BASE}/mutes/${n1}`, headers: muter.auth });
    await app.inject({ method: 'POST', url: `${BASE}/blocks/${n2}`, headers: muter.auth });
    for (let i = 0; i < 3; i++) {
      const { posts } = await feed(muter);
      expect(posts).toHaveLength(20);
      for (const p of posts) expect([n1, n2]).not.toContain(p.userId);
    }
  });

  it('answers a cursor (load-more from older apps) with an empty page, and caps at 20 whatever the limit', async () => {
    const { posts, nextCursor } = await feed(muter, '?limit=50');
    expect(posts).toHaveLength(20);
    expect(nextCursor).toBeNull();
    const more = await feed(muter, `?cursor=${encodeURIComponent('anything-at-all')}`);
    expect(more).toEqual({ posts: [], nextCursor: null });
  });

  it('logged out: phases 2 and 3 only, max 20, no cursor', async () => {
    for (let i = 0; i < 3; i++) {
      const { posts, nextCursor } = await feed(null, '?limit=50');
      expect(nextCursor).toBeNull();
      expect(posts).toHaveLength(20);
      const groups = topicGroups(posts.slice(0, 10), ['alpha', 'bravo', 'charlie', 'delta']);
      expect(groups.map((g) => g.size).sort()).toEqual([2, 2, 3, 3]);
    }
  });
});

describe('social feed — the 40% video rule applies to phase 3 only', () => {
  let app: FastifyInstance;
  let viewer: TestUser;
  let loner: TestUser;
  const textPosts: string[] = [];

  const feed = async (who: TestUser): Promise<FeedPost[]> =>
    ((await app.inject({ method: 'GET', url: `${BASE}/feed`, headers: who.auth })).json() as Page).posts;

  beforeAll(async () => {
    app = await makeApp();
    viewer = await signup(app);
    loner = await signup(app);
    const fv = await author();
    const ns = [await author(), await author(), await author(), await author()];
    await follow(viewer, fv);
    let k = 0;
    for (const tag of ['golf', 'hotel', 'india', 'juliet']) for (let i = 0; i < 3; i++) await addPost(ns[k++ % 4], { tags: [tag], video: true });
    for (let i = 0; i < 20; i++) await addPost(ns[i % 4], { video: true });
    for (let i = 0; i < 3; i++) textPosts.push(await addPost(ns[i]));
    for (let i = 0; i < 5; i++) await addPost(fv, { video: true }); // newest: phase 1
  });
  afterAll(async () => {
    await app.close();
  });

  it('phases 1 and 2 may be all video; phase 3 keeps videos to at most 40%', async () => {
    for (let i = 0; i < 5; i++) {
      const posts = await feed(viewer);
      expect(posts).toHaveLength(20);
      expect(posts.slice(0, 15).every((p) => p.mediaType === 'video')).toBe(true);
      const phase3 = posts.slice(15);
      expect(phase3).toHaveLength(5);
      const videos = phase3.filter((p) => p.mediaType === 'video').length;
      expect(videos * 5).toBeLessThanOrEqual(phase3.length * 2); // ≤ 40%
      expect(phase3.filter((p) => p.mediaType !== 'video').map((p) => p.id).sort()).toEqual([...textPosts].sort());
    }
  });

  it('short of non-video posts, phase 3 is simply shorter rather than over the share', async () => {
    // 0 + 10 trending videos; phase 3 wants 10 but has only 3 text posts,
    // which allow 2 videos (2 of 5 = 40%).
    const posts = await feed(loner);
    expect(posts).toHaveLength(15);
    const phase3 = posts.slice(10);
    expect(phase3.filter((p) => p.mediaType === 'video')).toHaveLength(2);
    expect(phase3.filter((p) => p.mediaType !== 'video')).toHaveLength(3);
  });
});

describe('Videos tab — continuous session', () => {
  let app: FastifyInstance;
  let viewer: TestUser;
  const byAuthor = new Map<string, string>(); // video id → author id
  const unviewed: string[] = [];
  const viewed: string[] = []; // least recently seen first

  const page = async (who: TestUser | null, qs: string): Promise<Page> => {
    const res = await app.inject({
      method: 'GET',
      url: `${BASE}/feed?contentType=video&${qs}`,
      ...(who ? { headers: who.auth } : {}),
    });
    expect(res.statusCode).toBe(200);
    return res.json() as Page;
  };

  /**
   * Walk the session `limit` at a time until `count` videos are served. With
   * `report`, each page is marked as shown before the next one is fetched,
   * as the apps do; without it the viewer never reports a view.
   */
  const walk = async (who: TestUser | null, limit: number, count: number, report = false): Promise<FeedPost[]> => {
    const out: FeedPost[] = [];
    let cursor: string | null = null;
    for (let i = 0; i < 40 && out.length < count; i++) {
      const res: Page = await page(who, `limit=${limit}${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`);
      out.push(...res.posts);
      expect(res.nextCursor).not.toBeNull(); // videos exist, so it never dead-ends
      if (report && who) await seen(who, res.posts.map((p) => p.id));
      cursor = res.nextCursor;
    }
    return out.slice(0, count);
  };

  beforeAll(async () => {
    app = await makeApp();
    viewer = await signup(app);
    const counts: [number, boolean][] = [
      [10, false],
      [5, false],
      [5, false],
      [2, false],
      [1, true],
      [1, true],
      [1, true],
    ];
    for (const [n, isViewed] of counts) {
      const a = await author();
      for (let i = 0; i < n; i++) {
        const id = await addPost(a, { video: true });
        byAuthor.set(id, a);
        (isViewed ? viewed : unviewed).push(id);
      }
      await addPost(a); // text posts never reach the Videos tab
    }
    for (const [i, id] of viewed.entries()) await seen(viewer, [id], Date.now() - (10 - i) * 60_000);
  });
  afterAll(async () => {
    await app.close();
  });

  it('serves every unseen video once across pages, authors apart, then the seen ones least recently seen first', async () => {
    const seq = await walk(viewer, 5, unviewed.length + viewed.length, true);
    const ids = seq.map((p) => p.id);
    expect(seq.every((p) => p.mediaType === 'video')).toBe(true);
    expect(new Set(ids.slice(0, unviewed.length))).toEqual(new Set(unviewed));
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.slice(unviewed.length)).toEqual(viewed);
    expectAuthorsApart(seq, unviewed.length);
    // Unreport, so the cases below start from the same state.
    await getDb().prepare('DELETE FROM post_impressions WHERE user_id = ? AND post_id = ANY (?::text[])').run(viewer.user.id, unviewed);
  });

  it('starts every session in a different random order', async () => {
    const orders = new Set<string>();
    for (let i = 0; i < 4; i++) orders.add((await page(viewer, 'limit=10')).posts.map((p) => p.id).join());
    expect(orders.size).toBeGreaterThan(1);
  });

  it('keeps going past the end: seen videos come round again rather than a dead end', async () => {
    const seq = await walk(viewer, 10, 60);
    expect(seq).toHaveLength(60);
    // Once everything has been shown, the next lap repeats — but no page ever
    // holds the same video twice.
    const res = await walk(viewer, 25, 25);
    expect(new Set(res.map((p) => p.id)).size).toBe(25);
  });

  it('logged out: the same session paging, no viewed filter, more than 20 when asked', async () => {
    const all = await page(null, 'limit=50');
    expect(all.posts).toHaveLength(unviewed.length + viewed.length); // no 20 cap
    expect(all.nextCursor).not.toBeNull();
    const seq = await walk(null, 4, unviewed.length + viewed.length);
    expect(new Set(seq.map((p) => p.id)).size).toBe(seq.length);
    expectAuthorsApart(seq, seq.length);
  });

  it('once everything is seen, a new session starts with the least recently seen', async () => {
    const other = await signup(app);
    const everything = [...unviewed, ...viewed];
    for (const [i, id] of everything.entries()) await seen(other, [id], Date.now() - (100 - i) * 60_000);
    const { posts, nextCursor } = await page(other, 'limit=5');
    expect(posts).toHaveLength(5);
    expect(nextCursor).not.toBeNull();
    expect(posts[0].id).toBe(everything[0]);
  });

  it('treats cursors from older apps (and garbage) as a fresh start', async () => {
    const b64 = (s: string) => Buffer.from(s, 'utf8').toString('base64url');
    const stale = [
      b64('v2|{"0":{"createdAt":1,"id":"pst_x"},"s":"abc"}'),
      b64('2|1700000000000_pst_x'),
      b64('1700000000000_pst_x'),
      b64(JSON.stringify({ v: 3, s: 'seed', m: 'x', k: null, d: [], a: [] })),
      b64(JSON.stringify({ v: 3, s: 'seed', m: 'u', k: [1, 2], d: [], a: [] })),
      'not base64 at all!!',
    ];
    for (const c of stale) {
      const res = await page(viewer, `limit=5&cursor=${encodeURIComponent(c)}`);
      expect(res.posts).toHaveLength(5);
      expect(res.nextCursor).not.toBeNull();
    }
  });

  it('honours mutes', async () => {
    const muter = await signup(app);
    const heavy = byAuthor.get(unviewed[0])!; // the 10-video account
    await app.inject({ method: 'POST', url: `${BASE}/mutes/${heavy}`, headers: muter.auth });
    const seq = await walk(muter, 6, 15);
    expect(seq.some((p) => p.userId === heavy)).toBe(false);
  });
});

describe('Videos tab — author spacing', () => {
  let app: FastifyInstance;
  let viewer: TestUser;

  beforeAll(async () => {
    app = await makeApp();
    viewer = await signup(app);
    for (let a = 0; a < 4; a++) {
      const id = await author();
      for (let i = 0; i < 3; i++) await addPost(id, { video: true });
    }
  });
  afterAll(async () => {
    await app.close();
  });

  it('prefers an account not among the last three, across page boundaries', async () => {
    for (let session = 0; session < 3; session++) {
      const seq: FeedPost[] = [];
      let cursor: string | null = null;
      for (let i = 0; i < 4; i++) {
        const url: string = `${BASE}/feed?contentType=video&limit=3${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`;
        const res: Page = (await app.inject({ method: 'GET', url, headers: viewer.auth })).json();
        seq.push(...res.posts);
        cursor = res.nextCursor;
      }
      expect(seq).toHaveLength(12);
      expect(new Set(seq.map((p) => p.id)).size).toBe(12);
      // 4 accounts × 3 videos: every run of 4 consecutive videos is 4 accounts.
      for (let i = 0; i + 4 <= seq.length; i++) expect(new Set(seq.slice(i, i + 4).map((p) => p.userId)).size).toBe(4);
    }
  });
});

/** One Videos-tab page for `who` (null = logged out). */
async function videoPage(app: FastifyInstance, who: TestUser | null, limit: number, cursor: string | null, qs = ''): Promise<Page> {
  const res = await app.inject({
    method: 'GET',
    url: `${BASE}/feed?contentType=video&limit=${limit}${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}${qs}`,
    ...(who ? { headers: who.auth } : {}),
  });
  expect(res.statusCode).toBe(200);
  return res.json() as Page;
}

const allVideoIds = async (): Promise<string[]> =>
  ((await getDb().prepare(`SELECT id FROM posts WHERE media_type = 'video' AND deleted_at IS NULL`).all()) as { id: string }[]).map(
    (r) => r.id,
  );

describe('Videos tab — anything unviewed comes before a rewatch', () => {
  let app: FastifyInstance;
  const authors: string[] = [];

  beforeAll(async () => {
    app = await makeApp();
    // Enough videos that a rewatch page's window never reaches the end of
    // the queue, where a never-seen video used to wait.
    for (let a = 0; a < 3; a++) {
      authors.push(await author());
      for (let i = 0; i < 10; i++) await addPost(authors[a], { video: true });
    }
  });
  afterAll(async () => {
    await app.close();
  });

  it('serves a video uploaded while the session is rewatching on the very next page', async () => {
    const viewer = await signup(app);
    const before = await allVideoIds();
    await seen(viewer, before, Date.now() - 3_600_000);
    let cursor: string | null = null;
    for (let i = 0; i < 3; i++) {
      // Well into the rewatch, views reported as the apps do.
      const res = await videoPage(app, viewer, 4, cursor);
      expect(res.posts).toHaveLength(4);
      for (const p of res.posts) expect(before).toContain(p.id);
      await seen(viewer, res.posts.map((p) => p.id));
      cursor = res.nextCursor;
    }
    // By an account already in the rotation, so keeping authors apart gives
    // it no head start; published now, as an upload is — after the rewatch
    // began, which is what every rewatch page checks for.
    const upload = await addPost(authors[0], { video: true, at: Date.now() });
    const res = await videoPage(app, viewer, 4, cursor);
    expect(res.posts[0].id).toBe(upload);
    expect(res.posts.slice(1).every((p) => before.includes(p.id))).toBe(true); // then the rewatch carries on
    await seen(viewer, res.posts.map((p) => p.id));
    const next = await videoPage(app, viewer, 4, res.nextCursor);
    expect(next.posts).toHaveLength(4);
    expect(next.posts.map((p) => p.id)).not.toContain(upload);
  });

  it('never serves the previous page again while its views are still on the way', async () => {
    const viewer = await signup(app);
    const all = await allVideoIds();
    let cursor: string | null = null;
    let previous: string[] = [];
    const served: string[] = [];
    for (let i = 0; i < 20 && served.length < all.length + 6; i++) {
      const res = await videoPage(app, viewer, 3, cursor);
      expect(res.posts.length).toBeGreaterThan(0);
      for (const p of res.posts) expect(previous).not.toContain(p.id);
      // A prefetching app: the page before this one only reports its views now.
      if (previous.length > 0) await seen(viewer, previous);
      previous = res.posts.map((p) => p.id);
      served.push(...previous);
      cursor = res.nextCursor;
    }
    expect(new Set(served.slice(0, all.length))).toEqual(new Set(all)); // unviewed first, each once
  });

  it('picks up a video uploaded mid-pass before any rewatch, wherever it falls in the order', async () => {
    const viewer = await signup(app);
    for (let session = 0; session < 4; session++) {
      await getDb().prepare('DELETE FROM post_impressions WHERE user_id = ?').run(viewer.user.id);
      const pool = await allVideoIds();
      let res = await videoPage(app, viewer, 3, null);
      const served = res.posts.map((p) => p.id);
      await seen(viewer, served);
      const upload = await addPost(await author(), { video: true });
      for (let i = 0; i < 20 && served.length < pool.length + 1; i++) {
        res = await videoPage(app, viewer, 3, res.nextCursor);
        served.push(...res.posts.map((p) => p.id));
        await seen(viewer, res.posts.map((p) => p.id));
      }
      expect(new Set(served.slice(0, pool.length + 1))).toEqual(new Set([...pool, upload]));
    }
  });

  it('brings back a video served but never reported once per rewatch lap, not on every page', async () => {
    const viewer = await signup(app);
    const all = await allVideoIds();
    const dropped = all[0];
    await seen(viewer, all.filter((id) => id !== dropped), Date.now() - 3_600_000);
    // Page 1: the one unviewed video, then the rewatch begins. The app drops
    // that video (never on screen, so never reported) and reports the rest.
    let res = await videoPage(app, viewer, 4, null);
    expect(res.posts[0].id).toBe(dropped);
    await seen(viewer, res.posts.slice(1).map((p) => p.id));
    const lap = new Set(res.posts.slice(1).map((p) => p.id));
    let back = -1;
    for (let i = 0; i < 30 && back < 0; i++) {
      res = await videoPage(app, viewer, 4, res.nextCursor);
      const ids = res.posts.map((p) => p.id);
      back = ids.indexOf(dropped);
      if (back >= 0) break;
      for (const id of ids) lap.add(id);
      await seen(viewer, ids);
    }
    // Not two pages later, as when every rewatch page looked: only once the
    // lap has been round everything else — bar the few still held back to
    // keep authors apart (at most 2 × limit), which lead the next lap — and
    // then first.
    expect(back).toBe(0);
    expect(all.filter((id) => id !== dropped && !lap.has(id)).length).toBeLessThanOrEqual(8);
    expect(lap.size).toBeGreaterThan(20);
  });
});

describe('Videos tab — one account with most of the videos', () => {
  let app: FastifyInstance;
  let big: string;
  const all: string[] = [];

  /** The whole unviewed pass, `limit` at a time, views reported. */
  const pass = async (who: TestUser | null, limit: number): Promise<FeedPost[]> => {
    const seq: FeedPost[] = [];
    let cursor: string | null = null;
    for (let i = 0; i < 60 && seq.length < all.length; i++) {
      const res = await videoPage(app, who, limit, cursor);
      seq.push(...res.posts);
      if (who) await seen(who, res.posts.map((p) => p.id));
      cursor = res.nextCursor;
    }
    return seq.slice(0, all.length);
  };

  beforeAll(async () => {
    app = await makeApp();
    big = await author();
    for (let i = 0; i < 30; i++) all.push(await addPost(big, { video: true }));
    for (let a = 0; a < 5; a++) {
      const id = await author();
      for (let i = 0; i < 2; i++) all.push(await addPost(id, { video: true }));
    }
  });
  afterAll(async () => {
    await app.close();
  });

  it('spends the other accounts first: the same account back-to-back only once nothing else is left', async () => {
    for (const [who, limit] of [
      [await signup(app), 20],
      [await signup(app), 3],
      [null, 20],
      [null, 3],
    ] as const) {
      const seq = await pass(who, limit);
      expect(new Set(seq.map((p) => p.id))).toEqual(new Set(all));
      expectAuthorsApart(seq, all.length);
      // 10 other videos can separate at most 11 of the 30: the rest run at the end.
      expect(seq.slice(-19).every((p) => p.userId === big)).toBe(true);
    }
  });

  it('keeps every held-back video when the page size shrinks mid-session', async () => {
    // Logged out too: nothing is marked viewed there, so a held-back video
    // dropped from the cursor would only come back on the next lap.
    for (const viewer of [await signup(app), null]) {
      let res = await videoPage(app, viewer, 20, null);
      if (viewer) await seen(viewer, res.posts.map((p) => p.id));
      // More held back than a 1-video page would ever hold on its own.
      const held = JSON.parse(Buffer.from(res.nextCursor!, 'base64url').toString('utf8')).d as string[];
      expect(held.length).toBeGreaterThan(2);
      const served = res.posts.map((p) => p.id);
      for (let i = 0; i < 40 && served.length < all.length; i++) {
        res = await videoPage(app, viewer, 1, res.nextCursor);
        served.push(...res.posts.map((p) => p.id));
        if (viewer) await seen(viewer, res.posts.map((p) => p.id));
      }
      expect(served).toHaveLength(all.length);
      expect(new Set(served)).toEqual(new Set(all)); // all 40 before any repeat
    }
  });
});

/** Back-to-back pairs: consecutive videos by the same account. */
const pairsIn = (seq: FeedPost[]) => seq.filter((p, i) => i > 0 && seq[i - 1].userId === p.userId).length;

/** One whole unviewed pass of `count` videos, `limit` at a time; signed in, each page is reported as shown. */
async function videoPass(app: FastifyInstance, who: TestUser | null, limit: number, count: number): Promise<FeedPost[]> {
  const seq: FeedPost[] = [];
  let cursor: string | null = null;
  for (let i = 0; i < 200 && seq.length < count; i++) {
    const res = await videoPage(app, who, limit, cursor);
    seq.push(...res.posts);
    if (who) await seen(who, res.posts.map((p) => p.id));
    cursor = res.nextCursor;
  }
  return seq.slice(0, count);
}

/** Replace every video with `big` by one account and `others` accounts × `per`. */
async function skewedVideos(big: number, others: number, per: number): Promise<string[]> {
  await getDb().prepare('UPDATE posts SET deleted_at = ? WHERE deleted_at IS NULL').run(Date.now());
  const ids: string[] = [];
  const heavy = await author();
  for (let i = 0; i < big; i++) ids.push(await addPost(heavy, { video: true }));
  for (let a = 0; a < others; a++) {
    const id = await author();
    for (let i = 0; i < per; i++) ids.push(await addPost(id, { video: true }));
  }
  return ids;
}

describe('Videos tab — the account with the most videos left goes first', () => {
  let app: FastifyInstance;

  beforeAll(async () => {
    app = await makeApp();
  });
  afterAll(async () => {
    await app.close();
  });

  it('spreads a big account through the pass instead of piling it up at the end', async () => {
    // Half and a third of the videos: both can be served with no account
    // twice in a row. Preferring whoever was not among the last three left
    // 39 and 13 pairs here, all at the end of the pass.
    for (const [big, others, per] of [
      [60, 30, 2],
      [40, 40, 2],
    ]) {
      const all = await skewedVideos(big, others, per);
      for (const who of [await signup(app), null]) {
        const seq = await videoPass(app, who, 20, all.length);
        expect(new Set(seq.map((p) => p.id))).toEqual(new Set(all));
        expect(pairsIn(seq)).toBeLessThanOrEqual(2);
      }
    }
  });

  it('signed in, keeps authors apart however many videos it has to serve out of order', async () => {
    // 80 other videos to spread through 300: far more served out of order
    // than the cursor's 40-id list holds, unless it drops the ones already
    // reported as shown.
    const all = await skewedVideos(300, 40, 2);
    for (const limit of [20, 3]) {
      const seq = await videoPass(app, await signup(app), limit, all.length);
      expect(new Set(seq.map((p) => p.id))).toEqual(new Set(all));
      expectAuthorsApart(seq, all.length);
    }
  });
});

describe('social feed — the fallback still puts unviewed posts first', () => {
  let app: FastifyInstance;
  let viewer: TestUser;
  const text: string[] = [];
  const videos: string[] = [];

  beforeAll(async () => {
    app = await makeApp();
    viewer = await signup(app);
    const ns = [await author(), await author(), await author(), await author()];
    for (let i = 0; i < 10; i++) text.push(await addPost(ns[i % 4]));
    for (let i = 0; i < 30; i++) videos.push(await addPost(ns[i % 4], { video: true }));
    await seen(viewer, text);
  });
  afterAll(async () => {
    await app.close();
  });

  it("lets unviewed videos take phase 3's 40% share beside rewatched text", async () => {
    // Unviewed, only videos are left — and with no text beside them the 40%
    // rule admits none, so the feed falls back.
    for (let i = 0; i < 3; i++) {
      const res = await app.inject({ method: 'GET', url: `${BASE}/feed`, headers: viewer.auth });
      const posts = (res.json() as Page).posts;
      expect(posts).toHaveLength(16);
      const shown = posts.filter((p) => p.mediaType === 'video');
      expect(shown).toHaveLength(6); // 6 of 16: the most that 10 text posts allow
      for (const p of shown) expect(videos).toContain(p.id);
      expect(posts.filter((p) => p.mediaType !== 'video').map((p) => p.id).sort()).toEqual([...text].sort());
    }
  });
});

describe('GET /feed — muted words', () => {
  let app: FastifyInstance;
  let viewer: TestUser;
  let followed: string;
  const posts: Record<string, string> = {};
  const q = (words: string[]) => `muted=${encodeURIComponent(words.join('\n'))}`;
  const get = async (who: TestUser, url: string) => {
    const res = await app.inject({ method: 'GET', url: `${BASE}${url}`, headers: who.auth });
    expect(res.statusCode).toBe(200);
    return (res.json() as Page).posts.map((p) => p.id);
  };

  beforeAll(async () => {
    app = await makeApp();
    viewer = await signup(app);
    followed = await author();
    const other = await author();
    await follow(viewer, followed);
    posts.cricket = await addPost(followed, { text: 'Big CRICKET match tonight' });
    posts.percent = await addPost(followed, { text: 'I am 100% sure' });
    posts.snake = await addPost(followed, { text: 'rename my_var please' });
    posts.plain = await addPost(followed, { text: 'good morning' });
    posts.cricketVideo = await addPost(other, { text: 'cricket highlights', video: true });
    posts.thousand = await addPost(other, { text: '1000 runs scored' });
    posts.snakeLike = await addPost(other, { text: 'rename myXvar please' });
    posts.plainVideo = await addPost(other, { text: 'sunset', video: true });
  });
  afterAll(async () => {
    await app.close();
  });

  it('leaves out every post containing a muted word — any case, with % and _ taken literally — in every feed', async () => {
    const muted = q(['cricket', '100%', 'my_var']);
    const social = await get(viewer, `/feed?${muted}`);
    for (const id of [posts.cricket, posts.percent, posts.snake, posts.cricketVideo]) expect(social).not.toContain(id);
    for (const id of [posts.plain, posts.thousand, posts.snakeLike, posts.plainVideo]) expect(social).toContain(id);
    expect(await get(viewer, '/feed')).toContain(posts.cricket); // only while muted

    const videos = await get(viewer, `/feed?contentType=video&${q(['CRICKET'])}`);
    expect(videos).toEqual([posts.plainVideo]);
    const following = await get(viewer, `/feed/following?${muted}`);
    expect(following).toEqual([posts.plain]);
  });

  it('does not count muted posts as unviewed: they no longer hold the feed off its fallback', async () => {
    const v = await signup(app);
    const rest = Object.entries(posts)
      .filter(([k]) => !k.startsWith('cricket'))
      .map(([, id]) => id);
    await seen(v, rest);
    // Unmuted, the one unseen text post is the whole feed (its video partner is
    // over the 40% share on its own).
    expect(await get(v, '/feed')).toEqual([posts.cricket]);
    // Muted, nothing unviewed is left: the fallback serves seen posts.
    const fallback = await get(v, `/feed?${q(['Cricket'])}`);
    expect(fallback.length).toBeGreaterThan(0);
    for (const id of fallback) expect(rest).toContain(id);
  });

  it('allows 50 words of up to 60 characters, ignoring blank lines; anything more is a 400', async () => {
    const status = async (raw: string, extra = '') =>
      (await app.inject({ method: 'GET', url: `${BASE}/feed?${extra}muted=${encodeURIComponent(raw)}`, headers: viewer.auth }))
        .statusCode;
    const words = (n: number) => Array.from({ length: n }, (_, i) => `word${i}`).join('\n');
    expect(await status(words(50))).toBe(200);
    expect(await status(words(51))).toBe(400);
    expect(await status(words(51), 'contentType=video&')).toBe(400);
    expect(await status('x'.repeat(60))).toBe(200);
    expect(await status('x'.repeat(61))).toBe(400);
    expect(await status(`  padded  \n\n   \n${'y'.repeat(60)}   `)).toBe(200);
    expect(await status('\n'.repeat(9000))).toBe(400);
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
    const postId = await addPost(await author());
    const address = { 'fly-client-ip': '203.0.113.7' }; // not loopback, so not exempt
    const hit = async (who: TestUser | null) =>
      (
        await app.inject({
          method: 'POST',
          url: `${BASE}/posts/${postId}/impression`,
          headers: { ...address, ...(who ? who.auth : {}) },
        })
      ).statusCode;
    for (let i = 0; i < 300; i++) expect(await hit(a)).toBe(200);
    expect(await hit(a)).toBe(429);
    expect(await hit(b)).toBe(200); // same address (think carrier-grade NAT), own allowance
    expect(await hit(null)).toBe(200);
    const stored = (await getDb()
      .prepare('SELECT COUNT(*)::int AS n FROM post_impressions WHERE user_id = ?')
      .get(a.user.id)) as { n: number };
    expect(stored.n).toBe(300);
  });
});
