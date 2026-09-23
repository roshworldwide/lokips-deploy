import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { createHmac } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { makeApp, signup, type TestUser } from './helpers.js';

const BASE = '/api/v1';

/**
 * Live Razorpay credentials for the test process. These are fake — the point is
 * that the provider selects the Razorpay implementation and does real HMAC
 * arithmetic, so the signature checks are exercised for what they actually are
 * rather than short-circuited by the dev provider.
 */
const KEY_ID = 'rzp_test_fake_key_id';
const KEY_SECRET = 'rzp_test_fake_key_secret';
const WEBHOOK_SECRET = 'whsec_fake_webhook_secret';

/** How Razorpay signs the browser's Checkout callback. */
const checkoutSignature = (orderId: string, paymentId: string, secret = KEY_SECRET) =>
  createHmac('sha256', secret).update(`${orderId}|${paymentId}`).digest('hex');

/** How Razorpay signs a webhook body (a different secret — deliberately). */
const webhookSignature = (body: unknown, secret = WEBHOOK_SECRET) =>
  createHmac('sha256', secret).update(JSON.stringify(body)).digest('hex');

/**
 * Stand in for the Razorpay REST API. `createOrder` and `fetchPayment` are the
 * only two calls the provider makes, and both go through global `fetch`.
 */
let orderSeq = 0;
function stubRazorpayApi(payments: Record<string, unknown> = {}) {
  return vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: RequestInfo | URL) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    if (url.endsWith('/v1/orders')) {
      // Process-wide counter: Razorpay order ids are globally unique, and the
      // DB now enforces that (migration 030). A per-stub counter handed two
      // different orders the same id and the webhook settled the wrong one.
      orderSeq += 1;
      return new Response(JSON.stringify({ id: `order_stub${orderSeq}` }), { status: 200 });
    }
    const m = /\/v1\/payments\/([^/?]+)$/.exec(url);
    if (m) {
      const p = payments[m[1]];
      if (!p) return new Response('not found', { status: 404 });
      return new Response(JSON.stringify(p), { status: 200 });
    }
    return new Response('unexpected call: ' + url, { status: 500 });
  });
}

const createOrder = async (app: FastifyInstance, who: TestUser) => {
  const res = await app.inject({
    method: 'POST',
    url: `${BASE}/payments/orders`,
    headers: who.auth,
    payload: { kind: 'premium', ref: { tier: 'portfolio', plan: 'individual', period: 'monthly' } },
  });
  expect(res.statusCode).toBe(201);
  return res.json() as {
    order: { id: string; amountInr: number; status: string; providerOrderId: string };
    razorpay: { keyId: string; orderId: string; amount: number; currency: string } | null;
  };
};

const subscribed = async (app: FastifyInstance, who: TestUser) =>
  (await app.inject({ method: 'GET', url: `${BASE}/premium/me`, headers: who.auth })).json().tier !== 'free';

describe('razorpay payment gateway', () => {
  let app: FastifyInstance;
  /**
   * `env` is a module-level singleton and `paymentProvider()` memoises off it,
   * and vitest runs every file in ONE fork — so switching the gateway on here
   * leaks into every later file unless it is put back exactly as it was. The
   * previous values are captured rather than assumed.
   */
  let savedEnv: Record<string, unknown> = {};

  const restoreEnv = async () => {
    const { env } = await import('../src/env.js');
    Object.assign(env, savedEnv);
    const { resetPaymentProvider } = await import('../src/providers/payments.js');
    resetPaymentProvider();
  };

  beforeAll(async () => {
    const { env } = await import('../src/env.js');
    savedEnv = {
      PAYMENTS_ENABLED: env.PAYMENTS_ENABLED,
      RAZORPAY_KEY_ID: env.RAZORPAY_KEY_ID,
      RAZORPAY_KEY_SECRET: env.RAZORPAY_KEY_SECRET,
      RAZORPAY_WEBHOOK_SECRET: env.RAZORPAY_WEBHOOK_SECRET,
    };
    Object.assign(env, {
      PAYMENTS_ENABLED: true,
      RAZORPAY_KEY_ID: KEY_ID,
      RAZORPAY_KEY_SECRET: KEY_SECRET,
      RAZORPAY_WEBHOOK_SECRET: WEBHOOK_SECRET,
    });
    const { resetPaymentProvider, paymentProvider } = await import('../src/providers/payments.js');
    resetPaymentProvider();
    expect(paymentProvider().name).toBe('razorpay');
    app = await makeApp();
  });

  afterAll(async () => {
    vi.restoreAllMocks();
    // Restore BEFORE closing the app: if close() throws, the gateway must
    // still be switched back off or every later test file inherits it.
    try {
      await restoreEnv();
      const { paymentProvider } = await import('../src/providers/payments.js');
      expect(paymentProvider().name).toBe('dev');
    } finally {
      await app.close();
    }
  });

  it('advertises that payments are live', async () => {
    const res = await app.inject({ method: 'GET', url: `${BASE}/payments/config` });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ provider: 'razorpay', live: true, currency: 'INR' });
  });

  it('creates a real provider order and does NOT grant the entitlement yet', async () => {
    const fetchSpy = stubRazorpayApi();
    try {
      const u = await signup(app);
      const { order, razorpay } = await createOrder(app, u);
      expect(order.status).toBe('created');
      expect(order.providerOrderId).toMatch(/^order_stub/);
      expect(razorpay).toMatchObject({ keyId: KEY_ID, amount: order.amountInr * 100, currency: 'INR' });
      // The whole point: nothing is granted until money actually moves.
      expect(await subscribed(app, u)).toBe(false);
    } finally {
      fetchSpy.mockRestore();
    }
  });

  /**
   * The gap this endpoint closes: before it existed, fulfilment depended
   * entirely on the webhook, so a payer whose webhook was slow or unconfigured
   * was charged and got nothing.
   */
  it('settles the order from a signature-verified Checkout callback', async () => {
    const u = await signup(app);
    let created: Awaited<ReturnType<typeof createOrder>>;
    const s1 = stubRazorpayApi();
    try {
      created = await createOrder(app, u);
    } finally {
      s1.mockRestore();
    }
    const rzpOrderId = created.order.providerOrderId;
    const paymentId = 'pay_stub_ok';

    const s2 = stubRazorpayApi({
      [paymentId]: { id: paymentId, order_id: rzpOrderId, amount: created.order.amountInr * 100, currency: 'INR', status: 'captured' },
    });
    try {
      const res = await app.inject({
        method: 'POST',
        url: `${BASE}/payments/verify`,
        headers: u.auth,
        payload: {
          orderId: created.order.id,
          razorpayOrderId: rzpOrderId,
          razorpayPaymentId: paymentId,
          razorpaySignature: checkoutSignature(rzpOrderId, paymentId),
        },
      });
      expect(res.statusCode).toBe(200);
      expect(res.json().paid).toBe(true);
      expect(res.json().order.status).toBe('paid');
      expect(res.json().order.providerPaymentId).toBe(paymentId);
    } finally {
      s2.mockRestore();
    }

    expect(await subscribed(app, u)).toBe(true);
  });

  it('rejects a forged signature and grants nothing', async () => {
    const u = await signup(app);
    const s1 = stubRazorpayApi();
    let created: Awaited<ReturnType<typeof createOrder>>;
    try {
      created = await createOrder(app, u);
    } finally {
      s1.mockRestore();
    }

    const res = await app.inject({
      method: 'POST',
      url: `${BASE}/payments/verify`,
      headers: u.auth,
      payload: {
        orderId: created.order.id,
        razorpayOrderId: created.order.providerOrderId,
        razorpayPaymentId: 'pay_forged',
        // Signed with the wrong secret — exactly what an attacker can produce.
        razorpaySignature: checkoutSignature(created.order.providerOrderId, 'pay_forged', 'not-the-secret'),
      },
    });
    expect(res.statusCode).toBe(400);
    expect(await subscribed(app, u)).toBe(false);
  });

  it('refuses a payment whose amount does not match the order', async () => {
    const u = await signup(app);
    const s1 = stubRazorpayApi();
    let created: Awaited<ReturnType<typeof createOrder>>;
    try {
      created = await createOrder(app, u);
    } finally {
      s1.mockRestore();
    }
    const rzpOrderId = created.order.providerOrderId;
    const paymentId = 'pay_underpaid';

    const s2 = stubRazorpayApi({
      // Correctly signed, but only ₹1 actually captured.
      [paymentId]: { id: paymentId, order_id: rzpOrderId, amount: 100, currency: 'INR', status: 'captured' },
    });
    try {
      const res = await app.inject({
        method: 'POST',
        url: `${BASE}/payments/verify`,
        headers: u.auth,
        payload: {
          orderId: created.order.id,
          razorpayOrderId: rzpOrderId,
          razorpayPaymentId: paymentId,
          razorpaySignature: checkoutSignature(rzpOrderId, paymentId),
        },
      });
      expect(res.statusCode).toBe(400);
    } finally {
      s2.mockRestore();
    }
    expect(await subscribed(app, u)).toBe(false);
  });

  it("refuses to settle another user's order", async () => {
    const owner = await signup(app);
    const attacker = await signup(app);
    const s1 = stubRazorpayApi();
    let created: Awaited<ReturnType<typeof createOrder>>;
    try {
      created = await createOrder(app, owner);
    } finally {
      s1.mockRestore();
    }
    const res = await app.inject({
      method: 'POST',
      url: `${BASE}/payments/verify`,
      headers: attacker.auth,
      payload: {
        orderId: created.order.id,
        razorpayOrderId: created.order.providerOrderId,
        razorpayPaymentId: 'pay_x',
        razorpaySignature: checkoutSignature(created.order.providerOrderId, 'pay_x'),
      },
    });
    expect(res.statusCode).toBe(403);
  });

  it('settles from the webhook, and verify afterwards is idempotent (no double grant)', async () => {
    const u = await signup(app);
    const s1 = stubRazorpayApi();
    let created: Awaited<ReturnType<typeof createOrder>>;
    try {
      created = await createOrder(app, u);
    } finally {
      s1.mockRestore();
    }
    const rzpOrderId = created.order.providerOrderId;
    const paymentId = 'pay_webhook_first';

    const body = {
      event: 'payment.captured',
      payload: { payment: { entity: { id: paymentId, order_id: rzpOrderId } } },
    };
    const hook = await app.inject({
      method: 'POST',
      url: `${BASE}/payments/webhook`,
      headers: { 'x-razorpay-signature': webhookSignature(body), 'x-razorpay-event-id': 'evt_1', 'content-type': 'application/json' },
      payload: JSON.stringify(body),
    });
    expect(hook.statusCode).toBe(200);
    expect(await subscribed(app, u)).toBe(true);

    // A duplicate delivery is dropped by the event-id guard.
    const dup = await app.inject({
      method: 'POST',
      url: `${BASE}/payments/webhook`,
      headers: { 'x-razorpay-signature': webhookSignature(body), 'x-razorpay-event-id': 'evt_1', 'content-type': 'application/json' },
      payload: JSON.stringify(body),
    });
    expect(dup.json().duplicate).toBe(true);
    expect(await subscribed(app, u)).toBe(true);

    // And the browser's callback, arriving late, must not grant a second time.
    const s2 = stubRazorpayApi({
      [paymentId]: { id: paymentId, order_id: rzpOrderId, amount: created.order.amountInr * 100, status: 'captured' },
    });
    try {
      const res = await app.inject({
        method: 'POST',
        url: `${BASE}/payments/verify`,
        headers: u.auth,
        payload: {
          orderId: created.order.id,
          razorpayOrderId: rzpOrderId,
          razorpayPaymentId: paymentId,
          razorpaySignature: checkoutSignature(rzpOrderId, paymentId),
        },
      });
      expect(res.json()).toMatchObject({ paid: true, alreadySettled: true });
    } finally {
      s2.mockRestore();
    }
    expect(await subscribed(app, u)).toBe(true);
  });

  it('rejects a webhook with a bad signature', async () => {
    const body = { event: 'payment.captured', payload: {} };
    const res = await app.inject({
      method: 'POST',
      url: `${BASE}/payments/webhook`,
      headers: { 'x-razorpay-signature': webhookSignature(body, 'wrong-secret'), 'content-type': 'application/json' },
      payload: JSON.stringify(body),
    });
    expect(res.statusCode).toBe(400);
  });

  /**
   * `payment.failed` was never handled: a declined card left the order at
   * `created`, so the client polled to its 90-second timeout with nothing to
   * show the payer.
   */
  it('marks the order failed on payment.failed, with a reason the client can show', async () => {
    const u = await signup(app);
    const s1 = stubRazorpayApi();
    let created: Awaited<ReturnType<typeof createOrder>>;
    try {
      created = await createOrder(app, u);
    } finally {
      s1.mockRestore();
    }
    const body = {
      event: 'payment.failed',
      payload: {
        payment: {
          entity: { id: 'pay_dead', order_id: created.order.providerOrderId, error_description: 'Card declined by issuer' },
        },
      },
    };
    const res = await app.inject({
      method: 'POST',
      url: `${BASE}/payments/webhook`,
      headers: { 'x-razorpay-signature': webhookSignature(body), 'x-razorpay-event-id': 'evt_fail', 'content-type': 'application/json' },
      payload: JSON.stringify(body),
    });
    expect(res.statusCode).toBe(200);

    const o = (await app.inject({ method: 'GET', url: `${BASE}/payments/orders/${created.order.id}`, headers: u.auth })).json();
    expect(o.order.status).toBe('failed');
    expect(o.order.failureReason).toBe('Card declined by issuer');
    expect(await subscribed(app, u)).toBe(false);
  });

  it('lets the browser report a failure so the order does not hang in "created"', async () => {
    const u = await signup(app);
    const s1 = stubRazorpayApi();
    let created: Awaited<ReturnType<typeof createOrder>>;
    try {
      created = await createOrder(app, u);
    } finally {
      s1.mockRestore();
    }
    const res = await app.inject({
      method: 'POST',
      url: `${BASE}/payments/failed`,
      headers: u.auth,
      payload: { orderId: created.order.id, reason: 'Payment cancelled by user' },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().order.status).toBe('failed');
  });

  it('a late payment.failed never downgrades an already-paid order', async () => {
    const u = await signup(app);
    const s1 = stubRazorpayApi();
    let created: Awaited<ReturnType<typeof createOrder>>;
    try {
      created = await createOrder(app, u);
    } finally {
      s1.mockRestore();
    }
    const rzpOrderId = created.order.providerOrderId;
    const paid = { event: 'order.paid', payload: { payment: { entity: { id: 'pay_ok2', order_id: rzpOrderId } } } };
    await app.inject({
      method: 'POST',
      url: `${BASE}/payments/webhook`,
      headers: { 'x-razorpay-signature': webhookSignature(paid), 'x-razorpay-event-id': 'evt_ok2', 'content-type': 'application/json' },
      payload: JSON.stringify(paid),
    });

    const failed = {
      event: 'payment.failed',
      payload: { payment: { entity: { id: 'pay_bad2', order_id: rzpOrderId, error_description: 'late failure' } } },
    };
    await app.inject({
      method: 'POST',
      url: `${BASE}/payments/webhook`,
      headers: { 'x-razorpay-signature': webhookSignature(failed), 'x-razorpay-event-id': 'evt_bad2', 'content-type': 'application/json' },
      payload: JSON.stringify(failed),
    });

    const o = (await app.inject({ method: 'GET', url: `${BASE}/payments/orders/${created.order.id}`, headers: u.auth })).json();
    expect(o.order.status).toBe('paid');
  });

  it('records a refund against the order', async () => {
    const u = await signup(app);
    const s1 = stubRazorpayApi();
    let created: Awaited<ReturnType<typeof createOrder>>;
    try {
      created = await createOrder(app, u);
    } finally {
      s1.mockRestore();
    }
    const rzpOrderId = created.order.providerOrderId;
    const paid = { event: 'payment.captured', payload: { payment: { entity: { id: 'pay_ref', order_id: rzpOrderId } } } };
    await app.inject({
      method: 'POST',
      url: `${BASE}/payments/webhook`,
      headers: { 'x-razorpay-signature': webhookSignature(paid), 'x-razorpay-event-id': 'evt_ref1', 'content-type': 'application/json' },
      payload: JSON.stringify(paid),
    });

    // A refund event carries only the payment id — resolved via the id the
    // capture stored on the order.
    const refund = { event: 'refund.processed', payload: { refund: { entity: { id: 'rfnd_1', payment_id: 'pay_ref' } } } };
    const res = await app.inject({
      method: 'POST',
      url: `${BASE}/payments/webhook`,
      headers: { 'x-razorpay-signature': webhookSignature(refund), 'x-razorpay-event-id': 'evt_ref2', 'content-type': 'application/json' },
      payload: JSON.stringify(refund),
    });
    expect(res.statusCode).toBe(200);

    const o = (await app.inject({ method: 'GET', url: `${BASE}/payments/orders/${created.order.id}`, headers: u.auth })).json();
    expect(o.order.status).toBe('refunded');
    expect(o.order.refundedAt).toBeGreaterThan(0);

    // A replayed Checkout callback must not resurrect a refunded order.
    const s2 = stubRazorpayApi({ pay_ref: { id: 'pay_ref', order_id: rzpOrderId, amount: created.order.amountInr * 100, status: 'captured' } });
    try {
      const replay = await app.inject({
        method: 'POST',
        url: `${BASE}/payments/verify`,
        headers: u.auth,
        payload: {
          orderId: created.order.id,
          razorpayOrderId: rzpOrderId,
          razorpayPaymentId: 'pay_ref',
          razorpaySignature: checkoutSignature(rzpOrderId, 'pay_ref'),
        },
      });
      expect(replay.statusCode).toBe(400);
    } finally {
      s2.mockRestore();
    }
  });

  it('lists the payer’s own orders', async () => {
    const u = await signup(app);
    const s1 = stubRazorpayApi();
    try {
      await createOrder(app, u);
      await createOrder(app, u);
    } finally {
      s1.mockRestore();
    }
    const res = await app.inject({ method: 'GET', url: `${BASE}/payments/orders`, headers: u.auth });
    expect(res.statusCode).toBe(200);
    expect(res.json().orders).toHaveLength(2);
  });
});
