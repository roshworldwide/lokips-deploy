import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { makeApp, signup, type TestUser } from './helpers.js';
import { getDb } from '../src/db.js';

const BASE = '/api/v1';

// A profile's Followers / Following lists leave out deactivated and
// pending-deletion accounts, as its counts already did. (2026-10-02: tapping
// such an account in a list opened the anonymised "Lokips User" stub, whose own
// lists then answered "User not found".)
describe('follow lists', () => {
  let app: FastifyInstance;
  beforeAll(async () => {
    app = await makeApp();
  });
  afterAll(async () => {
    await app.close();
  });

  const follow = (who: TestUser, target: TestUser) =>
    app.inject({ method: 'POST', url: `${BASE}/follows/${target.user.id}`, headers: who.auth });
  const list = async (of: TestUser, kind: 'followers' | 'following', viewer?: TestUser) =>
    (
      (
        await app.inject({
          method: 'GET',
          url: `${BASE}/users/${of.user.id}/${kind}`,
          ...(viewer ? { headers: viewer.auth } : {}),
        })
      ).json().users as { id: string }[]
    ).map((u) => u.id);
  const counts = async (of: TestUser, viewer: TestUser) =>
    (await app.inject({ method: 'GET', url: `${BASE}/users/${of.user.username}`, headers: viewer.auth })).json().user as {
      followers: number;
      following: number;
    };
  const setStatus = (who: TestUser, status: string) =>
    getDb().prepare('UPDATE users SET status = ? WHERE id = ?').run(status, who.user.id);

  it('leave out deactivated and pending-deletion accounts, matching the counts', async () => {
    const [owner, active, gone, leaving] = [await signup(app), await signup(app), await signup(app), await signup(app)];
    for (const u of [active, gone, leaving]) {
      await follow(u, owner);
      await follow(owner, u);
    }
    await setStatus(gone, 'deactivated');
    await setStatus(leaving, 'pending_deletion');

    expect(await list(owner, 'followers', active)).toEqual([active.user.id]);
    expect(await list(owner, 'following', active)).toEqual([active.user.id]);
    expect(await list(owner, 'followers')).toEqual([active.user.id]); // logged out too
    const c = await counts(owner, active);
    expect([c.followers, c.following]).toEqual([1, 1]);

    // Reactivated, they're listed again.
    await setStatus(gone, 'active');
    expect(new Set(await list(owner, 'followers', active))).toEqual(new Set([active.user.id, gone.user.id]));
  });
});
