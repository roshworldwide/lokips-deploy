import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { makeApp, signup } from './helpers.js';

const BASE = '/api/v1';

describe('tools: publish + collaboration + versions', () => {
  let app: FastifyInstance;
  beforeAll(async () => {
    app = await makeApp();
  });
  afterAll(async () => {
    await app.close();
  });

  it('publish/move/delete + ownerId visibility + collaboration + versions end-to-end', async () => {
    const owner = await signup(app);
    const collab = await signup(app);
    const json = (r: { json: () => unknown }) => r.json() as Record<string, unknown>;

    // Owner publishes a live tool
    const tool = (json(await app.inject({ method: 'POST', url: `${BASE}/tools`, headers: owner.auth, payload: { name: 'Widget', isPublished: true } })) as { tool: { id: string; isPublished: boolean } }).tool;
    expect(tool.isPublished).toBe(true);

    // Move to offline via updateTool
    const moved = (json(await app.inject({ method: 'PATCH', url: `${BASE}/tools/${tool.id}`, headers: owner.auth, payload: { isPublished: false } })) as { tool: { isPublished: boolean } }).tool;
    expect(moved.isPublished).toBe(false);
    // and back to live
    await app.inject({ method: 'PATCH', url: `${BASE}/tools/${tool.id}`, headers: owner.auth, payload: { isPublished: true } });

    // Collaborator requests collaboration
    const reqRes = json(await app.inject({ method: 'POST', url: `${BASE}/tools/${tool.id}/collaborate`, headers: collab.auth, payload: { message: 'let me help' } })) as { requestId: string };
    expect(reqRes.requestId).toBeTruthy();

    // Owner sees it under incoming
    let mine = json(await app.inject({ method: 'GET', url: `${BASE}/tools/collaborations/me`, headers: owner.auth })) as { incoming: { requestId: string; toolId: string }[]; collaboratorsByTool: Record<string, unknown[]> };
    expect(mine.incoming.some((r) => r.requestId === reqRes.requestId && r.toolId === tool.id)).toBe(true);

    // Owner accepts
    const acc = await app.inject({ method: 'POST', url: `${BASE}/tools/${tool.id}/collaborate/${reqRes.requestId}/accept`, headers: owner.auth });
    expect(acc.statusCode).toBe(200);

    // Now owner sees the collaborator (no longer pending)
    mine = json(await app.inject({ method: 'GET', url: `${BASE}/tools/collaborations/me`, headers: owner.auth })) as { incoming: unknown[]; collaboratorsByTool: Record<string, { userId: string }[]> };
    expect(mine.incoming.length).toBe(0);
    expect((mine.collaboratorsByTool[tool.id] ?? []).some((c) => c.userId === collab.user.id)).toBe(true);

    // Collaborator sees the tool under collaborating
    const theirs = json(await app.inject({ method: 'GET', url: `${BASE}/tools/collaborations/me`, headers: collab.auth })) as { collaborating: { id: string }[] };
    expect(theirs.collaborating.some((t) => t.id === tool.id)).toBe(true);

    // Collaborator uploads a version → pending
    const ver = (json(await app.inject({ method: 'POST', url: `${BASE}/tools/${tool.id}/versions`, headers: collab.auth, payload: { version: '1.1', notes: 'fix', fileUrl: 'https://x/v.zip' } })) as { version: { id: string; status: string } }).version;
    expect(ver.status).toBe('pending');

    // Owner sees it; collaborator only sees their own
    const ownerVers = json(await app.inject({ method: 'GET', url: `${BASE}/tools/${tool.id}/versions`, headers: owner.auth })) as { versions: { id: string }[] };
    expect(ownerVers.versions.some((v) => v.id === ver.id)).toBe(true);

    // Owner approves
    const appr = (json(await app.inject({ method: 'POST', url: `${BASE}/tools/${tool.id}/versions/${ver.id}/approve`, headers: owner.auth })) as { version: { status: string } }).version;
    expect(appr.status).toBe('approved');

    // Owner deletes the tool
    const del = await app.inject({ method: 'DELETE', url: `${BASE}/tools/${tool.id}`, headers: owner.auth });
    expect(del.statusCode).toBe(200);
    const gone = await app.inject({ method: 'GET', url: `${BASE}/tools/${tool.id}` });
    expect(gone.statusCode).toBe(404);
  });
});

/* 2026-07-29: some tool descriptions arrived with the body pasted twice. */
describe('dedupeText', () => {
  it('collapses a doubled body, repeated paragraphs, and leaves clean copy alone', async () => {
    const { dedupeText } = await import('../src/routes/tools.routes.js');
    const body = 'A'.repeat(60) + ' end of the description here.';
    expect(dedupeText(`${body}\n\n${body}`)).toBe(body);
    expect(dedupeText(body)).toBe(body);
    const p1 = 'First paragraph that is definitely longer than forty characters.';
    const p2 = 'Second paragraph that is also longer than forty characters here.';
    expect(dedupeText(`${p1}\n\n${p2}\n\n${p1}`)).toBe(`${p1}\n\n${p2}`);
    expect(dedupeText('short')).toBe('short');
  });
});

/* 2026-08-01: Web Network input is a 100-WORD limit (was an 80-char cap that
   rejected any real sentence), and project-file versions must actually work:
   owner uploads go live immediately, and local-disk "/uploads/…" fileUrls are
   accepted. */
describe('web network — 100-word queries + version uploads', () => {
  const BASE = '/api/v1';

  it('accepts a 100-word query and truncates beyond it instead of rejecting', async () => {
    const app = await makeApp();
    try {
      const u = await signup(app);
      const hundred = Array.from({ length: 100 }, (_, i) => `word${i}`).join(' ');
      const ok = await app.inject({ method: 'GET', url: `${BASE}/tools?q=${encodeURIComponent(hundred)}`, headers: u.auth });
      expect(ok.statusCode).toBe(200);
      // 120 words: still 200 — the handler truncates to 100 rather than 400ing.
      const overflow = Array.from({ length: 120 }, (_, i) => `word${i}`).join(' ');
      const trunc = await app.inject({ method: 'GET', url: `${BASE}/tools?q=${encodeURIComponent(overflow)}`, headers: u.auth });
      expect(trunc.statusCode).toBe(200);
    } finally {
      await app.close();
    }
  });

  it('versions are collaborator-only: owner approved instantly, anonymous/non-collab locked, accepted collab sees files', async () => {
    const app = await makeApp();
    try {
      const owner = await signup(app);
      const collab = await signup(app);
      const stranger = await signup(app);
      const tool = (
        await app.inject({
          method: 'POST', url: `${BASE}/tools`, headers: owner.auth,
          payload: { name: 'LibTest', tagline: 't', description: 'd', isPublished: true },
        })
      ).json().tool;

      // Owner upload with a LOCAL-DISK relative fileUrl → approved instantly.
      const ownerVersion = (
        await app.inject({
          method: 'POST', url: `${BASE}/tools/${tool.id}/versions`, headers: owner.auth,
          payload: { version: '1.0.0', notes: 'Project library: app.zip', fileUrl: '/uploads/abc123.zip' },
        })
      ).json().version;
      expect(ownerVersion.status).toBe('approved');

      // Code libraries are COLLABORATOR-ONLY (client 2026-08-04): anonymous
      // and unrelated signed-in users get a locked, file-free response.
      const anon = (await app.inject({ method: 'GET', url: `${BASE}/tools/${tool.id}/versions` })).json();
      expect(anon.versions).toHaveLength(0);
      expect(anon.locked).toBe(true);
      const strangerView = (
        await app.inject({ method: 'GET', url: `${BASE}/tools/${tool.id}/versions`, headers: stranger.auth })
      ).json();
      expect(strangerView.versions).toHaveLength(0);
      expect(strangerView.locked).toBe(true);

      // Accepted collaborator sees the approved files.
      const reqId = (
        await app.inject({ method: 'POST', url: `${BASE}/tools/${tool.id}/collaborate`, headers: collab.auth, payload: {} })
      ).json().requestId;
      await app.inject({ method: 'POST', url: `${BASE}/tools/${tool.id}/collaborate/${reqId}/accept`, headers: owner.auth });
      const collabView = (
        await app.inject({ method: 'GET', url: `${BASE}/tools/${tool.id}/versions`, headers: collab.auth })
      ).json();
      expect(collabView.versions).toHaveLength(1);
      expect(collabView.versions[0].fileUrl).toBe('/uploads/abc123.zip');
      expect(collabView.locked).toBeUndefined();
    } finally {
      await app.close();
    }
  });

  it('a scheduled post is stamped with its SCHEDULED time, not the moment of scheduling', async () => {
    const app = await makeApp();
    try {
      const u = await signup(app);
      const scheduledAt = Date.now() + 2 * 60 * 60 * 1000; // “4:00 PM”, two hours out
      const created = (
        await app.inject({
          method: 'POST', url: `${BASE}/posts`, headers: u.auth,
          payload: { content: 'see you at four', scheduledAt },
        })
      ).json().post;
      // The timestamp the audience will read is the scheduled instant.
      expect(created.createdAt).toBe(scheduledAt);
      // Not live yet: the public feed must not show it before its time.
      const feed = (await app.inject({ method: 'GET', url: `${BASE}/feed`, headers: u.auth })).json().posts;
      expect(feed.some((p: { id: string }) => p.id === created.id)).toBe(false);
    } finally {
      await app.close();
    }
  });
});
