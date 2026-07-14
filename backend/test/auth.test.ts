import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { makeApp, signup } from './helpers.js';

const BASE = '/api/v1';

describe('auth + sessions', () => {
  let app: FastifyInstance;
  beforeAll(async () => {
    app = await makeApp();
  });
  afterAll(async () => {
    await app.close();
  });

  it('signup creates an UNVERIFIED user and returns a token', async () => {
    const u = await signup(app);
    expect(u.token).toBeTruthy();
    expect(u.user.emailVerified).toBe(false);
  });

  it('login works and /auth/me returns the user', async () => {
    const u = await signup(app, { email: `login_${Date.now()}@x.com`, username: `lg${Date.now() % 100000}` });
    const login = await app.inject({
      method: 'POST',
      url: `${BASE}/auth/login`,
      payload: { identifier: u.user.email, password: 'password123' },
    });
    expect(login.statusCode).toBe(200);
    const me = await app.inject({ method: 'GET', url: `${BASE}/auth/me`, headers: { authorization: `Bearer ${login.json().token}` } });
    expect(me.statusCode).toBe(200);
    expect(me.json().user.id).toBe(u.user.id);
  });

  it('rejects bad credentials', async () => {
    const u = await signup(app);
    const r = await app.inject({ method: 'POST', url: `${BASE}/auth/login`, payload: { identifier: u.user.email, password: 'wrong' } });
    expect(r.statusCode).toBe(401);
  });

  it('logout REVOKES the session — the captured token stops working', async () => {
    const u = await signup(app);
    expect((await app.inject({ method: 'GET', url: `${BASE}/auth/me`, headers: u.auth })).statusCode).toBe(200);
    const lo = await app.inject({ method: 'POST', url: `${BASE}/auth/logout`, headers: u.auth });
    expect(lo.statusCode).toBe(200);
    const after = await app.inject({ method: 'GET', url: `${BASE}/auth/me`, headers: u.auth });
    expect(after.statusCode).toBe(401);
  });

  it('logout-all revokes every session for the user', async () => {
    const u = await signup(app);
    // a second session for the same account
    const login2 = await app.inject({ method: 'POST', url: `${BASE}/auth/login`, payload: { identifier: u.user.email, password: 'password123' } });
    const auth2 = { authorization: `Bearer ${login2.json().token}` };
    await app.inject({ method: 'POST', url: `${BASE}/auth/logout-all`, headers: u.auth });
    expect((await app.inject({ method: 'GET', url: `${BASE}/auth/me`, headers: u.auth })).statusCode).toBe(401);
    expect((await app.inject({ method: 'GET', url: `${BASE}/auth/me`, headers: auth2 })).statusCode).toBe(401);
  });

  it('a token with no sid (none issued) is rejected', async () => {
    const bad = app.jwt.sign({ sub: 'usr_x', username: 'nobody' } as never);
    const r = await app.inject({ method: 'GET', url: `${BASE}/auth/me`, headers: { authorization: `Bearer ${bad}` } });
    expect(r.statusCode).toBe(401);
  });

  it('banking: full account number is never returned; PAN is masked', async () => {
    const u = await signup(app);
    await app.inject({
      method: 'POST',
      url: `${BASE}/payouts/banking`,
      headers: u.auth,
      payload: { holderName: 'Acme', accountNumber: '123456789012', ifsc: 'HDFC0001234', bankName: 'HDFC', pan: 'ABCDE1234F' },
    });
    const b = (await app.inject({ method: 'GET', url: `${BASE}/payouts/banking`, headers: u.auth })).json().banking;
    expect(b.accountLast4).toBe('9012');
    expect(String(b.accountNumber)).not.toContain('123456789012');
    expect(b.pan).not.toBe('ABCDE1234F');
    expect(String(b.pan)).toMatch(/•/);
  });

  it('POST /users/me/verify is blocked for the free tier', async () => {
    const u = await signup(app);
    const r = await app.inject({ method: 'POST', url: `${BASE}/users/me/verify`, headers: u.auth });
    expect(r.statusCode).toBe(403);
  });

  it('DELETE /users/me soft-deletes: sessions revoked + cannot log back in', async () => {
    const email = `del_${Date.now()}@x.com`;
    const username = `del${Date.now() % 100000}`;
    const u = await signup(app, { email, username });
    expect((await app.inject({ method: 'GET', url: `${BASE}/auth/me`, headers: u.auth })).statusCode).toBe(200);

    const del = await app.inject({ method: 'DELETE', url: `${BASE}/users/me`, headers: u.auth });
    expect(del.statusCode).toBe(204);

    // The captured token is dead (all sessions revoked).
    expect((await app.inject({ method: 'GET', url: `${BASE}/auth/me`, headers: u.auth })).statusCode).toBe(401);

    // Original credentials can no longer log in.
    const login = await app.inject({
      method: 'POST',
      url: `${BASE}/auth/login`,
      payload: { identifier: email, password: 'password123' },
    });
    expect(login.statusCode).toBe(401);
  });
});
