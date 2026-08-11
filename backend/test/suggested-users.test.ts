import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { makeApp, signup, type TestUser } from './helpers.js';

/**
 * "Who to follow" must NEVER be empty (client 2026-08-10). Before this the web
 * panel was hardcoded to `[]` and no endpoint existed, so new users saw a blank
 * card with nothing to act on. The rules that are easy to regress:
 *
 *  - random fill so a viewer with zero signal still gets real accounts;
 *  - the viewer, people they already follow, and blocked parties never appear;
 *  - interests can be passed on the query string, because at SIGNUP the
 *    account has no saved interests yet.
 */
describe('GET /users/suggested — who to follow', () => {
  let app: FastifyInstance;
  let viewer: TestUser;
  let other: TestUser;
  let followed: TestUser;

  const suggested = (as: TestUser | null, qs = '') =>
    app.inject({
      method: 'GET',
      url: `/api/v1/users/suggested${qs}`,
      ...(as ? { headers: as.auth } : {}),
    });

  const ids = (r: Awaited<ReturnType<typeof suggested>>) =>
    (r.json().users as { id: string }[]).map((u) => u.id);

  beforeAll(async () => {
    app = await makeApp();
    viewer = await signup(app);
    other = await signup(app);
    followed = await signup(app);
    // A handful of extra accounts so the random tier has something to draw on.
    for (let i = 0; i < 5; i += 1) await signup(app);
  });
  afterAll(async () => {
    await app.close();
  });

  it('returns real accounts even with no recommendation data at all', async () => {
    const r = await suggested(viewer);
    expect(r.statusCode).toBe(200);
    const users = r.json().users as unknown[];
    expect(users.length).toBeGreaterThan(0);
  });

  it('every suggestion carries a reason the client can group by', async () => {
    const r = await suggested(viewer);
    for (const u of r.json().users as { suggestionReason: string }[]) {
      expect(['internal', 'interest', 'random']).toContain(u.suggestionReason);
    }
  });

  it('never suggests the viewer themselves', async () => {
    const r = await suggested(viewer);
    expect(ids(r)).not.toContain(viewer.user.id);
  });

  it('never suggests someone the viewer already follows', async () => {
    const f = await app.inject({
      method: 'POST',
      url: `/api/v1/follows/${followed.user.id}`,
      headers: viewer.auth,
    });
    expect([200, 201]).toContain(f.statusCode);
    const r = await suggested(viewer);
    expect(ids(r)).not.toContain(followed.user.id);
  });

  it('never suggests a blocked user', async () => {
    const b = await app.inject({
      method: 'POST',
      url: `/api/v1/blocks/${other.user.id}`,
      headers: viewer.auth,
    });
    expect([200, 201, 204]).toContain(b.statusCode);
    const r = await suggested(viewer);
    expect(ids(r)).not.toContain(other.user.id);
  });

  it('accepts interests on the query string (the signup case, no saved row yet)', async () => {
    const r = await suggested(viewer, '?interests=design,startups&limit=5');
    expect(r.statusCode).toBe(200);
    expect((r.json().users as unknown[]).length).toBeGreaterThan(0);
  });

  it('honours the limit', async () => {
    const r = await suggested(viewer, '?limit=3');
    expect((r.json().users as unknown[]).length).toBeLessThanOrEqual(3);
  });

  it('works for a signed-out visitor (signup runs before login)', async () => {
    const r = await suggested(null, '?context=signup&limit=5');
    expect(r.statusCode).toBe(200);
    expect(Array.isArray(r.json().users)).toBe(true);
  });

  it('returns no duplicates', async () => {
    const list = ids(await suggested(viewer, '?limit=20'));
    expect(new Set(list).size).toBe(list.length);
  });
});
