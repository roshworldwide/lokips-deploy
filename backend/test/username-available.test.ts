import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { makeApp, signup } from './helpers.js';

const BASE = '/api/v1';

/**
 * A1 (2026-10-05): the signup form's live username check. Exact and
 * case-insensitive against registered accounts only — a pending signup never
 * reserves its name (migration 051), so the answer here is exactly what
 * `POST /auth/signup` will decide.
 */
describe('GET /auth/username-available', () => {
  let app: FastifyInstance;
  beforeAll(async () => {
    app = await makeApp();
  });
  afterAll(async () => {
    await app.close();
  });

  const check = (username?: string) =>
    app.inject({
      method: 'GET',
      url: `${BASE}/auth/username-available${username === undefined ? '' : `?username=${encodeURIComponent(username)}`}`,
    });

  it('says taken for a registered username, case-insensitively and exactly', async () => {
    const u = await signup(app);
    const name = u.user.username;
    for (const variant of [name, name.toUpperCase(), ` ${name} `]) {
      const res = await check(variant);
      expect(res.statusCode).toBe(200);
      expect(res.json()).toEqual({ available: false, reason: 'taken' });
    }
    // Exact, not "contains": a longer name built on it is still free.
    expect((await check(`${name}x`)).json()).toEqual({ available: true, reason: null });
  });

  it('says available for an unused name', async () => {
    expect((await check(`free${Date.now().toString(36)}`)).json()).toEqual({ available: true, reason: null });
  });

  it("says invalid for anything signup's format rule rejects", async () => {
    // Over-long values too (201 chars used to hit the query schema's max and
    // 400, which a form can only show as "couldn't check").
    for (const bad of ['', 'ab', '1abc', 'has space', 'dash-ed', 'a'.repeat(21), '@handle', 'émile', 'a'.repeat(201), 'a'.repeat(5000)]) {
      const res = await check(bad);
      expect(res.statusCode).toBe(200);
      expect(res.json()).toEqual({ available: false, reason: 'invalid' });
    }
    expect((await check()).json()).toEqual({ available: false, reason: 'invalid' });
  });

  it('a pending (unverified) signup does not reserve its name', async () => {
    const username = `pend${Date.now().toString(36)}`;
    const res = await app.inject({
      method: 'POST',
      url: `${BASE}/auth/signup`,
      payload: { name: 'Pending', username, email: `${username}@example.com`, password: 'Lokips#Test7' },
    });
    expect(res.statusCode).toBe(201);
    expect((await check(username)).json()).toEqual({ available: true, reason: null });

    // Once that signup verifies its email, the name is taken.
    const confirmed = await app.inject({
      method: 'POST',
      url: `${BASE}/auth/email-verify/confirm`,
      payload: { email: `${username}@example.com`, code: res.json().devCode },
    });
    expect(confirmed.statusCode).toBe(200);
    expect((await check(username)).json()).toEqual({ available: false, reason: 'taken' });
  });

  it('rejects unknown query parameters like every other strict schema', async () => {
    const res = await app.inject({ method: 'GET', url: `${BASE}/auth/username-available?username=abc&x=1` });
    expect(res.statusCode).toBe(400);
  });
});
