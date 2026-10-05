import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { makeApp, signup, type TestUser } from './helpers.js';
import { getDb } from '../src/db.js';
import { pushTo } from '../src/lib/pushNotify.js';

// Count pushes instead of sending them. Hoisted above the imports, so the
// follow route — and engagementPush, which batches follow pushes — get it.
vi.mock('../src/lib/pushNotify.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/lib/pushNotify.js')>()),
  pushTo: vi.fn(async () => {}),
}));

const BASE = '/api/v1';

/**
 * B7 (2026-10-05): A followed B, refreshed B's profile, and saw "Follow" again
 * with the count bumped a second time. The server now says, on every profile
 * load, how the viewer relates to the account (`isFollowing`,
 * `isFollowRequested`, `followsYou`), and every follow / unfollow answers with
 * the target's real follower count — so a client has nothing to guess or to
 * add locally. Following is idempotent under a double tap or a burst.
 */
describe('follow state', () => {
  let app: FastifyInstance;
  beforeAll(async () => {
    app = await makeApp();
  });
  afterAll(async () => {
    await app.close();
  });
  beforeEach(() => {
    vi.mocked(pushTo).mockClear();
  });

  const follow = (from: TestUser, to: TestUser) =>
    app.inject({ method: 'POST', url: `${BASE}/follows/${to.user.id}`, headers: from.auth });
  const unfollow = (from: TestUser, to: TestUser) =>
    app.inject({ method: 'DELETE', url: `${BASE}/follows/${to.user.id}`, headers: from.auth });
  const profile = async (of: TestUser, viewer?: TestUser) =>
    (
      await app.inject({
        method: 'GET',
        url: `${BASE}/users/${of.user.username}`,
        ...(viewer ? { headers: viewer.auth } : {}),
      })
    ).json() as { user: Record<string, unknown>; isLocked?: boolean; hasBlockedYou?: boolean };
  const goPrivate = (u: TestUser) =>
    app.inject({ method: 'PATCH', url: `${BASE}/users/me`, headers: u.auth, payload: { isPrivate: true } });
  const count = async (sql: string, ...params: unknown[]) =>
    ((await getDb().prepare(sql).get(...params)) as { c: number }).c;
  const pushesTo = (u: TestUser, type: string, actor: TestUser) =>
    vi
      .mocked(pushTo)
      .mock.calls.filter(([userId, p]) => userId === u.user.id && p.type === type && p.actorId === actor.user.id).length;

  describe('profile relationship fields', () => {
    it('reports isFollowing / followsYou, and keeps saying Following after a refresh (B7)', async () => {
      const a = await signup(app);
      const b = await signup(app);

      expect((await profile(b, a)).user).toMatchObject({ isFollowing: false, isFollowRequested: false, followsYou: false });

      const res = await follow(a, b);
      expect(res.statusCode).toBe(201);
      expect(res.json()).toEqual({ ok: true, isFollowing: true, pending: false, followers: 1 });

      // "Refresh" twice: still following, and the count is the server's, once.
      for (let i = 0; i < 2; i++) {
        const p = await profile(b, a);
        expect(p.user).toMatchObject({ isFollowing: true, isFollowRequested: false, followsYou: false, followers: 1 });
      }
      // From B's side, A follows them.
      expect((await profile(a, b)).user).toMatchObject({ isFollowing: false, followsYou: true });
    });

    it('omits the fields for anonymous requests and on the blocked stub', async () => {
      const a = await signup(app);
      const b = await signup(app);
      await follow(a, b);

      const anon = await profile(b);
      expect(anon.user).not.toHaveProperty('isFollowing');
      expect(anon.user).not.toHaveProperty('isFollowRequested');
      expect(anon.user).not.toHaveProperty('followsYou');

      await app.inject({ method: 'POST', url: `${BASE}/blocks/${a.user.id}`, headers: b.auth });
      const blocked = await profile(b, a);
      expect(blocked.hasBlockedYou).toBe(true);
      expect(blocked.user).not.toHaveProperty('isFollowing');
    });

    it('reports a pending request on the locked private stub, and it survives a refresh', async () => {
      const owner = await signup(app);
      const fan = await signup(app);
      await follow(owner, fan); // the owner follows the fan → followsYou on the stub
      await goPrivate(owner);

      const before = await profile(owner, fan);
      expect(before.isLocked).toBe(true);
      expect(before.user).toMatchObject({ isFollowing: false, isFollowRequested: false, followsYou: true });

      const req = await follow(fan, owner);
      expect(req.statusCode).toBe(201);
      // "Requested", no +1: the count only moves when the owner approves.
      expect(req.json()).toEqual({ ok: true, isFollowing: false, pending: true, followers: 0 });
      for (let i = 0; i < 2; i++) {
        const p = await profile(owner, fan);
        expect(p.isLocked).toBe(true);
        expect(p.user).toMatchObject({ isFollowing: false, isFollowRequested: true });
      }

      await app.inject({ method: 'POST', url: `${BASE}/follows/${fan.user.id}/accept`, headers: owner.auth });
      const after = await profile(owner, fan);
      expect(after.isLocked).toBeUndefined();
      expect(after.user).toMatchObject({ isFollowing: true, isFollowRequested: false, followers: 1 });
    });

    it('a request left over when the account goes public no longer shows as Requested', async () => {
      const owner = await signup(app);
      const fan = await signup(app);
      await goPrivate(owner);
      await follow(fan, owner);
      expect((await profile(owner, fan)).user.isFollowRequested).toBe(true);

      await app.inject({ method: 'PATCH', url: `${BASE}/users/me`, headers: owner.auth, payload: { isPrivate: false } });
      expect((await profile(owner, fan)).user).toMatchObject({ isFollowing: false, isFollowRequested: false });
      // …and Follow then simply follows.
      expect((await follow(fan, owner)).json()).toEqual({ ok: true, isFollowing: true, pending: false, followers: 1 });
      expect((await profile(owner, fan)).user).toMatchObject({ isFollowing: true, isFollowRequested: false });
    });

    it('a viewer looking at their own profile gets the fields, all false', async () => {
      const a = await signup(app);
      expect((await profile(a, a)).user).toMatchObject({ isFollowing: false, isFollowRequested: false, followsYou: false });
    });
  });

  describe('POST /follows is idempotent and race-safe', () => {
    it('8 parallel follows of a public account → one follow, one notification, one push, no 500', async () => {
      const other = await signup(app);
      // Three bursts: the first can land on a cold pool that happens to
      // serialise the requests; once warm, a check-then-insert races (the old
      // route answered most of a burst with 500s).
      for (let round = 0; round < 3; round++) {
        const fan = await signup(app);
        const star = await signup(app);
        await follow(other, star); // an existing follower, so the count is 2 after

        const results = await Promise.all(Array.from({ length: 8 }, () => follow(fan, star)));
        expect(results.map((r) => r.statusCode).sort()).toEqual([200, 200, 200, 200, 200, 200, 200, 201]);
        for (const r of results) expect(r.json()).toEqual({ ok: true, isFollowing: true, pending: false, followers: 2 });

        expect(await count('SELECT COUNT(*) AS c FROM follows WHERE follower_id = ? AND followed_id = ?', fan.user.id, star.user.id)).toBe(1);
        expect(
          await count(`SELECT COUNT(*) AS c FROM notifications WHERE user_id = ? AND actor_id = ? AND type = 'follow'`, star.user.id, fan.user.id),
        ).toBe(1);
        // A public follow's push goes through notifyEngagement, which the route
        // fires without awaiting (two DB reads, then pushTo) — on a loaded box
        // it lands after the counts above, so wait for it rather than race it.
        await vi.waitFor(() => expect(pushesTo(star, 'follow', fan)).toBe(1), { timeout: 10_000 });
        expect((await profile(star, fan)).user).toMatchObject({ isFollowing: true, followers: 2 });
        expect(pushesTo(star, 'follow', fan)).toBe(1); // …and still one, not one per call
      }
    });

    it('8 parallel follows of a private account → one request, one notification, one push', async () => {
      const fan = await signup(app);
      const owner = await signup(app);
      await goPrivate(owner);

      const results = await Promise.all(Array.from({ length: 8 }, () => follow(fan, owner)));
      expect(results.map((r) => r.statusCode).sort()).toEqual([200, 200, 200, 200, 200, 200, 200, 201]);
      for (const r of results) expect(r.json()).toEqual({ ok: true, isFollowing: false, pending: true, followers: 0 });

      expect(await count('SELECT COUNT(*) AS c FROM follow_requests WHERE requester_id = ? AND target_id = ?', fan.user.id, owner.user.id)).toBe(1);
      expect(
        await count(
          `SELECT COUNT(*) AS c FROM notifications WHERE user_id = ? AND actor_id = ? AND type = 'follow_request'`,
          owner.user.id,
          fan.user.id,
        ),
      ).toBe(1);
      expect(pushesTo(owner, 'follow_request', fan)).toBe(1);
    });

    it('following again later is a 200 no-op that re-notifies nobody', async () => {
      const fan = await signup(app);
      const star = await signup(app);
      expect((await follow(fan, star)).statusCode).toBe(201);
      const again = await follow(fan, star);
      expect(again.statusCode).toBe(200);
      expect(again.json()).toEqual({ ok: true, isFollowing: true, pending: false, followers: 1 });
      expect(pushesTo(star, 'follow', fan)).toBe(1);
    });

    it("counts followers the way the profile does (a deactivated follower doesn't count)", async () => {
      const star = await signup(app);
      const gone = await signup(app);
      const fan = await signup(app);
      await follow(gone, star);
      await getDb().prepare(`UPDATE users SET status = 'deactivated' WHERE id = ?`).run(gone.user.id);
      const res = await follow(fan, star);
      expect(res.json().followers).toBe(1);
      expect((await profile(star, fan)).user.followers).toBe(1);
    });
  });

  describe('DELETE /follows', () => {
    it('unfollows and answers with the new count', async () => {
      const fan = await signup(app);
      const star = await signup(app);
      await follow(fan, star);
      const res = await unfollow(fan, star);
      expect(res.statusCode).toBe(200);
      expect(res.json()).toEqual({ ok: true, isFollowing: false, pending: false, followers: 0 });
      expect((await profile(star, fan)).user).toMatchObject({ isFollowing: false, followers: 0 });
    });

    it('withdraws a pending request — and its notification, so a re-request does not stack', async () => {
      const fan = await signup(app);
      const owner = await signup(app);
      await goPrivate(owner);
      await follow(fan, owner);
      expect((await profile(owner, fan)).user.isFollowRequested).toBe(true);

      const res = await unfollow(fan, owner);
      expect(res.json()).toEqual({ ok: true, isFollowing: false, pending: false, followers: 0 });
      expect((await profile(owner, fan)).user.isFollowRequested).toBe(false);
      expect(await count('SELECT COUNT(*) AS c FROM follow_requests WHERE requester_id = ?', fan.user.id)).toBe(0);
      const requestsNow = (
        await app.inject({ method: 'GET', url: `${BASE}/follows/requests`, headers: owner.auth })
      ).json().requests as unknown[];
      expect(requestsNow).toHaveLength(0);
      const notifs = () =>
        count(
          `SELECT COUNT(*) AS c FROM notifications WHERE user_id = ? AND actor_id = ? AND type = 'follow_request'`,
          owner.user.id,
          fan.user.id,
        );
      expect(await notifs()).toBe(0);

      expect((await follow(fan, owner)).statusCode).toBe(201);
      expect(await notifs()).toBe(1);
    });
  });
});
