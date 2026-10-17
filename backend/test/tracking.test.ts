import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { makeApp, signup, type TestUser } from './helpers.js';
import { getDb } from '../src/db.js';
import { flush, trackServer, __clearFlagCache } from '../src/lib/analytics/track.js';

const BASE = '/api/v1';

/**
 * Section 11 of "Lokips - Event Tracking v3": the parts that need a real
 * database. The catalogue's own rules are asserted without one in
 * `analyticsCatalogue.test.ts`.
 *
 * Everything here flushes explicitly before asserting. `trackServer()` buffers
 * by design - that is what keeps it off the request path - so a test that
 * queried immediately would be testing the buffer's timing rather than the
 * behaviour.
 */
describe('event tracking v3', () => {
  let app: FastifyInstance;
  let user: TestUser;

  beforeAll(async () => {
    app = await makeApp();
    user = await signup(app);
  });
  afterAll(async () => {
    await app.close();
  });

  const rows = async (name: string, userId?: string) => {
    await flush();
    const sql = userId
      ? 'SELECT * FROM analytics_events WHERE event_name = ? AND user_id = ? ORDER BY occurred_at'
      : 'SELECT * FROM analytics_events WHERE event_name = ? ORDER BY occurred_at';
    const args = userId ? [name, userId] : [name];
    return (await getDb().prepare(sql).all(...args)) as Record<string, unknown>[];
  };

  const createPost = (as: TestUser, content = 'hello') =>
    app.inject({ method: 'POST', url: `${BASE}/posts`, headers: as.auth, payload: { content } });

  // ── 11.1 every server event fires exactly once from its write path ────────

  it('emits post_created once per post, with counts and no text', async () => {
    const author = await signup(app);
    const res = await createPost(author, 'a take #lokips #genz');
    expect(res.statusCode).toBe(201);
    const postId = res.json().post.id as string;

    const found = (await rows('post_created', author.user.id)).filter(
      (r) => (r.props as Record<string, unknown>).post_id === postId,
    );
    expect(found).toHaveLength(1);
    const props = found[0].props as Record<string, unknown>;
    expect(props.type).toBe('text');
    expect(props.hashtag_count).toBe(2);
    // The post's words must never reach the event (section 5.2).
    expect(JSON.stringify(props)).not.toContain('a take');
  });

  it('emits post_liked once, and not again when the like is repeated', async () => {
    const author = await signup(app);
    const liker = await signup(app);
    const postId = (await createPost(author)).json().post.id as string;

    for (let i = 0; i < 3; i++) {
      await app.inject({ method: 'POST', url: `${BASE}/posts/${postId}/like`, headers: liker.auth });
    }
    const found = (await rows('post_liked', liker.user.id)).filter(
      (r) => (r.props as Record<string, unknown>).post_id === postId,
    );
    // Liking an already-liked post is a no-op, so it must not double-count.
    expect(found).toHaveLength(1);
    expect((found[0].props as Record<string, unknown>).author_id).toBe(author.user.id);
  });

  it('emits user_followed on the follow and user_unfollowed on the undo', async () => {
    const a = await signup(app);
    const b = await signup(app);
    await app.inject({ method: 'POST', url: `${BASE}/follows/${b.user.id}`, headers: a.auth });
    await app.inject({ method: 'DELETE', url: `${BASE}/follows/${b.user.id}`, headers: a.auth });

    const followed = (await rows('user_followed', a.user.id)).filter(
      (r) => (r.props as Record<string, unknown>).target_user_id === b.user.id,
    );
    const unfollowed = (await rows('user_unfollowed', a.user.id)).filter(
      (r) => (r.props as Record<string, unknown>).target_user_id === b.user.id,
    );
    expect(followed).toHaveLength(1);
    expect(unfollowed).toHaveLength(1);
  });

  it('records an opinion with a length bucket and nothing identifying', async () => {
    const owner = await signup(app);
    const writer = await signup(app);
    const topic = await app.inject({
      method: 'POST', url: `${BASE}/topics`, headers: owner.auth,
      payload: { title: `L.track${Date.now().toString(36)}` },
    });
    const topicId = topic.json().topic.id as string;
    const secret = 'this is what I actually think';
    await app.inject({
      method: 'POST', url: `${BASE}/topics/${topicId}/opinions`,
      headers: writer.auth, payload: { text: secret },
    });

    const found = (await rows('opinion_posted', writer.user.id)).filter(
      (r) => (r.props as Record<string, unknown>).topic_id === topicId,
    );
    expect(found).toHaveLength(1);
    const props = found[0].props as Record<string, unknown>;
    expect(props.length_bucket).toBe('50_280');
    // Section 3: no author, no anonymous id, no text - anywhere in the row.
    const whole = JSON.stringify(found[0]).toLowerCase();
    expect(whole).not.toContain(secret.toLowerCase());
    expect(whole).not.toContain('opnion');
    expect(props).not.toHaveProperty('author_id');
  });

  // ── 11.2 a rolled-back transaction emits nothing ──────────────────────────

  it('emits nothing when the write fails', async () => {
    const before = (await rows('post_created')).length;
    // Content over the 5,000-character cap is rejected before any write.
    const res = await createPost(user, 'x'.repeat(6000));
    expect(res.statusCode).toBeGreaterThanOrEqual(400);
    expect((await rows('post_created')).length).toBe(before);
  });

  // ── 11.3 trackServer never throws ─────────────────────────────────────────

  it('swallows a bad event instead of throwing', () => {
    // Missing required props: dropped and counted, never raised to the caller.
    expect(() => trackServer('post_liked', user.user.id, {} as never)).not.toThrow();
    // A client-source event emitted server-side is refused, not stored.
    expect(() => trackServer('feed_viewed' as never, user.user.id, { feed: 'following' })).not.toThrow();
  });

  // ── 11.4 POST /events ─────────────────────────────────────────────────────

  const send = (as: TestUser | null, events: unknown[]) =>
    app.inject({
      method: 'POST', url: `${BASE}/events`,
      headers: as ? as.auth : {}, payload: { events },
    });

  it('keeps the good events in a batch and names the bad ones', async () => {
    const res = await send(user, [
      { event_name: 'feed_viewed', props: { feed: 'following' } },
      { event_name: 'not_a_real_event', props: {} },
      { event_name: 'post_liked', props: { post_id: 'p', author_id: 'u' } },
      { event_name: 'video_swiped', props: { direction: 'sideways' } },
    ]);
    expect(res.statusCode).toBe(200);
    const body = res.json() as { accepted: number; rejected: { index: number; reason: string }[] };
    expect(body.accepted).toBe(1);
    expect(body.rejected.find((r) => r.index === 1)?.reason).toBe('unknown_event');
    // A server event sent by an app is the thing v3 exists to stop.
    expect(body.rejected.find((r) => r.index === 2)?.reason).toBe('server_only');
    expect(body.rejected.find((r) => r.index === 3)?.reason).toContain('invalid_props');
  });

  it('overrides a user_id supplied in the body', async () => {
    const other = await signup(app);
    await send(user, [
      { event_name: 'feed_viewed', props: { feed: 'trending' }, user_id: other.user.id },
    ]);
    const found = await rows('feed_viewed', other.user.id);
    // The token's user owns the event; the body's claim is ignored outright.
    expect(found.every((r) => r.user_id !== other.user.id)).toBe(true);
  });

  it('rejects a batch over 50 events with 413', async () => {
    const many = Array.from({ length: 51 }, () => ({
      event_name: 'feed_viewed', props: { feed: 'following' },
    }));
    expect((await send(user, many)).statusCode).toBe(413);
  });

  it('refuses most events from a signed-out device, but allows the signup funnel', async () => {
    const res = await send(null, [
      { event_name: 'signup_started', props: { method: 'email' }, anonymous_id: 'anon-1' },
      { event_name: 'feed_viewed', props: { feed: 'following' }, anonymous_id: 'anon-1' },
    ]);
    const body = res.json() as { accepted: number; rejected: { index: number; reason: string }[] };
    expect(body.accepted).toBe(1);
    expect(body.rejected[0]).toMatchObject({ index: 1, reason: 'auth_required' });
  });

  it('names retired events rather than calling them unknown', async () => {
    const res = await send(user, [{ event_name: 'club_opened', props: {} }]);
    expect((res.json() as { rejected: { reason: string }[] }).rejected[0].reason).toBe('retired_event');
  });

  // ── 11.5 duplicate event_id stored once ───────────────────────────────────

  it('stores a repeated event_id once', async () => {
    const eventId = `dup_${Date.now().toString(36)}`;
    const one = { event_id: eventId, event_name: 'feed_viewed', props: { feed: 'random' } };
    await send(user, [one]);
    await send(user, [one]);
    await flush();
    const found = (await getDb()
      .prepare('SELECT COUNT(*)::int AS n FROM analytics_events WHERE event_id = ?')
      .get(eventId)) as { n: number };
    expect(found.n).toBe(1);
  });

  // ── 11.6 flags come from the users table ──────────────────────────────────

  it('takes is_internal and is_bot from the users table, not the request', async () => {
    const staff = await signup(app);
    await getDb().prepare('UPDATE users SET is_internal = 1 WHERE id = ?').run(staff.user.id);
    __clearFlagCache();

    await send(staff, [{ event_name: 'feed_viewed', props: { feed: 'following' }, is_internal: false }]);
    const found = await rows('feed_viewed', staff.user.id);
    expect(found.length).toBeGreaterThan(0);
    expect(found.at(-1)!.is_internal).toBe(true);
  });

  // ── 11.9 reporting views exclude internal and bot users ───────────────────

  it('keeps internal accounts out of the reporting views', async () => {
    const staff = await signup(app);
    await getDb().prepare('UPDATE users SET is_internal = 1 WHERE id = ?').run(staff.user.id);
    __clearFlagCache();
    await send(staff, [{ event_name: 'session_started', props: { source: 'cold' } }]);
    await flush();

    const seen = (await getDb()
      .prepare('SELECT COUNT(*)::int AS n FROM rpt_events WHERE user_id = ?')
      .get(staff.user.id)) as { n: number };
    expect(seen.n).toBe(0);
  });

  // ── 11.10 partition helper ────────────────────────────────────────────────

  it('creates a month partition on demand, and is safe to re-run', async () => {
    const db = getDb();
    await db.exec(`SELECT analytics_ensure_partition((CURRENT_DATE + interval '6 months')::date);`);
    await db.exec(`SELECT analytics_ensure_partition((CURRENT_DATE + interval '6 months')::date);`);
    const n = (await db
      .prepare(
        `SELECT COUNT(*)::int AS n FROM information_schema.tables
          WHERE table_schema = 'public' AND table_name LIKE 'analytics_events_2%'`,
      )
      .get()) as { n: number };
    expect(n.n).toBeGreaterThanOrEqual(4);
  });
});
