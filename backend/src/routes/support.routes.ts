import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { getDb } from '../db.js';
import { currentUserId, optionalUser, requireUser, tryCurrentUserId } from '../auth/middleware.js';
import { parseBody } from '../lib/validate.js';
import { makeId } from '../lib/paginate.js';

const TicketBody = z
  .object({
    type: z.enum(['general', 'bug', 'account', 'billing', 'business', 'support']),
    subject: z.string().trim().min(1).max(200),
    message: z.string().trim().min(1).max(8000),
  })
  .strict();

const CallbackBody = z
  .object({
    name: z.string().trim().min(1).max(120),
    phone: z.string().trim().min(4).max(40),
    note: z.string().max(800).optional(),
  })
  .strict();

const routes: FastifyPluginAsync = async (app) => {
  app.post('/tickets', { preHandler: optionalUser }, async (req, reply) => {
    const userId = tryCurrentUserId(req);
    const body = parseBody(req, TicketBody);
    const id = makeId('tkt');
    await getDb()
      .prepare('INSERT INTO support_tickets (id, user_id, type, subject, message, created_at) VALUES (?, ?, ?, ?, ?, ?)')
      .run(id, userId, body.type, body.subject, body.message, Date.now());
    reply.code(201);
    return { id };
  });

  app.get('/tickets/me', { preHandler: requireUser }, async (req) => {
    const userId = currentUserId(req);
    const rows = (await getDb()
      .prepare('SELECT id, type, subject, message, status, created_at FROM support_tickets WHERE user_id = ? ORDER BY created_at DESC LIMIT 100')
      .all(userId)) as { id: string; type: string; subject: string; message: string; status: string; created_at: number }[];
    return {
      tickets: rows.map((r) => ({
        id: r.id,
        type: r.type,
        subject: r.subject,
        message: r.message,
        status: r.status,
        createdAt: r.created_at,
      })),
    };
  });

  app.post('/callback', { preHandler: optionalUser }, async (req, reply) => {
    const userId = tryCurrentUserId(req);
    const body = parseBody(req, CallbackBody);
    await getDb()
      .prepare('INSERT INTO support_callbacks (user_id, name, phone, note, created_at) VALUES (?, ?, ?, ?, ?)')
      .run(userId, body.name, body.phone, body.note ?? null, Date.now());
    reply.code(201);
    return { ok: true };
  });
};

export default routes;
