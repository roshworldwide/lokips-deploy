import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { makeApp, signup, type TestUser } from './helpers.js';

/**
 * Covers the blocking feature and the 3-way message-privacy rules, including
 * the two behaviours that are easy to regress: existing conversations must
 * survive a later privacy change, and a block must override everything.
 */
describe('blocking + message privacy', () => {
  let app: FastifyInstance;
  let alice: TestUser;
  let bob: TestUser;

  beforeAll(async () => {
    app = await makeApp();
    alice = await signup(app);
    bob = await signup(app);
  });
  afterAll(async () => {
    await app.close();
  });

  const startChat = (from: TestUser, toId: string) =>
    app.inject({
      method: 'POST',
      url: '/api/v1/conversations',
      headers: from.auth,
      payload: { targetUserId: toId },
    });

  const setPrivacy = (u: TestUser, whoCanMessage: string) =>
    app.inject({ method: 'PATCH', url: '/api/v1/users/me', headers: u.auth, payload: { whoCanMessage } });

  it('defaults to everyone: a stranger can open a chat', async () => {
    const res = await startChat(bob, alice.user.id);
    expect(res.statusCode).toBe(201);
  });

  it('"followers" rejects a non-follower with the follow-me copy', async () => {
    const carol = await signup(app);
    expect((await setPrivacy(alice, 'followers')).statusCode).toBe(200);

    const res = await startChat(carol, alice.user.id);
    expect(res.statusCode).toBe(403);
    expect(res.json().code).toBe('MessagesFollowersOnly');
    expect(res.json().message).toContain(`Follow @${alice.user.username}`);
  });

  it('"followers" allows an actual follower', async () => {
    const dave = await signup(app);
    await app.inject({ method: 'POST', url: `/api/v1/follows/${alice.user.id}`, headers: dave.auth });
    const res = await startChat(dave, alice.user.id);
    expect(res.statusCode).toBe(201);
  });

  it('"following" rejects someone the owner does not follow', async () => {
    const erin = await signup(app);
    await setPrivacy(alice, 'following');
    const res = await startChat(erin, alice.user.id);
    expect(res.statusCode).toBe(403);
    expect(res.json().code).toBe('MessagesFollowingOnly');
    expect(res.json().message).toContain("doesn't allow messages from everyone");
  });

  it('an EXISTING conversation survives a later privacy tightening', async () => {
    // bob opened a chat while alice was "everyone"; she is now "following".
    const res = await startChat(bob, alice.user.id);
    expect(res.statusCode).toBe(200);
    expect(res.json().created).toBe(false);
  });

  it('blocking severs an existing conversation and hides the profile', async () => {
    const convId = (await startChat(bob, alice.user.id)).json().conversationId;

    const blocked = await app.inject({
      method: 'POST',
      url: `/api/v1/blocks/${bob.user.id}`,
      headers: alice.auth,
    });
    expect(blocked.statusCode).toBe(201);

    // Block overrides the grandfathered thread.
    const send = await app.inject({
      method: 'POST',
      url: `/api/v1/conversations/${convId}/messages`,
      headers: bob.auth,
      payload: { body: 'still there?' },
    });
    expect(send.statusCode).toBe(403);
    expect(send.json().code).toBe('Blocked');

    // Blocked viewer sees only the stub profile.
    const prof = await app.inject({
      method: 'GET',
      url: `/api/v1/users/${alice.user.username}`,
      headers: bob.auth,
    });
    expect(prof.json().hasBlockedYou).toBe(true);
    expect(prof.json().user.bio).toBeUndefined();
  });

  it('unblocking restores access', async () => {
    await app.inject({ method: 'DELETE', url: `/api/v1/blocks/${bob.user.id}`, headers: alice.auth });
    const prof = await app.inject({
      method: 'GET',
      url: `/api/v1/users/${alice.user.username}`,
      headers: bob.auth,
    });
    expect(prof.json().hasBlockedYou).toBeUndefined();
  });

  it('a private account hides its follower list from non-followers', async () => {
    const frank = await signup(app);
    await app.inject({ method: 'PATCH', url: '/api/v1/users/me', headers: frank.auth, payload: { isPrivate: true } });

    const stranger = await signup(app);
    const res = await app.inject({
      method: 'GET',
      url: `/api/v1/users/${frank.user.id}/followers`,
      headers: stranger.auth,
    });
    expect(res.statusCode).toBe(403);

    // ...and is not readable anonymously either (it used to be unauthenticated).
    const anon = await app.inject({ method: 'GET', url: `/api/v1/users/${frank.user.id}/followers` });
    expect(anon.statusCode).toBe(403);
  });

  it('a private account serves only a locked profile stub to non-followers', async () => {
    const grace = await signup(app);
    await app.inject({ method: 'PATCH', url: '/api/v1/users/me', headers: grace.auth, payload: { isPrivate: true } });
    const stranger = await signup(app);
    const res = await app.inject({
      method: 'GET',
      url: `/api/v1/users/${grace.user.username}`,
      headers: stranger.auth,
    });
    expect(res.json().isLocked).toBe(true);
    expect(res.json().user.bio).toBeUndefined();
  });
});

/* 2026-07-29 client batch: the viewer must be able to SEE and UNDO its own
   blocks — Block↔Unblock toggles and the profile banner key off `blockedByMe`,
   and notifications are marked seen in bulk as they scroll into view. */
describe('blockedByMe + bulk notification read', () => {
  const BASE = '/api/v1';
  let app: FastifyInstance;
  beforeAll(async () => {
    app = await makeApp();
  });
  afterAll(async () => {
    await app.close();
  });

  it('profile carries blockedByMe; unblock clears it; /blocks lists it', async () => {
    const a = await signup(app);
    const b = await signup(app);

    await app.inject({ method: 'POST', url: `${BASE}/blocks/${b.user.id}`, headers: a.auth });

    const seen = (await app.inject({ method: 'GET', url: `${BASE}/users/${b.user.username}`, headers: a.auth })).json();
    expect(seen.user.blockedByMe).toBe(true);

    const list = (await app.inject({ method: 'GET', url: `${BASE}/blocks`, headers: a.auth })).json().blocked;
    expect(list.some((u: { id: string }) => u.id === b.user.id)).toBe(true);

    await app.inject({ method: 'DELETE', url: `${BASE}/blocks/${b.user.id}`, headers: a.auth });
    const after = (await app.inject({ method: 'GET', url: `${BASE}/users/${b.user.username}`, headers: a.auth })).json();
    expect(after.user.blockedByMe).toBe(false);
  });

  it('POST /notifications/read marks only the given ids seen', async () => {
    const a = await signup(app);
    const b = await signup(app);
    const post = (
      await app.inject({ method: 'POST', url: `${BASE}/posts`, headers: a.auth, payload: { content: 'seen test' } })
    ).json().post;
    // Two separate notifications for A.
    await app.inject({ method: 'POST', url: `${BASE}/posts/${post.id}/like`, headers: b.auth });
    await app.inject({ method: 'POST', url: `${BASE}/posts/${post.id}/replies`, headers: b.auth, payload: { content: 'hi' } });

    const notes = (await app.inject({ method: 'GET', url: `${BASE}/notifications`, headers: a.auth })).json().notifications;
    expect(notes.length).toBeGreaterThanOrEqual(2);
    const firstId = notes[0].id;

    await app.inject({
      method: 'POST', url: `${BASE}/notifications/read`, headers: a.auth,
      payload: { ids: [firstId] },
    });
    const after = (await app.inject({ method: 'GET', url: `${BASE}/notifications`, headers: a.auth })).json().notifications;
    expect(after.find((n: { id: string }) => n.id === firstId)?.isRead).toBe(true);
    const stillUnread = after.filter((n: { id: string; isRead: boolean }) => !n.isRead);
    expect(stillUnread.length).toBeGreaterThanOrEqual(1);
  });
});

/**
 * Client 2026-08-16, issue 13: the feed hid a blocked author's posts, but the
 * DIRECT reads didn't agree — a cached post id or deep link kept the content
 * reachable. Every read path must treat the post as nonexistent.
 */
describe('blocks cover direct post reads', () => {
  let app: FastifyInstance;
  let a: TestUser; // blocker + author
  let b: TestUser; // blocked viewer
  let postId: string;

  beforeAll(async () => {
    app = await makeApp();
    a = await signup(app);
    b = await signup(app);
    const post = (
      await app.inject({ method: 'POST', url: '/api/v1/posts', headers: a.auth, payload: { content: 'hidden from b' } })
    ).json().post;
    postId = post.id;
    await app.inject({ method: 'POST', url: `/api/v1/blocks/${b.user.id}`, headers: a.auth });
  });

  afterAll(async () => {
    await app?.close();
  });

  it('404s the single-post read for the blocked viewer', async () => {
    const res = await app.inject({ method: 'GET', url: `/api/v1/posts/${postId}`, headers: b.auth });
    expect(res.statusCode).toBe(404);
  });

  it('404s the reply thread of the hidden post', async () => {
    const res = await app.inject({ method: 'GET', url: `/api/v1/posts/${postId}/replies`, headers: b.auth });
    expect(res.statusCode).toBe(404);
  });

  it('returns empty pages from by-user and reposts-by-user', async () => {
    const posts = await app.inject({ method: 'GET', url: `/api/v1/posts/by-user/${a.user.id}`, headers: b.auth });
    expect(posts.json().posts).toEqual([]);
    const reposts = await app.inject({ method: 'GET', url: `/api/v1/posts/reposts-by-user/${a.user.id}`, headers: b.auth });
    expect(reposts.json().posts).toEqual([]);
  });

  it('still serves the post to the author and to strangers', async () => {
    const mine = await app.inject({ method: 'GET', url: `/api/v1/posts/${postId}`, headers: a.auth });
    expect(mine.statusCode).toBe(200);
    const c = await signup(app);
    const theirs = await app.inject({ method: 'GET', url: `/api/v1/posts/${postId}`, headers: c.auth });
    expect(theirs.statusCode).toBe(200);
  });
});
