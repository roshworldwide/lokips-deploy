import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { getDb } from '../db.js';
import { currentUserId, optionalUser, requireUser, tryCurrentUserId } from '../auth/middleware.js';
import { parseBody } from '../lib/validate.js';
import { makeId } from '../lib/paginate.js';
import { emailProvider } from '../providers/email.js';

const SUPPORT_INBOX = 'support@lokips.com';

const esc = (v: string) => v.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

/** Best-effort: the row is already saved, so a mail failure must not fail the request. */
async function notifySupport(log: { error: (o: object, m: string) => void }, subject: string, fields: Record<string, string | null>) {
  const html = `<table cellpadding="6" style="font-family:sans-serif">${Object.entries(fields)
    .filter(([, v]) => v)
    .map(([k, v]) => `<tr><td><b>${esc(k)}</b></td><td style="white-space:pre-wrap">${esc(v!)}</td></tr>`)
    .join('')}</table>`;
  try {
    await emailProvider().send({ to: SUPPORT_INBOX, subject, html });
  } catch (err) {
    log.error({ err }, 'support notification email failed');
  }
}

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
    await notifySupport(req.log, `[${body.type}] ${body.subject}`, {
      ticketId: id, userId, type: body.type, subject: body.subject, message: body.message,
    });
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
    await notifySupport(req.log, `Callback request — ${body.name}`, {
      userId, name: body.name, phone: body.phone, note: body.note ?? null,
    });
    reply.code(201);
    return { ok: true };
  });
};

export default routes;
