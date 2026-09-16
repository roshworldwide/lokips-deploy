import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { makeApp, signup } from './helpers.js';

const BASE = '/api/v1';

describe('payments + entitlements (dev provider auto-settles)', () => {
  let app: FastifyInstance;
  beforeAll(async () => {
    app = await makeApp();
  });
  afterAll(async () => {
    await app.close();
  });

  it('premium subscribe creates a paid order and grants the tier', async () => {
    const u = await signup(app);
    expect((await app.inject({ method: 'GET', url: `${BASE}/premium/me`, headers: u.auth })).json().tier).toBe('free');
    const sub = (
      await app.inject({ method: 'POST', url: `${BASE}/premium/subscribe`, headers: u.auth, payload: { tier: 'portfolio', period: 'monthly' } })
    ).json();
    expect(sub.order.amountInr).toBe(499);
    expect(sub.order.status).toBe('paid');
    expect((await app.inject({ method: 'GET', url: `${BASE}/premium/me`, headers: u.auth })).json().tier).toBe('portfolio');
  });

  /**
   * Work was retired on 12 Sep 2026, and hot job posts / hot applications went
   * with it. Nothing may be able to buy a job credit any more — not the old
   * dedicated endpoints, and not `POST /payments/orders` with the old kind.
   */
  it('the retired job-credit purchase paths are gone', async () => {
    const u = await signup(app);
    for (const url of [`${BASE}/me/job-credits`, `${BASE}/jobs`]) {
      expect((await app.inject({ method: 'GET', url, headers: u.auth })).statusCode).toBe(404);
    }
    expect(
      (await app.inject({ method: 'POST', url: `${BASE}/me/job-credits/buy`, headers: u.auth, payload: { kind: 'hot_job', quantity: 2 } })).statusCode,
    ).toBe(404);
    // The generic order endpoint must reject the kind outright, not price it.
    const viaOrders = await app.inject({
      method: 'POST',
      url: `${BASE}/payments/orders`,
      headers: u.auth,
      payload: { kind: 'job_credits', ref: { creditKind: 'hot_job', quantity: 1 } },
    });
    expect(viaOrders.statusCode).toBe(400);
  });

  it('client-supplied amount is ignored — server prices the order', async () => {
    const u = await signup(app);
    const r = (
      await app.inject({ method: 'POST', url: `${BASE}/payments/orders`, headers: u.auth, payload: { kind: 'premium', ref: { tier: 'portfolio', plan: 'individual', period: 'monthly', amountInr: 1 } } })
    ).json();
    expect(r.order.amountInr).toBe(499);
  });

  it('ads campaigns are created draft and only activate via a paid order', async () => {
    const u = await signup(app);
    const camp = (await app.inject({ method: 'POST', url: `${BASE}/ads/campaigns`, headers: u.auth, payload: { type: 'social_feed', amount: 1500, durationDays: 7 } })).json().campaign;
    expect(camp.status).toBe('draft');
    // PATCH to active is blocked
    const patch = await app.inject({ method: 'PATCH', url: `${BASE}/ads/campaigns/${camp.id}`, headers: u.auth, payload: { status: 'active' } });
    expect(patch.statusCode).toBe(403);
    // paying activates it
    await app.inject({ method: 'POST', url: `${BASE}/payments/orders`, headers: u.auth, payload: { kind: 'ads', ref: { campaignId: camp.id } } });
    const after = (await app.inject({ method: 'GET', url: `${BASE}/ads/campaigns`, headers: u.auth })).json().campaigns.find((c: { id: string }) => c.id === camp.id);
    expect(after.status).toBe('active');
  });

  it('GET /payments/orders/:id returns the order; cross-user access is forbidden', async () => {
    const u = await signup(app);
    const r = (await app.inject({ method: 'POST', url: `${BASE}/payments/orders`, headers: u.auth, payload: { kind: 'premium', ref: { tier: 'portfolio', plan: 'individual', period: 'monthly' } } })).json();
    const get = await app.inject({ method: 'GET', url: `${BASE}/payments/orders/${r.order.id}`, headers: u.auth });
    expect(get.statusCode).toBe(200);
    expect(get.json().order.status).toBe('paid');
    const other = await signup(app);
    const cross = await app.inject({ method: 'GET', url: `${BASE}/payments/orders/${r.order.id}`, headers: other.auth });
    expect(cross.statusCode).toBe(403);
  });
});
