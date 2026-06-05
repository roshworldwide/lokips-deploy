import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { makeApp, signup } from './helpers.js';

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
});
