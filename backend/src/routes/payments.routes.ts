import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { getDb } from '../db.js';
import { currentUserId, requireUser } from '../auth/middleware.js';
import { NotFound, Forbidden } from '../lib/errors.js';
import { parseBody, parseParams, IdParam } from '../lib/validate.js';
import { createOrder, markPaidAndFulfill, publicOrder, type OrderKind, type OrderRow } from '../lib/orders.js';
import { paymentProvider } from '../providers/payments.js';

const CreateOrderBody = z
  .object({
    kind: z.enum(['premium', 'job_credits', 'ads']),
    ref: z.record(z.any()).default({}),
  })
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

  app.get('/orders/:id', { preHandler: requireUser }, async (req) => {
    const userId = currentUserId(req);
    const { id } = parseParams(req, IdParam);
    const o = (await getDb().prepare('SELECT * FROM orders WHERE id = ?').get(id)) as OrderRow | undefined;
    if (!o) throw NotFound('order not found');
    if (o.user_id !== userId) throw Forbidden('not your order');
    return { order: publicOrder(o) };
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
      payload?: { payment?: { entity?: { order_id?: string } }; order?: { entity?: { id?: string } } };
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

    const providerOrderId =
      event.payload?.payment?.entity?.order_id ?? event.payload?.order?.entity?.id ?? null;
    const isPaid = event.event === 'payment.captured' || event.event === 'order.paid';
    if (providerOrderId && isPaid) {
      const order = (await db.prepare('SELECT id FROM orders WHERE provider_order_id = ?').get(providerOrderId)) as
        | { id: string }
        | undefined;
      if (order) {
        await markPaidAndFulfill(order.id);
        if (eventId) await db.prepare('UPDATE payment_events SET order_id = ? WHERE provider_event_id = ?').run(order.id, eventId);
      }
    }
    return { ok: true };
  });
};

export default routes;
