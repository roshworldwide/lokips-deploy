import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { getDb } from '../db.js';
import { currentUserId, requireUser } from '../auth/middleware.js';
import { NotFound, Forbidden, BadRequest } from '../lib/errors.js';
import { parseBody, parseParams, parseQuery, IdParam } from '../lib/validate.js';
import {
  createOrder,
  markFailed,
  markPaidAndFulfill,
  markRefunded,
  publicOrder,
  type OrderKind,
  type OrderRow,
} from '../lib/orders.js';
import { paymentProvider } from '../providers/payments.js';

const CreateOrderBody = z
  .object({
    kind: z.enum(['premium', 'ads']),
    ref: z.record(z.any()).default({}),
  })
  .strict();

/**
 * The three fields Razorpay Checkout hands to the browser's `handler` callback
 * on success. `razorpay_signature` is HMAC-SHA256("<order_id>|<payment_id>")
 * under the API key secret, so a client cannot forge it.
 */
const VerifyBody = z
  .object({
    orderId: z.string().min(1).max(128),
    razorpayOrderId: z.string().min(1).max(128),
    razorpayPaymentId: z.string().min(1).max(128),
    razorpaySignature: z.string().min(1).max(256),
  })
  .strict();

/** Checkout's `payment.failed` event, reported by the browser. */
const FailBody = z
  .object({
    orderId: z.string().min(1).max(128),
    reason: z.string().max(500).optional(),
    razorpayPaymentId: z.string().max(128).optional(),
  })
  .strict();

const ListQuery = z
  .object({ limit: z.coerce.number().int().min(1).max(100).default(50) })
  .strict();

const routes: FastifyPluginAsync = async (app) => {
  // Keep the raw JSON body so the webhook can verify the provider signature.
  // Encapsulated to this plugin (only /payments/* routes).
  app.addContentTypeParser('application/json', { parseAs: 'string' }, (req, body, done) => {
    (req as unknown as { rawBody?: string }).rawBody = body as string;
    try {
      done(null, body ? JSON.parse(body as string) : {});
    } catch (err) {
      done(err as Error, undefined);
    }
  });

  /**
   * What the client needs to decide whether to open Checkout at all. Clients
   * previously inferred "payments are live" from whether `razorpay.keyId` came
   * back non-null on an order, which means they could only find out AFTER
   * creating one.
   */
  app.get('/config', async () => {
    const provider = paymentProvider();
    return {
      provider: provider.name,
      /** false = the dev provider settles orders instantly, no Checkout needed. */
      live: provider.requiresConfirmation,
      currency: 'INR',
      checkoutScript: 'https://checkout.razorpay.com/v1/checkout.js',
    };
  });

  app.post('/orders', { preHandler: requireUser }, async (req, reply) => {
    const userId = currentUserId(req);
    const body = parseBody(req, CreateOrderBody);
    const { order, keyId } = await createOrder(userId, body.kind as OrderKind, body.ref);
    reply.code(201);
    return {
      order: publicOrder(order),
      // Client opens Razorpay Checkout with this when the order isn't already paid.
      razorpay:
        order.status === 'paid'
          ? null
          : { keyId, orderId: order.provider_order_id, amount: order.amount_inr * 100, currency: order.currency },
    };
  });

  /** The payer's own order history — billing/receipts surfaces. */
  app.get('/orders', { preHandler: requireUser }, async (req) => {
    const userId = currentUserId(req);
    const q = parseQuery(req, ListQuery);
    const rows = (await getDb()
      .prepare('SELECT * FROM orders WHERE user_id = ? ORDER BY created_at DESC LIMIT ?')
      .all(userId, q.limit)) as OrderRow[];
    return { orders: rows.map(publicOrder) };
  });

  app.get('/orders/:id', { preHandler: requireUser }, async (req) => {
    const userId = currentUserId(req);
    const { id } = parseParams(req, IdParam);
    const o = (await getDb().prepare('SELECT * FROM orders WHERE id = ?').get(id)) as OrderRow | undefined;
    if (!o) throw NotFound('order not found');
    if (o.user_id !== userId) throw Forbidden('not your order');
    return { order: publicOrder(o) };
  });

  /**
   * Settle an order from the browser's Checkout callback.
   *
   * This is the half of the Razorpay integration that was missing. Until now
   * fulfilment depended ENTIRELY on the webhook: the web client opened
   * Checkout, then polled `GET /orders/:id` for 90 seconds hoping a webhook
   * would land. If the webhook wasn't configured in the Razorpay dashboard,
   * couldn't reach the server, or was merely slow, the payer was charged and
   * got nothing — with no way to tell the difference from a failure.
   *
   * Trust chain, in order:
   *   1. the order is the caller's own, and matches the Razorpay order id;
   *   2. the signature verifies under the API key secret (a client cannot
   *      forge this — it is the whole point of the handshake);
   *   3. where the provider is reachable, the payment is read back and must be
   *      `captured`/`authorized` for the SAME order and the SAME amount. A
   *      provider we can't reach leaves this undetermined, and the signature
   *      alone carries the decision — the webhook remains the backstop.
   *
   * Idempotent, and safe to race the webhook (see `markPaidAndFulfill`).
   */
  app.post(
    '/verify',
    // Tighter than the global limit: this is the one route where a caller
    // submits a signature for the server to check, so it should never be a
    // high-rate oracle. A real payer calls it once per checkout.
    { preHandler: requireUser, config: { rateLimit: { max: 20, timeWindow: '1 minute' } } },
    async (req) => {
      const userId = currentUserId(req);
      const body = parseBody(req, VerifyBody);
      const db = getDb();

      const order = (await db.prepare('SELECT * FROM orders WHERE id = ?').get(body.orderId)) as OrderRow | undefined;
      if (!order) throw NotFound('order not found');
      if (order.user_id !== userId) throw Forbidden('not your order');
      if (order.provider_order_id !== body.razorpayOrderId) {
        throw BadRequest('this payment belongs to a different order');
      }
      // A refunded order must not be re-fulfilled by replaying an old callback.
      if (order.status === 'refunded') throw BadRequest('this order was refunded');
      if (order.status === 'paid') {
        await markPaidAndFulfill(order.id, body.razorpayPaymentId, true);
        const fresh = (await db.prepare('SELECT * FROM orders WHERE id = ?').get(order.id)) as OrderRow;
        return { ok: true, paid: true, alreadySettled: true, order: publicOrder(fresh) };
      }

      const provider = paymentProvider();
      if (!provider.verifyPaymentSignature(body.razorpayOrderId, body.razorpayPaymentId, body.razorpaySignature)) {
        // Deliberately not marking the order failed: a bad signature says
        // something about the CALLER, not about the payment, and the real
        // payment may still settle via the webhook.
        req.log.warn({ orderId: order.id, userId }, 'payment signature verification failed');
        throw BadRequest('payment signature verification failed');
      }

      // Second opinion from the provider where we can get one.
      const payment = await provider.fetchPayment(body.razorpayPaymentId);
      if (payment) {
        if (payment.orderId && payment.orderId !== body.razorpayOrderId) {
          throw BadRequest('this payment belongs to a different order');
        }
        if (payment.amount !== order.amount_inr * 100) {
          req.log.error(
            { orderId: order.id, expected: order.amount_inr * 100, actual: payment.amount },
            'payment amount does not match the order',
          );
          throw BadRequest('payment amount does not match the order');
        }
        if (payment.status === 'failed') {
          await markFailed(order.id, payment.errorDescription ?? 'payment failed');
          const fresh = (await db.prepare('SELECT * FROM orders WHERE id = ?').get(order.id)) as OrderRow;
          return { ok: true, paid: false, order: publicOrder(fresh) };
        }
        if (payment.status !== 'captured' && payment.status !== 'authorized') {
          // created/pending — the webhook will settle it. Leave the order alone.
          return { ok: true, paid: false, pending: true, order: publicOrder(order) };
        }
      }

      await markPaidAndFulfill(order.id, body.razorpayPaymentId, true);
      const fresh = (await db.prepare('SELECT * FROM orders WHERE id = ?').get(order.id)) as OrderRow;
      return { ok: true, paid: fresh.status === 'paid', order: publicOrder(fresh) };
    },
  );

  /**
   * The payer's Checkout reported `payment.failed`. Recording it turns an
   * indefinite "created" into a terminal state the client can explain, instead
   * of a 90-second poll that times out silently.
   *
   * Client-reported and therefore only trusted to move `created → failed` —
   * it can never contradict a payment the provider confirmed.
   */
  app.post('/failed', { preHandler: requireUser }, async (req) => {
    const userId = currentUserId(req);
    const body = parseBody(req, FailBody);
    const db = getDb();
    const order = (await db.prepare('SELECT * FROM orders WHERE id = ?').get(body.orderId)) as OrderRow | undefined;
    if (!order) throw NotFound('order not found');
    if (order.user_id !== userId) throw Forbidden('not your order');
    const changed = await markFailed(order.id, body.reason ?? 'Payment failed');
    const fresh = (await db.prepare('SELECT * FROM orders WHERE id = ?').get(order.id)) as OrderRow;
    return { ok: true, changed, order: publicOrder(fresh) };
  });

  // Razorpay webhook — signature-verified + idempotent. No auth (provider calls it).
  app.post('/webhook', async (req, reply) => {
    const provider = paymentProvider();
    const raw = (req as unknown as { rawBody?: string }).rawBody ?? JSON.stringify(req.body ?? {});
    const sig = req.headers['x-razorpay-signature'] as string | undefined;
    if (!provider.verifyWebhook(raw, sig)) {
      return reply.code(400).send({ error: 'BadRequest', message: 'invalid signature' });
    }
    const event = (req.body ?? {}) as {
      event?: string;
      id?: string;
      payload?: {
        payment?: { entity?: { id?: string; order_id?: string; error_description?: string | null } };
        order?: { entity?: { id?: string } };
        refund?: { entity?: { id?: string; payment_id?: string } };
      };
    };
    const eventId = (req.headers['x-razorpay-event-id'] as string | undefined) ?? event.id ?? null;
    const db = getDb();
    // Idempotency guard: a duplicate provider event id is rejected by the unique index.
    try {
      await db.prepare(
        'INSERT INTO payment_events (order_id, provider_event_id, kind, payload_json, created_at) VALUES (?, ?, ?, ?, ?)',
      ).run(null, eventId, event.event ?? null, JSON.stringify(event), Date.now());
    } catch {
      return { ok: true, duplicate: true };
    }

    const payment = event.payload?.payment?.entity;
    const providerOrderId = payment?.order_id ?? event.payload?.order?.entity?.id ?? null;
    const kind = event.event ?? '';

    /** Locate our order from either the Razorpay order id or a payment id. */
    const findOrder = async (): Promise<{ id: string } | undefined> => {
      if (providerOrderId) {
        const byOrder = (await db.prepare('SELECT id FROM orders WHERE provider_order_id = ?').get(providerOrderId)) as
          | { id: string }
          | undefined;
        if (byOrder) return byOrder;
      }
      // Refund events carry only the payment id.
      const paymentId = event.payload?.refund?.entity?.payment_id ?? payment?.id ?? null;
      if (!paymentId) return undefined;
      return (await db.prepare('SELECT id FROM orders WHERE provider_payment_id = ?').get(paymentId)) as
        | { id: string }
        | undefined;
    };

    const order = await findOrder();
    if (order) {
      if (kind === 'payment.captured' || kind === 'order.paid') {
        await markPaidAndFulfill(order.id, payment?.id ?? null);
      } else if (kind === 'payment.failed') {
        // Was never handled: a declined card left the order at `created`, so
        // the client polled to its 90s timeout with nothing to report.
        await markFailed(order.id, payment?.error_description ?? 'Payment failed');
      } else if (kind === 'refund.processed' || kind === 'refund.created') {
        await markRefunded(order.id);
      }
      if (eventId) {
        await db.prepare('UPDATE payment_events SET order_id = ? WHERE provider_event_id = ?').run(order.id, eventId);
      }
    }
    return { ok: true };
  });
};

export default routes;
