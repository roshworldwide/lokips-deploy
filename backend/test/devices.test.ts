import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { makeApp, signup } from './helpers.js';

const BASE = '/api/v1';

// Regression guard: /devices/register used better-sqlite3 named params (@userId…),
// which the Postgres wrapper doesn't translate — it must use positional placeholders.
describe('devices: push-token registration', () => {
  let app: FastifyInstance;
  beforeAll(async () => {
    app = await makeApp();
  });
  afterAll(async () => {
    await app.close();
  });

  const token = 'a'.repeat(64);

  it('registers a device token (positional bind reaches Postgres)', async () => {
    const u = await signup(app);
    const res = await app.inject({
      method: 'POST',
      url: `${BASE}/devices/register`,
      headers: u.auth,
      payload: { apnsToken: token, platform: 'ios' },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().ok).toBe(true);
  });

  it('re-registering the same token upserts (ON CONFLICT apns_token) without error', async () => {
    const u = await signup(app);
    const again = await app.inject({
      method: 'POST',
      url: `${BASE}/devices/register`,
      headers: u.auth,
      payload: { apnsToken: token, platform: 'android' },
    });
    expect(again.statusCode).toBe(200);

    const unreg = await app.inject({
      method: 'POST',
      url: `${BASE}/devices/unregister`,
      headers: u.auth,
      payload: { apnsToken: token },
    });
    expect(unreg.statusCode).toBe(200);
  });
});
