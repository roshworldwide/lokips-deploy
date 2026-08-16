import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { makeApp, signup } from './helpers.js';

const BASE = '/api/v1';

/**
 * Pure X.com conversation model (client report, 2026-07-28):
 *  - Under a post, ONLY direct replies (parent_reply_id IS NULL) are listed.
 *  - A reply to a reply must NOT appear under the post; it lives one level
 *    down, fetched with ?parent=<replyId> (or by opening GET /replies/:id).
 *  - Every reply is a full post: own likes + a repliesCount covering its WHOLE
 *    subtree (client 2026-08-16), mirroring the post-level total.
 *  - A post's `comments` counter counts EVERY reply in the conversation at any
 *    depth (client 2026-07-29) — the count is the whole thread even though the
 *    page lists only direct replies.
 */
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

    // The exact scenario from the report: post → reply → two replies to it.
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

    // 1) Under the post: ONLY the direct reply. Quotes' replies must not leak.
    const top = (await app.inject({ method: 'GET', url: `${BASE}/posts/${post.id}/replies` })).json().replies;
    expect(top.map((r: { content: string }) => r.content)).toEqual(['okk karo']);
    // parent_id null → direct reply; count = its subtree (2 children, no deeper).
    expect(top[0].parentReplyId).toBeNull();
    expect(top[0].repliesCount).toBe(2);

    // 2) Opening the reply: only ITS direct children, chronological.
    const children = (
      await app.inject({ method: 'GET', url: `${BASE}/posts/${post.id}/replies?parent=${okk.id}` })
    ).json().replies;
    expect(children.map((r: { content: string }) => r.content)).toEqual(['theek hai', 'sahi hai']);
    expect(children.every((r: { parentReplyId: string }) => r.parentReplyId === okk.id)).toBe(true);

    // 3) Depth 3: a reply to "theek hai" appears ONLY under "theek hai".
    await app.inject({
      method: 'POST', url: `${BASE}/posts/${post.id}/replies`, headers: userA.auth,
      payload: { content: 'depth three', parentReplyId: theek.id },
    });
    const topAfter = (await app.inject({ method: 'GET', url: `${BASE}/posts/${post.id}/replies` })).json().replies;
    expect(topAfter).toHaveLength(1); // still just "okk karo"
    const underTheek = (
      await app.inject({ method: 'GET', url: `${BASE}/posts/${post.id}/replies?parent=${theek.id}` })
    ).json().replies;
    expect(underTheek.map((r: { content: string }) => r.content)).toEqual(['depth three']);

    // 4) Post counter counts EVERY reply in the conversation, at any depth
    //    (client 2026-07-29: "all the replies under user A post are counted").
    //    The LIST still shows only direct replies — count ≠ page.
    const got = (await app.inject({ method: 'GET', url: `${BASE}/posts/${post.id}` })).json().post;
    expect(got.comments).toBe(4); // okk karo + theek hai + sahi hai + depth three

    // 5) Every reply is a full post: single fetch + own like state.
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
    expect(top[0].repliesCount).toBe(0); // child gone from A's count
    // The post counts every reply in the thread, so deleting the nested one
    // drops it from 2 to 1.
    const gotPost = (await app.inject({ method: 'GET', url: `${BASE}/posts/${post.id}` })).json().post;
    expect(gotPost.comments).toBe(1);
  });
});

/**
 * Client 2026-08-16, issue 9: A posts; B replies to the post; C replies to B;
 * D replies to C. B's repliesCount must include BOTH C and D (the whole
 * subtree), and the post's total counts all three.
 */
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

      // B's reply carries the whole subtree: C + D = 2.
      const top = (await app.inject({ method: 'GET', url: `${BASE}/posts/${post.id}/replies` })).json().replies;
      expect(top).toHaveLength(1);
      expect(top[0].repliesCount).toBe(2);

      // C's reply (listed under B) counts D.
      const underB = (
        await app.inject({ method: 'GET', url: `${BASE}/posts/${post.id}/replies?parent=${rb.id}` })
      ).json().replies;
      expect(underB).toHaveLength(1);
      expect(underB[0].repliesCount).toBe(1);

      // The post total counts all three replies (unchanged behavior).
      const fresh = (await app.inject({ method: 'GET', url: `${BASE}/posts/${post.id}`, headers: a.auth })).json().post;
      expect(fresh.comments).toBe(3);
    } finally {
      await app.close();
    }
  });
});
