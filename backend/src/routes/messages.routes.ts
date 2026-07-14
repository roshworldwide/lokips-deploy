import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { getDb } from '../db.js';
import { currentUserId, requireUser } from '../auth/middleware.js';
import { BadRequest, Forbidden, NotFound } from '../lib/errors.js';
import { parseBody, parseParams, parseQuery, Cursor, IdParam } from '../lib/validate.js';
import { decodeCursor, encodeCursor, makeId } from '../lib/paginate.js';
import { pushTo } from '../lib/pushNotify.js';

const FindOrCreateBody = z.object({ targetUserId: z.string().min(1).max(128) }).strict();
const SendMessageBody = z
  .object({
    body: z.string().max(5000).default(''),
    mediaUrl: z.string().url().max(2048).nullable().optional(),
    document: z.object({ name: z.string().max(255), size: z.number().int().nonnegative() }).optional(),
    replyTo: z.string().min(1).max(128).optional(),
  })
  .strict()
  .refine((b) => b.body.trim().length > 0 || b.mediaUrl || b.document, {
    message: 'message must have content, media, or a document',
    path: ['body'],
  });

async function ensureParticipant(conversationId: string, userId: string) {
  const ok = await getDb()
    .prepare('SELECT 1 FROM conversation_participants WHERE conversation_id = ? AND user_id = ?')
    .get(conversationId, userId);
  if (!ok) throw Forbidden('not a conversation participant');
}

const routes: FastifyPluginAsync = async (app) => {
  app.get('/conversations', { preHandler: requireUser }, async (req) => {
    const me = currentUserId(req);
    const db = getDb();
    const convos = (await db
      .prepare(
        `SELECT c.*, cp.unread_count
         FROM conversations c
         JOIN conversation_participants cp ON cp.conversation_id = c.id AND cp.user_id = ?
         ORDER BY c.last_message_at DESC LIMIT 200`,
      )
      .all(me)) as { id: string; created_at: number; last_message_at: number; unread_count: number }[];

    const out = await Promise.all(convos.map(async (c) => {
      const participants = (await db
        .prepare(
          `SELECT u.id, u.name, u.username, u.avatar_url
           FROM conversation_participants cp JOIN users u ON u.id = cp.user_id
           WHERE cp.conversation_id = ?`,
        )
        .all(c.id)) as { id: string; name: string; username: string; avatar_url: string | null }[];
      const lastMsg = (await db
        .prepare('SELECT body, sender_id, created_at FROM messages WHERE conversation_id = ? ORDER BY created_at DESC LIMIT 1')
        .get(c.id)) as { body: string; sender_id: string; created_at: number } | undefined;
      return {
        id: c.id,
        createdAt: c.created_at,
        lastMessageAt: c.last_message_at,
        unreadCount: c.unread_count,
        participants: participants.map((p) => ({
          id: p.id,
          name: p.name,
          username: p.username,
          avatar: p.avatar_url,
        })),
        lastMessage: lastMsg
          ? { body: lastMsg.body, senderId: lastMsg.sender_id, createdAt: lastMsg.created_at }
          : null,
      };
    }));
    return { conversations: out };
  });

  app.post('/conversations', { preHandler: requireUser }, async (req, reply) => {
    const me = currentUserId(req);
    const { targetUserId } = parseBody(req, FindOrCreateBody);
    if (targetUserId === me) throw BadRequest('cannot dm yourself');
    const db = getDb();
    const target = (await db.prepare('SELECT id, allow_messages FROM users WHERE id = ?').get(targetUserId)) as
      | { id: string; allow_messages: number }
      | undefined;
    if (!target) throw NotFound('user not found');
    if (!target.allow_messages) throw Forbidden('user is not accepting messages');

    // find existing conversation with exactly these two participants
    const existing = (await db
      .prepare(
        `SELECT c.id FROM conversations c
         JOIN conversation_participants a ON a.conversation_id = c.id AND a.user_id = ?
         JOIN conversation_participants b ON b.conversation_id = c.id AND b.user_id = ?
         WHERE (SELECT COUNT(*) FROM conversation_participants WHERE conversation_id = c.id) = 2
         LIMIT 1`,
      )
      .get(me, targetUserId)) as { id: string } | undefined;
    if (existing) return { conversationId: existing.id, created: false };

    const id = makeId('cnv');
    const now = Date.now();
    await db.transaction(async () => {
      await db.prepare('INSERT INTO conversations (id, created_at, last_message_at) VALUES (?, ?, ?)').run(id, now, now);
      const ins = db.prepare('INSERT INTO conversation_participants (conversation_id, user_id, joined_at) VALUES (?, ?, ?)');
      await ins.run(id, me, now);
      await ins.run(id, targetUserId, now);
    })();
    reply.code(201);
    return { conversationId: id, created: true };
  });

  app.get('/conversations/:id/messages', { preHandler: requireUser }, async (req) => {
    const me = currentUserId(req);
    const { id } = parseParams(req, IdParam);
    await ensureParticipant(id, me);
    const q = parseQuery(req, Cursor);
    const cur = decodeCursor(q.cursor);
    const params: unknown[] = [id];
    let where = 'conversation_id = ?';
    if (cur) {
      where += ' AND (created_at < ? OR (created_at = ? AND id < ?))';
      params.push(cur.createdAt, cur.createdAt, cur.id);
    }
    const rows = (await getDb()
      .prepare(`SELECT * FROM messages WHERE ${where} ORDER BY created_at DESC, id DESC LIMIT ?`)
      .all(...params, q.limit)) as {
      id: string;
      conversation_id: string;
      sender_id: string;
      body: string;
      media_url: string | null;
      document_json: string | null;
      reply_to: string | null;
      created_at: number;
      read_at: number | null;
    }[];
    const next = rows.length === q.limit ? encodeCursor(rows[rows.length - 1].created_at, rows[rows.length - 1].id) : null;
    return {
      messages: rows
        .map((r) => ({
          id: r.id,
          conversationId: r.conversation_id,
          senderId: r.sender_id,
          body: r.body,
          mediaUrl: r.media_url,
          document: r.document_json ? JSON.parse(r.document_json) : null,
          replyTo: r.reply_to,
          createdAt: r.created_at,
          readAt: r.read_at,
        }))
        .reverse(),
      nextCursor: next,
    };
  });

  app.post('/conversations/:id/messages', { preHandler: requireUser }, async (req, reply) => {
    const me = currentUserId(req);
    const { id: conversationId } = parseParams(req, IdParam);
    await ensureParticipant(conversationId, me);
    const body = parseBody(req, SendMessageBody);
    const db = getDb();
    const messageId = makeId('msg');
    const now = Date.now();

    await db.transaction(async () => {
      await db.prepare(
        `INSERT INTO messages (id, conversation_id, sender_id, body, media_url, document_json, reply_to, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      ).run(
        messageId,
        conversationId,
        me,
        body.body,
        body.mediaUrl ?? null,
        body.document ? JSON.stringify(body.document) : null,
        body.replyTo ?? null,
        now,
      );
      await db.prepare('UPDATE conversations SET last_message_at = ? WHERE id = ?').run(now, conversationId);
      await db.prepare(
        'UPDATE conversation_participants SET unread_count = unread_count + 1 WHERE conversation_id = ? AND user_id <> ?',
      ).run(conversationId, me);

      // notify each other participant
      const others = (await db
        .prepare('SELECT user_id FROM conversation_participants WHERE conversation_id = ? AND user_id <> ?')
        .all(conversationId, me)) as { user_id: string }[];
      const meRow = (await db.prepare('SELECT name, username, avatar_url FROM users WHERE id = ?').get(me)) as
        | { name: string; username: string; avatar_url: string | null }
        | undefined;
      const ins = db.prepare(
        `INSERT INTO notifications (id, user_id, actor_id, type, conversation_id, payload_json, created_at)
         VALUES (?, ?, ?, 'message', ?, ?, ?)`,
      );
      for (const o of others) {
        await ins.run(
          makeId('ntf'),
          o.user_id,
          me,
          conversationId,
          JSON.stringify({
            userName: meRow?.name,
            userHandle: meRow?.username,
            userAvatar: meRow?.avatar_url,
            messagePreview: body.body.slice(0, 200),
          }),
          now,
        );
        void pushTo(o.user_id, {
          title: meRow?.name ?? 'Someone',
          body: body.body.length > 0 ? body.body.slice(0, 140) : 'sent you a message',
          type: 'message',
          conversationId,
          actorId: me,
        });
      }
    })();

    reply.code(201);
    return {
      message: {
        id: messageId,
        conversationId,
        senderId: me,
        body: body.body,
        mediaUrl: body.mediaUrl ?? null,
        document: body.document ?? null,
        replyTo: body.replyTo ?? null,
        createdAt: now,
        readAt: null,
      },
    };
  });

  app.post('/conversations/:id/read', { preHandler: requireUser }, async (req) => {
    const me = currentUserId(req);
    const { id } = parseParams(req, IdParam);
    await ensureParticipant(id, me);
    const db = getDb();
    const now = Date.now();
    await db.transaction(async () => {
      await db.prepare('UPDATE conversation_participants SET unread_count = 0 WHERE conversation_id = ? AND user_id = ?').run(id, me);
      await db.prepare('UPDATE messages SET read_at = ? WHERE conversation_id = ? AND sender_id <> ? AND read_at IS NULL').run(now, id, me);
    })();
    return { ok: true };
  });
};

export default routes;
