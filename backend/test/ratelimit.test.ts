import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { makeApp, signup } from './helpers.js';
import { rateLimitKey } from '../src/server.js';

const BASE = '/api/v1';

describe('rate limiting', () => {
  let app: FastifyInstance;
  beforeAll(async () => {
    app = await makeApp();
  });
  afterAll(async () => {
    await app.close();
  });

  // 127.0.0.1 is in the rate-limit allowlist, so drive these from a public IP.
  const IP = '203.0.113.10';

  it('rate-limit headers are present on a per-route limited endpoint', async () => {
    const u = await signup(app);
    const post = (await app.inject({ method: 'POST', url: `${BASE}/posts`, headers: u.auth, payload: { content: 'rl' } })).json().post;
    const r = await app.inject({ method: 'POST', url: `${BASE}/posts/${post.id}/impression`, headers: u.auth, remoteAddress: IP });
    expect(r.headers['x-ratelimit-limit']).toBeDefined();
    expect(r.headers['x-ratelimit-remaining']).toBeDefined();
  });

  it('login is rate-limited (10/min) — a later attempt returns 429', async () => {
    const u = await signup(app);
    let saw429 = false;
    for (let i = 0; i < 13; i++) {
      const r = await app.inject({ method: 'POST', url: `${BASE}/auth/login`, payload: { identifier: u.user.email, password: 'wrong' }, remoteAddress: '203.0.113.55' });
      if (r.statusCode === 429) { saw429 = true; break; }
    }
    expect(saw429).toBe(true);
  });

  // Off Fly (the EC2 stack) Fly-Client-IP is just a header the client sent.
  it('ignores a client-sent Fly-Client-IP off Fly, so rotating it buys no fresh bucket', async () => {
    let saw429 = false;
    for (let i = 0; i < 25 && !saw429; i++) {
      const r = await app.inject({
        method: 'GET',
        url: `${BASE}/auth/exists?identifier=nobody${i}`,
        remoteAddress: '203.0.113.77',
        headers: { 'fly-client-ip': `198.51.100.${i}` },
      });
      if (r.statusCode === 429) saw429 = true;
    }
    expect(saw429).toBe(true);
  });

  it('keys on Fly-Client-IP only where Fly stamps it', () => {
    const req = { headers: { 'fly-client-ip': '198.51.100.9' }, ip: '203.0.113.5' };
    expect(rateLimitKey(req, true)).toBe('198.51.100.9');
    expect(rateLimitKey(req, false)).toBe('203.0.113.5');
    expect(rateLimitKey({ headers: {}, ip: '203.0.113.5' }, true)).toBe('203.0.113.5');
  });

  // Loopback skips the per-IP layer, so only the per-account limit is in play.
  it('lets a burst of parallel wrong passwords use only the five tries', async () => {
    const u = await signup(app);
    const burst = await Promise.all(
      Array.from({ length: 20 }, () =>
        app.inject({ method: 'POST', url: `${BASE}/auth/login`, payload: { identifier: u.user.email, password: 'wrong-pass-1' } }),
      ),
    );
    const checked = burst.filter((r) => r.statusCode === 401).length;
    expect(checked).toBeLessThanOrEqual(5);
    expect(burst.filter((r) => r.statusCode === 429).length).toBeGreaterThanOrEqual(15);
    const right = await app.inject({ method: 'POST', url: `${BASE}/auth/login`, payload: { identifier: u.user.email, password: 'Lokips#Test7' } });
    expect(right.statusCode).toBe(429);
  });

  it('lets a burst of parallel reset-code guesses use only the ten tries', async () => {
    const u = await signup(app);
    await app.inject({ method: 'POST', url: `${BASE}/auth/password-reset/request`, payload: { identifier: u.user.email } });
    const burst = await Promise.all(
      Array.from({ length: 30 }, (_, i) =>
        app.inject({
          method: 'POST',
          url: `${BASE}/auth/password-reset/confirm-code`,
          payload: { identifier: u.user.email, code: String(100000 + i), password: 'New#Password9' },
        }),
      ),
    );
    expect(burst.filter((r) => r.statusCode === 400).length).toBeLessThanOrEqual(10);
    expect(burst.filter((r) => r.statusCode === 429).length).toBeGreaterThanOrEqual(20);
  });
});
