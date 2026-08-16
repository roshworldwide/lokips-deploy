import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { makeApp, signup, type TestUser } from './helpers.js';

/**
 * Client 2026-08-18, issue 4: thread posting. Continuations were rendered as
 * standalone feed posts and NOTHING ever served the thread back, so the
 * x.com-style thread view was impossible on every client.
 */
describe('thread posting — head-only feeds + GET /posts/:id/thread', () => {
  let app: FastifyInstance;
  let author: TestUser;
  let headId: string;
  let contIds: string[] = [];

  beforeAll(async () => {
    app = await makeApp();
    author = await signup(app);

    // Post exactly the way the mobile clients do: head first (no threadId),
    // then continuations with threadId = head.id and parentId chaining.
    const head = (
      await app.inject({
        method: 'POST', url: '/api/v1/posts', headers: author.auth,
        payload: { content: 'thread head 1/3', isThreadHead: true },
      })
    ).json().post;
    headId = head.id;
    let parentId = headId;
    for (const content of ['thread middle 2/3', 'thread tail 3/3']) {
      const p = (
        await app.inject({
          method: 'POST', url: '/api/v1/posts', headers: author.auth,
          payload: { content, threadId: headId, parentId, isThreadHead: false },
        })
      ).json().post;
      contIds.push(p.id);
      parentId = p.id;
    }
  });

  afterAll(async () => {
    await app?.close();
  });

  it('the feed shows only the head, never the continuations', async () => {
    const reader = await signup(app);
    const feed = (await app.inject({ method: 'GET', url: '/api/v1/feed?limit=50', headers: reader.auth })).json().posts;
    const ids = feed.map((p: { id: string }) => p.id);
    expect(ids).toContain(headId);
    for (const c of contIds) expect(ids).not.toContain(c);
  });

  it('GET /posts/:id/thread returns the whole thread in order, from any member', async () => {
    for (const entry of [headId, contIds[1]]) {
      const res = await app.inject({ method: 'GET', url: `/api/v1/posts/${entry}/thread`, headers: author.auth });
      expect(res.statusCode).toBe(200);
      const posts = res.json().posts;
      expect(posts.map((p: { id: string }) => p.id)).toEqual([headId, ...contIds]);
      expect(posts[0].isThreadHead).toBe(true);
      expect(posts[2].threadId).toBe(headId);
    }
  });

  it('a plain post has an empty thread', async () => {
    const solo = (
      await app.inject({ method: 'POST', url: '/api/v1/posts', headers: author.auth, payload: { content: 'no thread' } })
    ).json().post;
    const res = await app.inject({ method: 'GET', url: `/api/v1/posts/${solo.id}/thread`, headers: author.auth });
    expect(res.json().posts).toEqual([]);
  });
});

/** Client 2026-08-18, issue 7: the requester must hear about an acceptance. */
describe('collaboration accept notifies the requester', () => {
  it('creates a collaboration_accepted notification', async () => {
    const app = await makeApp();
    try {
      const owner = await signup(app);
      const requester = await signup(app);
      const tool = (
        await app.inject({
          method: 'POST', url: '/api/v1/tools', headers: owner.auth,
          payload: { name: `Collab Tool ${Date.now()}`, description: 'test tool', category: 'Code Assistant' },
        })
      ).json().tool;

      const reqRes = await app.inject({
        method: 'POST', url: `/api/v1/tools/${tool.id}/collaborate`, headers: requester.auth,
        payload: { message: 'let me in' },
      });
      const requestId = reqRes.json().requestId;
      expect(requestId).toBeTruthy();

      const acc = await app.inject({
        method: 'POST', url: `/api/v1/tools/${tool.id}/collaborate/${requestId}/accept`, headers: owner.auth,
      });
      expect(acc.statusCode).toBe(200);

      const notifs = (
        await app.inject({ method: 'GET', url: '/api/v1/notifications', headers: requester.auth })
      ).json().notifications;
      const hit = notifs.find((n: { type: string }) => n.type === 'collaboration_accepted');
      expect(hit).toBeTruthy();
      expect(hit.toolId).toBe(tool.id);
      expect(hit.payload.toolName).toBe(tool.name);

      // And "Request Sent" persistence (issue 7 part 1): the tool now reports
      // accepted status to the requester on a fresh read.
      const fresh = (
        await app.inject({ method: 'GET', url: `/api/v1/tools/${tool.id}`, headers: requester.auth })
      ).json().tool;
      expect(fresh.myCollaborationStatus).toBe('accepted');
    } finally {
      await app.close();
    }
  });
});
