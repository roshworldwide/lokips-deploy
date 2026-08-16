import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { makeApp, signup, type TestUser } from './helpers.js';

/** Build a fake StoreKit 2 signed transaction (JWS shape; payload only is read). */
function fakeJws(payload: Record<string, unknown>): string {
  const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64url');
  return `${b64({ alg: 'ES256' })}.${b64(payload)}.${Buffer.from('sig').toString('base64url')}`;
}

const IN_A_MONTH = Date.now() + 30 * 24 * 3600 * 1000;

describe('POST /premium/apple — StoreKit subscription redemption', () => {
  let app: FastifyInstance;
  let user: TestUser;

  beforeAll(async () => {
    app = await makeApp();
    user = await signup(app);
  });

  afterAll(async () => {
    await app?.close();
  });

  const valid = (over: Record<string, unknown> = {}) =>
    fakeJws({
      bundleId: 'com.lokips.ios',
      productId: 'com.lokips.portfolio.monthly',
      originalTransactionId: 'txn_original_1',
      transactionId: 'txn_1',
      purchaseDate: Date.now(),
      expiresDate: IN_A_MONTH,
      type: 'Auto-Renewable Subscription',
      ...over,
    });

  it('grants the tier for a valid transaction and records the linkage', async () => {
    const res = await app.inject({
      method: 'POST', url: '/api/v1/premium/apple', headers: user.auth,
      payload: { signedTransaction: valid() },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ ok: true, tier: 'portfolio', period: 'monthly', renewsAt: IN_A_MONTH });

    const me = (await app.inject({ method: 'GET', url: '/api/v1/auth/me', headers: user.auth })).json().user;
    expect(me.subscriptionTier).toBe('portfolio');
  });

  it('is idempotent for the same account (Restore Purchases)', async () => {
    const res = await app.inject({
      method: 'POST', url: '/api/v1/premium/apple', headers: user.auth,
      payload: { signedTransaction: valid() },
    });
    expect(res.statusCode).toBe(200);
  });

  it('refuses a transaction already linked to another account', async () => {
    const other = await signup(app);
    const res = await app.inject({
      method: 'POST', url: '/api/v1/premium/apple', headers: other.auth,
      payload: { signedTransaction: valid() },
    });
    expect(res.statusCode).toBe(409);
  });

  it('rejects wrong bundle, unknown product, and expired subscriptions', async () => {
    for (const [over, why] of [
      [{ bundleId: 'com.evil.app' }, 'bundle'],
      [{ productId: 'com.lokips.unknown' }, 'product'],
      [{ expiresDate: Date.now() - 1000 }, 'expired'],
    ] as const) {
      const res = await app.inject({
        method: 'POST', url: '/api/v1/premium/apple', headers: user.auth,
        payload: { signedTransaction: valid({ ...over, originalTransactionId: `txn_${why}` }) },
      });
      expect(res.statusCode, why).toBe(400);
    }
  });

  it('upgrades to bureaucrat yearly with its own product id', async () => {
    const yearly = await signup(app);
    const res = await app.inject({
      method: 'POST', url: '/api/v1/premium/apple', headers: yearly.auth,
      payload: {
        signedTransaction: valid({
          productId: 'com.lokips.bureaucrat.yearly',
          originalTransactionId: 'txn_original_2',
          expiresDate: Date.now() + 365 * 24 * 3600 * 1000,
        }),
      },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().tier).toBe('bureaucrat');
    expect(res.json().period).toBe('yearly');
  });
});
