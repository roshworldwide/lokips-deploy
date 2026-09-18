import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { makeApp, signup } from './helpers.js';

const BASE = '/api/v1';

describe('replies — X.com threading model', () => {
  let app: FastifyInstance;
  beforeAll(async () => {
    app = await makeApp();
  });
  afterAll(async () => {
    await app.close();
  });

  it('post lists direct replies only; nesting is one ?parent level at a time', async () => {
    const userA = await signup(app);
    const daily = await signup(app);
    const quotes = await signup(app);

    const post = (
      await app.inject({ method: 'POST', url: `${BASE}/posts`, headers: userA.auth, payload: { content: 'test hai' } })
    ).json().post;

    const okk = (
      await app.inject({
        method: 'POST', url: `${BASE}/posts/${post.id}/replies`, headers: daily.auth,
        payload: { content: 'okk karo' },
      })
    ).json().reply;

    const theek = (
      await app.inject({
        method: 'POST', url: `${BASE}/posts/${post.id}/replies`, headers: quotes.auth,
        payload: { content: 'theek hai', parentReplyId: okk.id },
      })
    ).json().reply;

    const sahi = (
      await app.inject({
        method: 'POST', url: `${BASE}/posts/${post.id}/replies`, headers: quotes.auth,
        payload: { content: 'sahi hai', parentReplyId: okk.id },
      })
    ).json().reply;

    const top = (await app.inject({ method: 'GET', url: `${BASE}/posts/${post.id}/replies` })).json().replies;
    expect(top.map((r: { content: string }) => r.content)).toEqual(['okk karo']);
    expect(top[0].parentReplyId).toBeNull();
    expect(top[0].repliesCount).toBe(2);

    const children = (
      await app.inject({ method: 'GET', url: `${BASE}/posts/${post.id}/replies?parent=${okk.id}` })
    ).json().replies;
    expect(children.map((r: { content: string }) => r.content)).toEqual(['theek hai', 'sahi hai']);
    expect(children.every((r: { parentReplyId: string }) => r.parentReplyId === okk.id)).toBe(true);

    await app.inject({
      method: 'POST', url: `${BASE}/posts/${post.id}/replies`, headers: userA.auth,
      payload: { content: 'depth three', parentReplyId: theek.id },
    });
    const topAfter = (await app.inject({ method: 'GET', url: `${BASE}/posts/${post.id}/replies` })).json().replies;
    expect(topAfter).toHaveLength(1);
    const underTheek = (
      await app.inject({ method: 'GET', url: `${BASE}/posts/${post.id}/replies?parent=${theek.id}` })
    ).json().replies;
    expect(underTheek.map((r: { content: string }) => r.content)).toEqual(['depth three']);

    const got = (await app.inject({ method: 'GET', url: `${BASE}/posts/${post.id}` })).json().post;
    expect(got.comments).toBe(4);

    await app.inject({ method: 'POST', url: `${BASE}/replies/${sahi.id}/like`, headers: userA.auth });
    const single = (
      await app.inject({ method: 'GET', url: `${BASE}/replies/${sahi.id}`, headers: userA.auth })
    ).json().reply;
    expect(single.content).toBe('sahi hai');
    expect(single.likes).toBe(1);
    expect(single.isLiked).toBe(true);
    expect(single.repliesCount).toBe(0);
  });

  it('deleting a nested reply updates only its parent level', async () => {
    const u = await signup(app);
    const post = (
      await app.inject({ method: 'POST', url: `${BASE}/posts`, headers: u.auth, payload: { content: 'root' } })
    ).json().post;
    const a = (
      await app.inject({ method: 'POST', url: `${BASE}/posts/${post.id}/replies`, headers: u.auth, payload: { content: 'a' } })
    ).json().reply;
    const b = (
      await app.inject({
        method: 'POST', url: `${BASE}/posts/${post.id}/replies`, headers: u.auth,
        payload: { content: 'b', parentReplyId: a.id },
      })
    ).json().reply;

    await app.inject({ method: 'DELETE', url: `${BASE}/replies/${b.id}`, headers: u.auth });

    const top = (await app.inject({ method: 'GET', url: `${BASE}/posts/${post.id}/replies` })).json().replies;
    expect(top).toHaveLength(1);
    expect(top[0].repliesCount).toBe(0);
    const gotPost = (await app.inject({ method: 'GET', url: `${BASE}/posts/${post.id}` })).json().post;
    expect(gotPost.comments).toBe(1);
  });
});

describe('reply counts aggregate the whole subtree', () => {
  it("counts descendants at every ancestor reply", async () => {
    const app = await makeApp();
    try {
      const a = await signup(app);
      const b = await signup(app);
      const c = await signup(app);
      const d = await signup(app);
      const BASE = '/api/v1';

      const post = (
        await app.inject({ method: 'POST', url: `${BASE}/posts`, headers: a.auth, payload: { content: 'root post' } })
      ).json().post;
      const rb = (
        await app.inject({ method: 'POST', url: `${BASE}/posts/${post.id}/replies`, headers: b.auth, payload: { content: 'B reply' } })
      ).json().reply;
      const rc = (
        await app.inject({ method: 'POST', url: `${BASE}/posts/${post.id}/replies`, headers: c.auth, payload: { content: 'C reply', parentReplyId: rb.id } })
      ).json().reply;
      await app.inject({ method: 'POST', url: `${BASE}/posts/${post.id}/replies`, headers: d.auth, payload: { content: 'D reply', parentReplyId: rc.id } });

      const top = (await app.inject({ method: 'GET', url: `${BASE}/posts/${post.id}/replies` })).json().replies;
      expect(top).toHaveLength(1);
      expect(top[0].repliesCount).toBe(2);

      const underB = (
        await app.inject({ method: 'GET', url: `${BASE}/posts/${post.id}/replies?parent=${rb.id}` })
      ).json().replies;
      expect(underB).toHaveLength(1);
      expect(underB[0].repliesCount).toBe(1);

      const fresh = (await app.inject({ method: 'GET', url: `${BASE}/posts/${post.id}`, headers: a.auth })).json().post;
      expect(fresh.comments).toBe(3);
    } finally {
      await app.close();
    }
  });
});
