import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { makeApp, signup } from './helpers.js';

const BASE = '/api/v1';

describe('profile tabs: reposts-by-user + clubs-by-member', () => {
  let app: FastifyInstance;
  beforeAll(async () => { app = await makeApp(); });
  afterAll(async () => { await app.close(); });

  it('GET /posts/reposts-by-user/:userId returns posts the user reposted', async () => {
    const author = await signup(app);
    const reposter = await signup(app);
    const post = (await app.inject({
      method: 'POST', url: `${BASE}/posts`, headers: author.auth, payload: { content: 'repost me' },
    })).json().post;

    await app.inject({ method: 'POST', url: `${BASE}/posts/${post.id}/repost`, headers: reposter.auth });

    const res = await app.inject({ method: 'GET', url: `${BASE}/posts/reposts-by-user/${reposter.user.id}`, headers: reposter.auth });
    expect(res.statusCode).toBe(200);
    const posts = res.json().posts as { id: string }[];
    expect(posts.some((p) => p.id === post.id)).toBe(true);

    // The author (who didn't repost) has none.
    const none = await app.inject({ method: 'GET', url: `${BASE}/posts/reposts-by-user/${author.user.id}` });
    expect(none.json().posts.length).toBe(0);
  });

  it('GET /clubs/by-member/:userId returns clubs the user belongs to', async () => {
    const owner = await signup(app);
    const club = (await app.inject({
      method: 'POST', url: `${BASE}/clubs`, headers: owner.auth,
      payload: { name: `Club ${Date.now()}`, description: 'test club', category: 'Tech' },
    })).json().club;

    const res = await app.inject({ method: 'GET', url: `${BASE}/clubs/by-member/${owner.user.id}`, headers: owner.auth });
    expect(res.statusCode).toBe(200);
    const clubs = res.json().clubs as { id: string }[];
    expect(clubs.some((c) => c.id === club.id)).toBe(true);
  });
});
