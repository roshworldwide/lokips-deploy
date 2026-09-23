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
