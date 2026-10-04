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

  it('signup does NOT create the account or a token — email-verify does', async () => {
    const email = `pend_${Date.now()}@x.com`;
    const username = `pnd${Date.now() % 100000}`;
    const res = await app.inject({
      method: 'POST',
      url: `${BASE}/auth/signup`,
      payload: { name: 'Pending', username, email, password: 'Lokips#Test7', interests: ['Technology'] },
    });
    expect(res.statusCode).toBe(201);
    const pending = res.json();
    expect(pending.pending).toBe(true);
    expect(pending.token).toBeUndefined();
    expect(pending.user).toBeUndefined();

    // The account does not exist yet, so the credentials cannot log in.
    const early = await app.inject({ method: 'POST', url: `${BASE}/auth/login`, payload: { identifier: email, password: 'Lokips#Test7' } });
    expect(early.statusCode).toBe(401);

    // Confirming the OTP creates the user and returns the token.
    const ok = await app.inject({
      method: 'POST',
      url: `${BASE}/auth/email-verify/confirm`,
      payload: { email, code: pending.devCode },
    });
    expect(ok.statusCode).toBe(200);
    expect(ok.json().token).toBeTruthy();
    expect(ok.json().user.emailVerified).toBe(true);
    expect(ok.json().user.username).toBe(username);
    expect(ok.json().user.interests).toContain('Technology');

    const login = await app.inject({ method: 'POST', url: `${BASE}/auth/login`, payload: { identifier: email, password: 'Lokips#Test7' } });
    expect(login.statusCode).toBe(200);
  });

  it('a pending signup does not hold its username — the first to verify gets it', async () => {
    const username = `race${Date.now() % 100000}`;
    const first = `r1_${Date.now()}@x.com`;
    const second = `r2_${Date.now()}@x.com`;
    const signupAs = (email: string, name = username) =>
      app.inject({ method: 'POST', url: `${BASE}/auth/signup`, payload: { name: 'X', username: name, email, password: 'Lokips#Test7' } });
    const confirm = (email: string, code: string) =>
      app.inject({ method: 'POST', url: `${BASE}/auth/email-verify/confirm`, payload: { email, code } });

    const a = await signupAs(first);
    expect(a.statusCode).toBe(201);
    // Not registered until an email is verified, so anyone may pick it.
    const b = await signupAs(second);
    expect(b.statusCode).toBe(201);

    const won = await confirm(second, b.json().devCode);
    expect(won.statusCode).toBe(200);
    expect(won.json().user.username).toBe(username);
    expect(won.json().user.email).toBe(second);

    // The slower signup learns the name is gone, in words that send it back to
    // the username step — and can carry on with another name.
    const lost = await confirm(first, a.json().devCode);
    expect(lost.statusCode).toBe(409);
    expect(lost.json().message).toMatch(/username/i);
    const retry = await signupAs(first, `${username}b`);
    expect(retry.statusCode).toBe(201);
    const ok = await confirm(first, retry.json().devCode);
    expect(ok.statusCode).toBe(200);
    expect(ok.json().user.username).toBe(`${username}b`);
  });

  it('a username owned by a REAL user stays taken', async () => {
    const u = await signup(app);
    const dup = await app.inject({
      method: 'POST',
      url: `${BASE}/auth/signup`,
      payload: { name: 'X', username: u.user.username, email: `dup_${Date.now()}@x.com`, password: 'Lokips#Test7' },
    });
    expect(dup.statusCode).toBe(409);
  });

  it('login works and /auth/me returns the user', async () => {
    const u = await signup(app, { email: `login_${Date.now()}@x.com`, username: `lg${Date.now() % 100000}` });
    const login = await app.inject({
      method: 'POST',
      url: `${BASE}/auth/login`,
      payload: { identifier: u.user.email, password: 'Lokips#Test7' },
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
    const login2 = await app.inject({ method: 'POST', url: `${BASE}/auth/login`, payload: { identifier: u.user.email, password: 'Lokips#Test7' } });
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
      payload: { identifier: email, password: 'Lokips#Test7' },
    });
    expect(login.statusCode).toBe(401);
  });
});
