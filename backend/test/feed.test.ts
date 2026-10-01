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

/** Mark posts as seen by `who`, the way a scrolled-past card does. */
const markSeen = async (who: TestUser, ids: string[]) => {
  for (const id of ids) {
    await getDb().prepare('INSERT INTO post_impressions (post_id, user_id, ts) VALUES (?, ?, ?)').run(id, who.user.id, Date.now());
  }
};

const follow = (app: FastifyInstance, who: TestUser, target: TestUser) =>
  app.inject({ method: 'POST', url: `${BASE}/follows/${target.user.id}`, headers: who.auth });

// Posts created in this block never carry hashtags except where a test needs
// a trending tag — the Trending list is shared across the whole database.
describe('social feed batches', () => {
  let app: FastifyInstance;
  beforeAll(async () => {
    app = await makeApp();
  });
  afterAll(async () => {
    await app.close();
  });

  it('is one batch of at most 20, led by up to 5 unseen posts from followed accounts', async () => {
    const followed = await signup(app);
    const stranger = await signup(app);
    const viewer = await signup(app);
    await follow(app, viewer, followed);
    const followedIds: string[] = [];
    for (let i = 0; i < 7; i++) followedIds.push((await post(app, followed, { content: `followed ${i}` })).id);
    for (let i = 0; i < 20; i++) await post(app, stranger, { content: `stranger ${i}` });

    const { posts, nextCursor } = await feed(app, viewer);
    expect(nextCursor).toBeNull(); // refresh for more — no load-more
    expect(posts).toHaveLength(20);
    // The 5 newest (a set: posts created within the same millisecond tie).
    expect(new Set(posts.slice(0, 5).map((p) => p.id))).toEqual(new Set(followedIds.slice(-5)));

    // Seen followed posts don't come back at the top: phase 1 is skipped.
    await markSeen(viewer, followedIds);
    const again = (await feed(app, viewer)).posts.map((p) => p.id);
    expect(followedIds).not.toContain(again[0]);
  });

  it("puts the viewer's own new posts with the followed ones", async () => {
    const other = await signup(app);
    const me = await signup(app);
    const mine = await post(app, me, { content: 'my own post' });
    await post(app, other, { content: 'someone else, posted later' });
    const { posts } = await feed(app, me);
    expect(posts[0].id).toBe(mine.id);
  });

  it('follows the followed posts with posts from the top trending hashtags', async () => {
    const tagger = await signup(app);
    const viewer = await signup(app); // follows nobody → phase 2 leads
    const tagged: string[] = [];
    for (let i = 0; i < 6; i++) tagged.push((await post(app, tagger, { content: `mango ${i} #mangoes` })).id);

    const ids = (await feed(app, viewer)).posts.map((p) => p.id);
    expect(new Set(ids.slice(0, 6))).toEqual(new Set(tagged));
  });

  it('never repeats a seen post while unseen ones remain, then falls back to seen ones last', async () => {
    const author = await signup(app);
    const viewer = await signup(app);
    for (let i = 0; i < 25; i++) await post(app, author, { content: `plenty ${i}` });

    const first = (await feed(app, viewer)).posts.map((p) => p.id);
    expect(first).toHaveLength(20);
    await markSeen(viewer, first);

    const second = (await feed(app, viewer)).posts.map((p) => p.id);
    expect(second.some((id) => first.includes(id))).toBe(false); // 20+ unseen were still left

    // Leave only three unseen: they come first, then already-seen posts fill the batch.
    const keep = second.slice(0, 3);
    const all = (await getDb().prepare('SELECT id FROM posts').all()) as { id: string }[];
    await markSeen(viewer, all.map((r) => r.id).filter((id) => !keep.includes(id) && !first.includes(id)));
    const third = (await feed(app, viewer)).posts.map((p) => p.id);
    expect(third).toHaveLength(20);
    expect(new Set(third.slice(0, 3))).toEqual(new Set(keep));
  });

  it('keeps videos to at most 40% of the random part of the batch', async () => {
    const author = await signup(app);
    const viewer = await signup(app);
    for (let i = 0; i < 25; i++) {
      await post(app, author, { content: `clip ${i}`, media: ['https://cdn.example.com/clip.mp4'], mediaType: 'video' });
    }
    const { posts } = await feed(app, viewer);
    expect(posts.filter((p) => p.mediaType === 'video').length).toBeLessThanOrEqual(8); // 40% of 20
    expect(posts.some((p) => p.mediaType !== 'video')).toBe(true);
  });

  it('anonymous viewers still get a (random) batch', async () => {
    const author = await signup(app);
    await post(app, author, { content: 'public post' });
    const { posts, nextCursor } = await feed(app, null);
    expect(posts.length).toBeGreaterThan(0);
    expect(posts.length).toBeLessThanOrEqual(20);
    expect(nextCursor).toBeNull();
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

describe('videos stream', () => {
  let app: FastifyInstance;
  beforeAll(async () => {
    app = await makeApp();
  });
  afterAll(async () => {
    await app.close();
  });

  const clip = (who: TestUser, i: number) =>
    post(app, who, { content: `clip ${i}`, media: [`https://cdn.example.com/${i}.mp4`], mediaType: 'video' });
  type VideoPost = FeedPost & { userId: string };
  const videos = async (who: TestUser, qs: string) =>
    (await feed(app, who, `?contentType=video${qs}`)) as { posts: VideoPost[]; nextCursor: string | null };

  it('never plays the same account twice in a row, unwatched first, then replays', async () => {
    const [a, b, c, viewer] = [await signup(app), await signup(app), await signup(app), await signup(app)];
    const ids: string[] = [];
    for (let i = 0; i < 6; i++) ids.push((await clip(a, i)).id);
    for (let i = 6; i < 9; i++) ids.push((await clip(b, i)).id);
    for (let i = 9; i < 12; i++) ids.push((await clip(c, i)).id);

    const page = await videos(viewer, '&limit=12');
    expect(page.posts).toHaveLength(12);
    for (let i = 1; i < page.posts.length; i++) expect(page.posts[i].userId).not.toBe(page.posts[i - 1].userId);

    // Continuous: once everything has played the stream goes round again —
    // nothing was watched here, so the same 12 come back — never a dead end.
    expect(page.nextCursor).not.toBeNull();
    const after = await videos(viewer, `&limit=12&cursor=${encodeURIComponent(page.nextCursor!)}`);
    expect(new Set(after.posts.map((p) => p.id))).toEqual(new Set(ids));
    expect(after.nextCursor).not.toBeNull();
    expect(after.posts[0].userId).not.toBe(page.posts[11].userId);

    // Watched ones wait until nothing unwatched is left.
    const watched = ids.slice(0, 4);
    await markSeen(viewer, watched);
    const fresh = (await videos(viewer, '&limit=20')).posts.map((p) => p.id);
    expect(fresh).toHaveLength(12);
    expect(fresh.slice(0, 8).some((id) => watched.includes(id))).toBe(false);
    expect(new Set(fresh.slice(8))).toEqual(new Set(watched));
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
