import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { makeApp, signup } from './helpers.js';

const BASE = '/api/v1';

describe('private accounts + follow requests', () => {
  let app: FastifyInstance;
  beforeAll(async () => { app = await makeApp(); });
  afterAll(async () => { await app.close(); });

  it('following a private account creates a pending request, not a follow', async () => {
    const owner = await signup(app);
    const fan = await signup(app);
    // owner goes private
    await app.inject({ method: 'PATCH', url: `${BASE}/users/me`, headers: owner.auth, payload: { isPrivate: true } });

    const follow = await app.inject({ method: 'POST', url: `${BASE}/follows/${owner.user.id}`, headers: fan.auth });
    expect(follow.statusCode).toBe(201);
    expect(follow.json().pending).toBe(true);
    expect(follow.json().isFollowing).toBe(false);

    // owner is NOT yet followed (counts unaffected)
    const me = await app.inject({ method: 'GET', url: `${BASE}/auth/me`, headers: owner.auth });
    expect(me.json().user.followers).toBe(0);

    // owner sees the pending request
    const reqs = await app.inject({ method: 'GET', url: `${BASE}/follows/requests`, headers: owner.auth });
    expect(reqs.json().requests.some((r: { id: string }) => r.id === fan.user.id)).toBe(true);
  });

  it('accepting a request turns it into a real follow; declining removes it', async () => {
    const owner = await signup(app);
    const a = await signup(app);
    const b = await signup(app);
    await app.inject({ method: 'PATCH', url: `${BASE}/users/me`, headers: owner.auth, payload: { isPrivate: true } });
    await app.inject({ method: 'POST', url: `${BASE}/follows/${owner.user.id}`, headers: a.auth });
    await app.inject({ method: 'POST', url: `${BASE}/follows/${owner.user.id}`, headers: b.auth });

    // accept A
    const acc = await app.inject({ method: 'POST', url: `${BASE}/follows/${a.user.id}/accept`, headers: owner.auth });
    expect(acc.statusCode).toBe(200);
    // decline B
    await app.inject({ method: 'POST', url: `${BASE}/follows/${b.user.id}/decline`, headers: owner.auth });

    const me = await app.inject({ method: 'GET', url: `${BASE}/auth/me`, headers: owner.auth });
    expect(me.json().user.followers).toBe(1); // only A

    const reqs = await app.inject({ method: 'GET', url: `${BASE}/follows/requests`, headers: owner.auth });
    expect(reqs.json().requests.length).toBe(0); // both resolved
  });

  it('public accounts still follow instantly', async () => {
    const target = await signup(app);
    const fan = await signup(app);
    const follow = await app.inject({ method: 'POST', url: `${BASE}/follows/${target.user.id}`, headers: fan.auth });
    expect(follow.json().isFollowing).toBe(true);
    expect(follow.json().pending).toBe(false);
  });
});
