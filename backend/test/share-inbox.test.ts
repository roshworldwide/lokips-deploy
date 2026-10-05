import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { makeApp, signup, type TestUser } from './helpers.js';

const BASE = '/api/v1';

/**
 * Spec: "Lokips — Send video & inbox share (v2)", 1 Oct 2026.
 *
 * Two things are pinned here:
 *
 *  1. **The recipient list and the send API agree.** §5's whole point is that a
 *     person who appears in "Search people" can actually be sent to. These tests
 *     assert both halves for each privacy rule — visible *and* sendable, or
 *     hidden *and* rejected. If one drifts from the other, the user gets an
 *     error on a row the app itself offered them.
 *  2. **Sharing a post into a DM round-trips** (migration 049), including the
 *     case where the post is later deleted.
 */
describe('share recipients + inbox share card', () => {
  let app: FastifyInstance;
  let sender: TestUser;

  beforeAll(async () => {
    app = await makeApp();
    sender = await signup(app);
  });
  afterAll(async () => {
    await app.close();
  });

  const recipients = (as: TestUser, q = '') =>
    app.inject({
      method: 'GET',
      url: `${BASE}/share-recipients${q ? `?q=${encodeURIComponent(q)}` : ''}`,
      headers: as.auth,
    });

  const listed = async (as: TestUser, targetId: string, q = '') => {
    const res = await recipients(as, q);
    expect(res.statusCode).toBe(200);
    return (res.json().recipients as { id: string }[]).some((r) => r.id === targetId);
  };

  const startChat = (from: TestUser, toId: string) =>
    app.inject({ method: 'POST', url: `${BASE}/conversations`, headers: from.auth, payload: { targetUserId: toId } });

  const follow = (from: TestUser, toId: string) =>
    app.inject({ method: 'POST', url: `${BASE}/follows/${toId}`, headers: from.auth });

  const setPrivacy = (u: TestUser, payload: Record<string, unknown>) =>
    app.inject({ method: 'PATCH', url: `${BASE}/users/me`, headers: u.auth, payload });

  it('lists a default-privacy stranger, and the send API agrees', async () => {
    const open = await signup(app);
    expect(await listed(sender, open.user.id)).toBe(true);
    expect((await startChat(sender, open.user.id)).statusCode).toBe(201);
  });

  it('never lists the caller themselves', async () => {
    expect(await listed(sender, sender.user.id)).toBe(false);
  });

  it('hides anyone who turned messages off', async () => {
    const closed = await signup(app);
    await setPrivacy(closed, { allowMessages: false });
    expect(await listed(sender, closed.user.id)).toBe(false);
    expect((await startChat(sender, closed.user.id)).statusCode).toBe(403);
  });

  it('hides a blocker in both directions', async () => {
    const blocker = await signup(app);
    await app.inject({ method: 'POST', url: `${BASE}/blocks/${sender.user.id}`, headers: blocker.auth });
    expect(await listed(sender, blocker.user.id)).toBe(false);

    const blocked = await signup(app);
    await app.inject({ method: 'POST', url: `${BASE}/blocks/${blocked.user.id}`, headers: sender.auth });
    expect(await listed(sender, blocked.user.id)).toBe(false);
  });

  it('"followers" hides a non-follower and shows one the sender follows', async () => {
    const target = await signup(app);
    await setPrivacy(target, { whoCanMessage: 'followers' });
    expect(await listed(sender, target.user.id)).toBe(false);
    expect((await startChat(sender, target.user.id)).statusCode).toBe(403);

    await follow(sender, target.user.id);
    expect(await listed(sender, target.user.id)).toBe(true);
    expect((await startChat(sender, target.user.id)).statusCode).toBe(201);
  });

  it('"following" needs the target to follow the sender', async () => {
    const target = await signup(app);
    await setPrivacy(target, { whoCanMessage: 'following' });
    expect(await listed(sender, target.user.id)).toBe(false);
    expect((await startChat(sender, target.user.id)).statusCode).toBe(403);

    await follow(target, sender.user.id);
    expect(await listed(sender, target.user.id)).toBe(true);
    expect((await startChat(sender, target.user.id)).statusCode).toBe(201);
  });

  /**
   * Decision P-a (2026-10-05): a private account is listed only when it and
   * the sender follow each other, and sending to it needs the sender to follow
   * it (private = followers-only whatever it stored). The rule is
   * `lib/messaging.ts`; the list-only half is in the `/share-recipients` route
   * comment. Here neither follows, so it is hidden and refused.
   */
  it('hides a private account the sender does not follow', async () => {
    const target = await signup(app);
    await setPrivacy(target, { isPrivate: true });
    expect(await listed(sender, target.user.id)).toBe(false);
    expect((await startChat(sender, target.user.id)).statusCode).toBe(403);
  });

  it('ranks the sender\'s own followers above everyone else', async () => {
    const fan = await signup(app);
    await follow(fan, sender.user.id);

    const res = await recipients(sender);
    const rows = res.json().recipients as { id: string; followsMe: boolean }[];
    const idx = rows.findIndex((r) => r.id === fan.user.id);
    expect(idx).toBeGreaterThanOrEqual(0);
    expect(rows[idx].followsMe).toBe(true);
    // Everything before a follower must also be a follower — §4's ordering.
    expect(rows.slice(0, idx).every((r) => r.followsMe)).toBe(true);
  });

  it('filters by the search term', async () => {
    const target = await signup(app);
    expect(await listed(sender, target.user.id, target.user.username)).toBe(true);
    expect(await listed(sender, target.user.id, 'zzz-no-such-handle-zzz')).toBe(false);
  });

  it('shares a post into a thread and hydrates the card', async () => {
    const friend = await signup(app);
    const created = await app.inject({
      method: 'POST',
      url: `${BASE}/posts`,
      headers: sender.auth,
      payload: { content: 'a post worth sending' },
    });
    const postId = created.json().post.id as string;

    const conv = await startChat(sender, friend.user.id);
    const conversationId = conv.json().conversationId as string;

    const sent = await app.inject({
      method: 'POST',
      url: `${BASE}/conversations/${conversationId}/messages`,
      headers: sender.auth,
      // No body text: a share with no note must be valid on its own.
      payload: { sharedPostId: postId },
    });
    expect(sent.statusCode).toBe(201);

    const thread = await app.inject({
      method: 'GET',
      url: `${BASE}/conversations/${conversationId}/messages`,
      headers: friend.auth,
    });
    const msg = (thread.json().messages as any[]).find((m) => m.sharedPostId === postId);
    expect(msg).toBeTruthy();
    expect(msg.sharedPost.id).toBe(postId);
    expect(msg.sharedPost.author.username).toBe(sender.user.username);

    // The inbox row says what the body-less message was, so no client has to
    // guess "📷 Photo" for it.
    const inbox = await app.inject({ method: 'GET', url: `${BASE}/conversations`, headers: friend.auth });
    const row = (inbox.json().conversations as any[]).find((c) => c.id === conversationId);
    expect(row.lastMessage).toMatchObject({ body: '', sharedPostId: postId, mediaUrl: null });
    expect(row.lastMessage).toHaveProperty('sharedPostMediaType');
  });

  it('rejects a share of a post that does not exist', async () => {
    const friend = await signup(app);
    const conv = await startChat(sender, friend.user.id);
    const res = await app.inject({
      method: 'POST',
      url: `${BASE}/conversations/${conv.json().conversationId}/messages`,
      headers: sender.auth,
      payload: { sharedPostId: 'pst_nope_does_not_exist' },
    });
    expect(res.statusCode).toBe(404);
  });

  /**
   * Deleting the post must not delete the message out of someone's thread. The
   * id survives so a client can tell "no longer available" from "never shared".
   */
  it('keeps the message but drops the card when the post is deleted', async () => {
    const friend = await signup(app);
    const created = await app.inject({
      method: 'POST',
      url: `${BASE}/posts`,
      headers: sender.auth,
      payload: { content: 'this will be deleted' },
    });
    const postId = created.json().post.id as string;
    const conv = await startChat(sender, friend.user.id);
    const conversationId = conv.json().conversationId as string;

    await app.inject({
      method: 'POST',
      url: `${BASE}/conversations/${conversationId}/messages`,
      headers: sender.auth,
      payload: { body: 'look at this', sharedPostId: postId },
    });
    await app.inject({ method: 'DELETE', url: `${BASE}/posts/${postId}`, headers: sender.auth });

    const thread = await app.inject({
      method: 'GET',
      url: `${BASE}/conversations/${conversationId}/messages`,
      headers: friend.auth,
    });
    const msg = (thread.json().messages as any[]).find((m) => m.sharedPostId === postId);
    expect(msg).toBeTruthy();
    expect(msg.body).toBe('look at this');
    expect(msg.sharedPost).toBeNull();
  });

  /**
   * Keyset paging for the lazy-loaded "Search people" list.
   *
   * The ordering is `(follows_me DESC, is_verified DESC, username ASC)` and
   * `username` is `citext NOT NULL UNIQUE`, so the triple is unique per row and
   * paging must be exact. The failure this guards against is the classic keyset
   * bug: a page boundary that lands between two rows sharing a rank prefix, and
   * either repeats a row or drops one. Walking every page and comparing the
   * union against a single large page catches both at once.
   */
  describe('pagination', () => {
    const page = (as: TestUser, limit: number, cursor?: string, q?: string) =>
      app.inject({
        method: 'GET',
        url:
          `${BASE}/share-recipients?limit=${limit}` +
          (cursor ? `&cursor=${encodeURIComponent(cursor)}` : '') +
          (q ? `&q=${encodeURIComponent(q)}` : ''),
        headers: as.auth,
      });

    /** Walk the whole list two at a time, returning the ids in page order. */
    const walkAll = async (as: TestUser, limit: number, q?: string) => {
      const ids: string[] = [];
      let cursor: string | undefined;
      // Bounded so a cursor that fails to advance fails the test instead of
      // hanging the suite forever.
      for (let i = 0; i < 50; i++) {
        const res = await page(as, limit, cursor, q);
        expect(res.statusCode).toBe(200);
        const body = res.json() as { recipients: { id: string }[]; nextCursor: string | null };
        ids.push(...body.recipients.map((r) => r.id));
        if (!body.nextCursor) return ids;
        cursor = body.nextCursor;
      }
      throw new Error('pagination did not terminate');
    };

    it('walks every row exactly once, with no repeats or gaps', async () => {
      const walker = await signup(app);
      // Enough rows to force several boundaries at limit=2.
      for (let i = 0; i < 7; i++) await signup(app);

      const paged = await walkAll(walker, 2);
      const oneShot = (await page(walker, 50)).json().recipients as { id: string }[];

      expect(new Set(paged).size).toBe(paged.length); // no duplicates
      expect(paged).toEqual(oneShot.map((r) => r.id)); // same rows, same order
    });

    it('returns a null nextCursor on a short final page', async () => {
      const u = await signup(app);
      const res = await page(u, 50);
      const body = res.json() as { recipients: unknown[]; nextCursor: string | null };
      expect(body.recipients.length).toBeLessThan(50);
      expect(body.nextCursor).toBeNull();
    });

    it('keeps followers ahead of everyone else across page boundaries', async () => {
      const viewer = await signup(app);
      const fans = [await signup(app), await signup(app), await signup(app)];
      for (const f of fans) await follow(f, viewer.user.id);

      const ids = await walkAll(viewer, 2);
      const positions = fans.map((f) => ids.indexOf(f.user.id));
      expect(positions.every((p) => p >= 0)).toBe(true);
      // Every follower must precede every non-follower, which only holds if the
      // cursor carries the follows_me rank rather than just the username.
      const fanSet = new Set(fans.map((f) => f.user.id));
      const lastFan = Math.max(...positions);
      const firstStranger = ids.findIndex((id) => !fanSet.has(id));
      if (firstStranger !== -1) expect(lastFan).toBeLessThan(firstStranger);
    });

    it('paginates a filtered list too', async () => {
      const viewer = await signup(app);
      const all = await walkAll(viewer, 50);
      const first = (await page(viewer, 1)).json().recipients[0] as { username: string; id: string };
      // Searching for a full username narrows to (at least) that row, and the
      // cursor must stay valid within the filtered set.
      const filtered = await walkAll(viewer, 1, first.username);
      expect(filtered).toContain(first.id);
      expect(filtered.length).toBeLessThanOrEqual(all.length);
    });

    it('rejects a malformed cursor instead of silently restarting', async () => {
      const u = await signup(app);
      // Resuming from page 1 on a bad cursor looks to the user like the scroll
      // jumped back to the top, which is harder to diagnose than an error.
      expect((await page(u, 5, 'not-a-real-cursor')).statusCode).toBe(400);
      expect((await page(u, 5, Buffer.from('9|9|x').toString('base64url'))).statusCode).toBe(400);
    });
  });
});
