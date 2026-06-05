import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { makeApp, signup } from './helpers.js';

const BASE = '/api/v1';

describe('email + phone verification (OTP)', () => {
  let app: FastifyInstance;
  beforeAll(async () => {
    app = await makeApp();
  });
  afterAll(async () => {
    await app.close();
  });

  it('email verify: request returns devCode (non-prod) and confirm marks verified', async () => {
    const u = await signup(app);
    const req = await app.inject({ method: 'POST', url: `${BASE}/auth/email-verify/request`, payload: { email: u.user.email } });
    const code = req.json().devCode as string;
    expect(code).toMatch(/^\d{6}$/);
    const bad = await app.inject({ method: 'POST', url: `${BASE}/auth/email-verify/confirm`, payload: { email: u.user.email, code: '111111' } });
    expect(bad.statusCode).toBe(400);
    const ok = await app.inject({ method: 'POST', url: `${BASE}/auth/email-verify/confirm`, payload: { email: u.user.email, code } });
    expect(ok.statusCode).toBe(200);
    const me = (await app.inject({ method: 'GET', url: `${BASE}/auth/me`, headers: u.auth })).json().user;
    expect(me.emailVerified).toBe(true);
  });

  it('phone verify: request + confirm sets phone + phoneVerified', async () => {
    const u = await signup(app);
    const req = await app.inject({ method: 'POST', url: `${BASE}/auth/phone-verify/request`, headers: u.auth, payload: { phone: '+919812345670' } });
    const code = req.json().devCode as string;
    expect(code).toMatch(/^\d{6}$/);
    const ok = await app.inject({ method: 'POST', url: `${BASE}/auth/phone-verify/confirm`, headers: u.auth, payload: { phone: '+919812345670', code } });
    expect(ok.statusCode).toBe(200);
    expect(ok.json().user.phoneVerified).toBe(true);
  });

  it('phone verify rejects a number already verified by another user', async () => {
    const phone = '+919800000001';
    const a = await signup(app);
    const ra = await app.inject({ method: 'POST', url: `${BASE}/auth/phone-verify/request`, headers: a.auth, payload: { phone } });
    await app.inject({ method: 'POST', url: `${BASE}/auth/phone-verify/confirm`, headers: a.auth, payload: { phone, code: ra.json().devCode } });
    const b = await signup(app);
    const rb = await app.inject({ method: 'POST', url: `${BASE}/auth/phone-verify/request`, headers: b.auth, payload: { phone } });
    expect(rb.statusCode).toBe(409);
  });

  it('the dev fixed OTP (000000) is accepted in non-production', async () => {
    const u = await signup(app);
    await app.inject({ method: 'POST', url: `${BASE}/auth/phone-verify/request`, headers: u.auth, payload: { phone: '+919700000002' } });
    const ok = await app.inject({ method: 'POST', url: `${BASE}/auth/phone-verify/confirm`, headers: u.auth, payload: { phone: '+919700000002', code: '000000' } });
    expect(ok.statusCode).toBe(200);
  });
});
