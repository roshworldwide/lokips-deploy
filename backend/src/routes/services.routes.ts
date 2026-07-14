import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { getDb } from '../db.js';
import { currentUserId, requireUser } from '../auth/middleware.js';
import { BadRequest, Forbidden, NotFound } from '../lib/errors.js';
import { parseBody, parseParams, IdParam } from '../lib/validate.js';
import { makeId } from '../lib/paginate.js';
import { createOrder, publicOrder, SERVICE_PRICES } from '../lib/orders.js';

const BookingBody = z
  .object({
    serviceId: z.string().min(1).max(40),
    form: z.record(z.any()).default({}),
  })
  .strict();

type BookingRow = {
  id: string;
  user_id: string;
  service_id: string;
  form_json: string;
  amount_inr: number;
  order_id: string | null;
  status: string;
  created_at: number;
};

function decorate(b: BookingRow) {
  return {
    id: b.id,
    serviceId: b.service_id,
    form: JSON.parse(b.form_json),
    amountInr: b.amount_inr,
    orderId: b.order_id,
    status: b.status,
    createdAt: b.created_at,
  };
}

const routes: FastifyPluginAsync = async (app) => {
  app.post('/bookings', { preHandler: requireUser }, async (req, reply) => {
    const userId = currentUserId(req);
    const body = parseBody(req, BookingBody);
    if (!(body.serviceId in SERVICE_PRICES)) throw BadRequest('unknown service');
    const amount = SERVICE_PRICES[body.serviceId];
    const db = getDb();
    const id = makeId('bkg');
    const now = Date.now();
    // Free services complete immediately; paid services start 'pending' until paid.
    const initialStatus = amount <= 0 ? 'completed' : 'pending';
    await db.prepare(
      `INSERT INTO service_bookings (id, user_id, service_id, form_json, amount_inr, status, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    ).run(id, userId, body.serviceId, JSON.stringify(body.form), amount, initialStatus, now);

    if (amount <= 0) {
      const row = (await db.prepare('SELECT * FROM service_bookings WHERE id = ?').get(id)) as BookingRow;
      reply.code(201);
      return { booking: decorate(row), razorpay: null };
    }

    // Paid: create an order; the dev provider auto-settles → fulfill marks booking paid.
    const { order, keyId } = await createOrder(userId, 'service_booking', { serviceId: body.serviceId, bookingId: id });
    await db.prepare('UPDATE service_bookings SET order_id = ? WHERE id = ?').run(order.id, id);
    const row = (await db.prepare('SELECT * FROM service_bookings WHERE id = ?').get(id)) as BookingRow;
    reply.code(201);
    return {
      booking: decorate(row),
      order: publicOrder(order),
      razorpay:
        order.status === 'paid'
          ? null
          : { keyId, orderId: order.provider_order_id, amount: order.amount_inr * 100, currency: order.currency },
    };
  });

  app.get('/bookings/me', { preHandler: requireUser }, async (req) => {
    const userId = currentUserId(req);
    const rows = (await getDb()
      .prepare('SELECT * FROM service_bookings WHERE user_id = ? ORDER BY created_at DESC LIMIT 200')
      .all(userId)) as BookingRow[];
    return { bookings: rows.map(decorate) };
  });

  app.get('/bookings/:id', { preHandler: requireUser }, async (req) => {
    const userId = currentUserId(req);
    const { id } = parseParams(req, IdParam);
    const row = (await getDb().prepare('SELECT * FROM service_bookings WHERE id = ?').get(id)) as BookingRow | undefined;
    if (!row) throw NotFound('booking not found');
    if (row.user_id !== userId) throw Forbidden('not your booking');
    return { booking: decorate(row) };
  });
};

export default routes;
