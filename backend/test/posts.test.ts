import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { makeApp, signup } from './helpers.js';

const BASE = '/api/v1';

describe('posts / feed / interactions / replies', () => {
  let app: FastifyInstance;
  beforeAll(async () => {
    app = await makeApp();
  });
  afterAll(async () => {
    await app.close();
  });

  it('create → feed → like → trigger-maintained counts → by-hashtag', async () => {
    const a = await signup(app);
    const post = (
      await app.inject({ method: 'POST', url: `${BASE}/posts`, headers: a.auth, payload: { content: 'hello #vitest world' } })
    ).json().post;
    expect(post.hashtags).toContain('vitest');

    const feed = (await app.inject({ method: 'GET', url: `${BASE}/feed`, headers: a.auth })).json().posts;
    expect(feed.some((p: { id: string }) => p.id === post.id)).toBe(true);

    const b = await signup(app);
    await app.inject({ method: 'POST', url: `${BASE}/posts/${post.id}/like`, headers: b.auth });
    const got = (await app.inject({ method: 'GET', url: `${BASE}/posts/${post.id}` })).json().post;
    expect(got.likes).toBe(1);

    await app.inject({ method: 'DELETE', url: `${BASE}/posts/${post.id}/like`, headers: b.auth });
    const got2 = (await app.inject({ method: 'GET', url: `${BASE}/posts/${post.id}` })).json().post;
    expect(got2.likes).toBe(0);

    const byTag = (await app.inject({ method: 'GET', url: `${BASE}/posts/by-hashtag/vitest` })).json().posts;
    expect(byTag.some((p: { id: string }) => p.id === post.id)).toBe(true);
  });

  it('replies increment replies_count and respect the 4 permission modes', async () => {
    const author = await signup(app);
    const other = await signup(app);

    const mkPost = async (permission: string, content = 'a post') => {
      const r = await app.inject({ method: 'POST', url: `${BASE}/posts`, headers: author.auth, payload: { content, replyPermission: permission } });
      return r.json().post;
    };
    const tryReply = (post: { id: string }, who: { auth: { authorization: string } }, content = 'hi') =>
      app.inject({ method: 'POST', url: `${BASE}/posts/${post.id}/replies`, headers: who.auth, payload: { content } });

    const p1 = await mkPost('everyone');
    expect((await tryReply(p1, other)).statusCode).toBe(201);
    const p1got = (await app.inject({ method: 'GET', url: `${BASE}/posts/${p1.id}` })).json().post;
    expect(p1got.comments).toBe(1);

    const p2 = await mkPost('following');
    expect((await tryReply(p2, other)).statusCode).toBe(403);
    await app.inject({ method: 'POST', url: `${BASE}/follows/${other.user.id}`, headers: author.auth });
    expect((await tryReply(p2, other)).statusCode).toBe(201);

    const p3 = await mkPost('verified');
    expect((await tryReply(p3, other)).statusCode).toBe(403);
    expect((await tryReply(p3, author)).statusCode).toBe(403);
    await app.inject({ method: 'POST', url: `${BASE}/premium/subscribe`, headers: other.auth, payload: { tier: 'portfolio' } });
    await app.inject({ method: 'POST', url: `${BASE}/users/me/verify`, headers: other.auth });
    expect((await tryReply(p3, other)).statusCode).toBe(201);

    const p4 = await mkPost('mentioned', `hey @${other.user.username} look`);
    expect((await tryReply(p4, other)).statusCode).toBe(201);
    const stranger = await signup(app);
    expect((await tryReply(p4, stranger)).statusCode).toBe(403);
  });
});
