import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { makeApp, signup, type TestUser } from './helpers.js';
import { getDb } from '../src/db.js';

const BASE = '/api/v1';

type FeedPost = { id: string; comments: number; scheduledAt: number | null; isScheduled: boolean; mediaType: string | null };

const post = async (app: FastifyInstance, who: TestUser, payload: Record<string, unknown>) =>
  (await app.inject({ method: 'POST', url: `${BASE}/posts`, headers: who.auth, payload })).json().post as FeedPost;

const feed = async (app: FastifyInstance, who: TestUser | null, qs = '') => {
  const res = await app.inject({
    method: 'GET',
    url: `${BASE}/feed${qs}`,
    ...(who ? { headers: who.auth } : {}),
  });
  return res.json() as { posts: FeedPost[]; nextCursor: string | null };
};

describe('personalized feed', () => {
  let app: FastifyInstance;
  beforeAll(async () => {
    app = await makeApp();
  });
  afterAll(async () => {
    await app.close();
  });

  it('ranks followed > interest-matched > everything else, and dedupes across tiers', async () => {
    const stranger = await signup(app);
    const topicAuthor = await signup(app);
    const followed = await signup(app);
    const viewer = await signup(app, { interests: ['Technology'] });

    await app.inject({ method: 'POST', url: `${BASE}/follows/${followed.user.id}`, headers: viewer.auth });

    // Created in the OPPOSITE order to the expected ranking, so a merely
    // chronological feed would fail every assertion below.
    // (Followed AND interest-matching: must appear exactly once, in tier 0.)
    const followedPost = await post(app, followed, { content: 'also about #technology' });
    const topicPost = await post(app, topicAuthor, { content: 'shipping something #technology' });
    const strangerPost = await post(app, stranger, { content: 'unrelated chatter' });

    const { posts } = await feed(app, viewer, '?limit=50');
    const ids = posts.map((p) => p.id);

    expect(ids.filter((id) => id === followedPost.id)).toHaveLength(1); // deduped
    expect(ids.indexOf(followedPost.id)).toBeLessThan(ids.indexOf(topicPost.id));
    expect(ids.indexOf(topicPost.id)).toBeLessThan(ids.indexOf(strangerPost.id));
  });

  it("puts the viewer's own posts in the top tier", async () => {
    const other = await signup(app);
    const me = await signup(app);
    const mine = await post(app, me, { content: 'my own post' });
    await post(app, other, { content: 'someone else, posted later' });
    const { posts } = await feed(app, me, '?limit=50');
    expect(posts[0].id).toBe(mine.id); // newer stranger post still ranks below
  });

  it('paginates without repeats or gaps, and rotates sources (max 3 in a row per tier)', async () => {
    const followed = await signup(app);
    const viewer = await signup(app, { interests: ['Design'] });
    await app.inject({ method: 'POST', url: `${BASE}/follows/${followed.user.id}`, headers: viewer.auth });

    const followedIds: string[] = [];
    for (let i = 0; i < 5; i++) followedIds.push((await post(app, followed, { content: `followed ${i}` })).id);
    const other = await signup(app);
    const fillerIds: string[] = [];
    for (let i = 0; i < 5; i++) fillerIds.push((await post(app, other, { content: `filler ${i}` })).id);
    const expected = [...followedIds, ...fillerIds];

    // Cursor walk in tiny pages: every post arrives exactly once. (With
    // interleaving, page COMPOSITION depends on the page size — a limit-2 walk
    // legitimately orders differently than one limit-100 page — but repeats or
    // gaps are still bugs.)
    const walked: string[] = [];
    let cursor: string | null = null;
    for (let page = 0; page < 60; page++) {
      const url: string = `?limit=2${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`;
      const res: { posts: FeedPost[]; nextCursor: string | null } = await feed(app, viewer, url);
      walked.push(...res.posts.map((p) => p.id));
      cursor = res.nextCursor;
      if (!cursor) break;
    }
    expect(new Set(walked).size).toBe(walked.length); // no post served twice
    for (const id of expected) expect(walked).toContain(id); // nothing dropped

    // A full page ROTATES sources: the followed account leads, but never more
    // than 3 of its posts in a row before another source takes a turn.
    const { posts } = await feed(app, viewer, '?limit=20');
    const followedSet = new Set(followedIds);
    expect(followedSet.has(posts[0].id)).toBe(true); // followed still leads
    let run = 0;
    let maxRun = 0;
    for (const p of posts) {
      run = followedSet.has(p.id) ? run + 1 : 0;
      if (run > maxRun) maxRun = run;
    }
    expect(maxRun).toBeLessThanOrEqual(3); // 5 followed posts never appear 4+ consecutively
  });

  it('falls back to chronological when the viewer follows nobody and has no interests', async () => {
    const author = await signup(app);
    await post(app, author, { content: 'anything at all' });
    const loner = await signup(app);
    const { posts } = await feed(app, loner, '?limit=50');
    expect(posts.length).toBeGreaterThan(0);
    for (let i = 1; i < posts.length; i++) {
      expect((posts[i - 1] as unknown as { createdAt: number }).createdAt).toBeGreaterThanOrEqual(
        (posts[i] as unknown as { createdAt: number }).createdAt,
      );
    }
  });

  it('anonymous viewers still get a chronological feed', async () => {
    const author = await signup(app);
    const p = await post(app, author, { content: 'public post' });
    const { posts } = await feed(app, null, '?limit=50');
    expect(posts.some((x) => x.id === p.id)).toBe(true);
  });

  it('contentType splits the social feed from the video feed', async () => {
    const author = await signup(app);
    const vid = await post(app, author, {
      content: 'a clip',
      media: ['https://cdn.example.com/clip.mp4'],
      mediaType: 'video',
    });
    const txt = await post(app, author, { content: 'just words' });

    const videos = (await feed(app, author, '?limit=50&contentType=video')).posts.map((p) => p.id);
    expect(videos).toContain(vid.id);
    expect(videos).not.toContain(txt.id);

    const social = (await feed(app, author, '?limit=50&contentType=social')).posts.map((p) => p.id);
    expect(social).toContain(txt.id);
    expect(social).not.toContain(vid.id);
  });
});

describe('reply counts (regression)', () => {
  let app: FastifyInstance;
  beforeAll(async () => {
    app = await makeApp();
  });
  afterAll(async () => {
    await app.close();
  });

  it('a reply is counted in the feed, the post detail AND the profile — even if the denormalized counter drifts', async () => {
    const author = await signup(app);
    const replier = await signup(app);
    const created = await post(app, author, { content: 'reply to me' });

    const r = await app.inject({
      method: 'POST',
      url: `${BASE}/posts/${created.id}/replies`,
      headers: replier.auth,
      payload: { content: 'here you go' },
    });
    expect(r.statusCode).toBe(201);

    const counts = async () => {
      const inFeed = (await feed(app, author, '?limit=50')).posts.find((p) => p.id === created.id);
      const detail = (await app.inject({ method: 'GET', url: `${BASE}/posts/${created.id}` })).json().post as FeedPost;
      const profile = (
        (await app.inject({ method: 'GET', url: `${BASE}/posts/by-user/${author.user.id}` })).json() as { posts: FeedPost[] }
      ).posts.find((p) => p.id === created.id);
      return [inFeed?.comments, detail.comments, profile?.comments];
    };

    expect(await counts()).toEqual([1, 1, 1]);

    // The original bug: `posts.replies_count` sitting at 0 while the reply row
    // exists. Reads must not depend on that column any more.
    await getDb().prepare('UPDATE posts SET replies_count = 0 WHERE id = ?').run(created.id);
    expect(await counts()).toEqual([1, 1, 1]);

    // Deleting the reply takes the count back down.
    const replyId = r.json().reply.id as string;
    await app.inject({ method: 'DELETE', url: `${BASE}/replies/${replyId}`, headers: replier.auth });
    expect(await counts()).toEqual([0, 0, 0]);
  });
});

describe('scheduled posts', () => {
  let app: FastifyInstance;
  beforeAll(async () => {
    app = await makeApp();
  });
  afterAll(async () => {
    await app.close();
  });

  it('stays out of every feed until its instant passes, then publishes itself', async () => {
    const author = await signup(app);
    const other = await signup(app);
    const when = Date.now() + 60 * 60 * 1000;

    const scheduled = await post(app, author, { content: 'from the future #later', scheduledAt: when });
    expect(scheduled.scheduledAt).toBe(when); // round-trips as UTC epoch millis
    expect(scheduled.isScheduled).toBe(true);

    const visibleTo = async (who: TestUser | null) => (await feed(app, who, '?limit=50')).posts.map((p) => p.id);
    expect(await visibleTo(author)).not.toContain(scheduled.id);
    expect(await visibleTo(other)).not.toContain(scheduled.id);
    expect(await visibleTo(null)).not.toContain(scheduled.id);

    // Not readable by anyone but the author, and absent from their public profile.
    expect((await app.inject({ method: 'GET', url: `${BASE}/posts/${scheduled.id}`, headers: other.auth })).statusCode).toBe(404);
    expect((await app.inject({ method: 'GET', url: `${BASE}/posts/${scheduled.id}`, headers: author.auth })).statusCode).toBe(200);
    const publicProfile = (await app.inject({ method: 'GET', url: `${BASE}/posts/by-user/${author.user.id}`, headers: other.auth })).json();
    expect(publicProfile.posts.map((p: FeedPost) => p.id)).not.toContain(scheduled.id);
    const ownProfile = (await app.inject({ method: 'GET', url: `${BASE}/posts/by-user/${author.user.id}`, headers: author.auth })).json();
    expect(ownProfile.posts.map((p: FeedPost) => p.id)).toContain(scheduled.id);

    // Also excluded from hashtag pages while pending.
    const byTag = (await app.inject({ method: 'GET', url: `${BASE}/posts/by-hashtag/later` })).json();
    expect(byTag.posts.map((p: FeedPost) => p.id)).not.toContain(scheduled.id);

    // The author can list what is queued.
    const queued = (await app.inject({ method: 'GET', url: `${BASE}/posts/scheduled`, headers: author.auth })).json();
    expect(queued.posts.map((p: FeedPost) => p.id)).toContain(scheduled.id);

    // Time passes → the same filter now matches, with no scheduler involved.
    await getDb().prepare('UPDATE posts SET scheduled_at = ? WHERE id = ?').run(Date.now() - 1000, scheduled.id);
    expect(await visibleTo(other)).toContain(scheduled.id);
    expect((await app.inject({ method: 'GET', url: `${BASE}/posts/${scheduled.id}`, headers: other.auth })).statusCode).toBe(200);
  });

  it('accepts an ISO-8601 instant, and treats a past instant as publish-now', async () => {
    const author = await signup(app);
    const when = Date.now() + 30 * 60 * 1000;
    const iso = await post(app, author, { content: 'iso scheduled', scheduledAt: new Date(when).toISOString() });
    expect(iso.scheduledAt).toBe(when);

    const past = await post(app, author, { content: 'already due', scheduledAt: Date.now() - 5000 });
    expect(past.scheduledAt).toBeNull();
    expect((await feed(app, author, '?limit=50')).posts.map((p) => p.id)).toContain(past.id);
  });

  it('PATCH scheduledAt:null publishes a scheduled post immediately', async () => {
    const author = await signup(app);
    const p = await post(app, author, { content: 'hold on', scheduledAt: Date.now() + 60 * 60 * 1000 });
    expect((await feed(app, author, '?limit=50')).posts.map((x) => x.id)).not.toContain(p.id);

    const patched = await app.inject({
      method: 'PATCH',
      url: `${BASE}/posts/${p.id}`,
      headers: author.auth,
      payload: { scheduledAt: null },
    });
    expect(patched.statusCode).toBe(200);
    expect(patched.json().post.scheduledAt).toBeNull();
    expect((await feed(app, author, '?limit=50')).posts.map((x) => x.id)).toContain(p.id);
  });
});
