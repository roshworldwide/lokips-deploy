import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { getDb } from '../db.js';
import { currentUserId, requireUser } from '../auth/middleware.js';
import { AppError, BadRequest, Forbidden, NotFound } from '../lib/errors.js';
import { isBlockedEitherWay, isMuted } from '../lib/blocks.js';
import { parseBody, parseParams, parseQuery, Cursor, IdParam } from '../lib/validate.js';
import { decodeCursor, encodeCursor, makeId } from '../lib/paginate.js';
import { pushTo } from '../lib/pushNotify.js';
import { botBadge } from '../bots/badge.js';

const FindOrCreateBody = z.object({ targetUserId: z.string().min(1).max(128) }).strict();
const DeleteMessageBody = z.object({ scope: z.enum(['me', 'everyone']) }).strict();
const MessageParams = z
  .object({ id: z.string().min(1).max(128), messageId: z.string().min(1).max(128) })
  .strict();

/** Parse a `deleted_for_json` array defensively — never throw on bad data. */
function safeIdList(json: string | null): string[] {
  if (!json) return [];
  try {
    const v = JSON.parse(json);
    return Array.isArray(v) ? (v as string[]) : [];
  } catch {
    return [];
  }
}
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
    // Delivery receipt: the viewer's inbox now holds every message up to this
    // instant — senders render the second (grey) tick once the recipient's
    // last_delivered_at passes the message's created_at.
    await db
      .prepare('UPDATE conversation_participants SET last_delivered_at = ? WHERE user_id = ?')
      .run(Date.now(), me);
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
          `SELECT u.id, u.name, u.username, u.avatar_url, u.is_bot
           FROM conversation_participants cp JOIN users u ON u.id = cp.user_id
           WHERE cp.conversation_id = ?`,
        )
        .all(c.id)) as { id: string; name: string; username: string; avatar_url: string | null; is_bot: number }[];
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
          ...botBadge(p.is_bot),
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
    const target = (await db
      .prepare('SELECT id, username, allow_messages, is_private, who_can_message FROM users WHERE id = ?')
      .get(targetUserId)) as
      | { id: string; username: string; allow_messages: number; is_private: number; who_can_message: string | null }
      | undefined;
    if (!target) throw NotFound('user not found');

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
    // An established thread is grandfathered: tightening the privacy setting
    // later must never break a conversation that already exists. This lookup
    // therefore runs BEFORE the permission checks below.
    if (existing) return { conversationId: existing.id, created: false };

    // A block severs messaging in both directions, and takes precedence over
    // every other rule (including an already-permissive privacy setting).
    if (await isBlockedEitherWay(me, targetUserId)) {
      throw new AppError(403, 'Blocked', 'You can no longer message this account');
    }
    if (!target.allow_messages) throw Forbidden('user is not accepting messages');

    // Private accounts are followers-only regardless of the stored preference.
    const rule = target.is_private ? 'followers' : (target.who_can_message ?? 'everyone');
    if (rule === 'following') {
      // Only people the TARGET follows may start a chat with them.
      const followed = await db
        .prepare('SELECT 1 AS ok FROM follows WHERE follower_id = ? AND followed_id = ?')
        .get(targetUserId, me);
      if (!followed) {
        throw new AppError(403, 'MessagesFollowingOnly', `@${target.username} doesn't allow messages from everyone`, {
          username: target.username,
        });
      }
    } else if (rule === 'followers') {
      // Only the TARGET's followers may start a chat with them.
      const follower = await db
        .prepare('SELECT 1 AS ok FROM follows WHERE follower_id = ? AND followed_id = ?')
        .get(me, targetUserId);
      if (!follower) {
        throw new AppError(403, 'MessagesFollowersOnly', `Follow @${target.username} to send a message`, {
          username: target.username,
        });
      }
    }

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
    // Fetching the thread = the messages reached this participant's device.
    await getDb()
      .prepare('UPDATE conversation_participants SET last_delivered_at = ? WHERE conversation_id = ? AND user_id = ?')
      .run(Date.now(), id, me);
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
      deleted_for_everyone: number;
      deleted_for_json: string;
    }[];
    const next = rows.length === q.limit ? encodeCursor(rows[rows.length - 1].created_at, rows[rows.length - 1].id) : null;
    // Participants travel with the thread so a brand-new (message-less)
    // conversation can paint its header immediately, instead of the client
    // waiting for the inbox list to be primed (which showed "Conversation" + "?").
    const participants = (await getDb()
      .prepare(
        `SELECT u.id, u.name, u.username, u.avatar_url, u.is_bot, cp.last_delivered_at
         FROM conversation_participants cp JOIN users u ON u.id = cp.user_id
         WHERE cp.conversation_id = ?`,
      )
      .all(id)) as {
      id: string; name: string; username: string; avatar_url: string | null; is_bot: number; last_delivered_at: number | null;
    }[];
    return {
      participants: participants.map((p) => ({
        id: p.id,
        name: p.name,
        username: p.username,
        avatar: p.avatar_url,
        ...botBadge(p.is_bot),
        // Lets the sender derive per-message ticks: read (readAt set) →
        // delivered (createdAt <= other's lastDeliveredAt) → sent.
        lastDeliveredAt: p.last_delivered_at ?? 0,
      })),
      messages: rows
        // "Delete for me" hides the row for that user only; "delete for
        // everyone" keeps a tombstone both sides render as "This message was
        // deleted" (WhatsApp behaviour).
        .filter((r) => !safeIdList(r.deleted_for_json).includes(me))
        .map((r) => {
          const wiped = r.deleted_for_everyone === 1;
          return {
            id: r.id,
            conversationId: r.conversation_id,
            senderId: r.sender_id,
            body: wiped ? '' : r.body,
            mediaUrl: wiped ? null : r.media_url,
            document: wiped || !r.document_json ? null : JSON.parse(r.document_json),
            replyTo: wiped ? null : r.reply_to,
            createdAt: r.created_at,
            readAt: r.read_at,
            deletedForEveryone: wiped,
          };
        })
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
    // A block stops further messages even in an already-established thread —
    // this is the one rule that overrides the grandfathering above.
    const others = (await db
      .prepare('SELECT user_id FROM conversation_participants WHERE conversation_id = ? AND user_id <> ?')
      .all(conversationId, me)) as { user_id: string }[];
    for (const o of others) {
      if (await isBlockedEitherWay(me, o.user_id)) {
        throw new AppError(403, 'Blocked', 'You can no longer message this account');
      }
    }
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
        // Muting the sender silences the push (the message still arrives).
        if (!(await isMuted(o.user_id, me))) {
          // A "message request" (spec §4): the sender's first message to a
          // recipient who does not follow them back yet.
          const recipientFollowsSender = await db
            .prepare('SELECT 1 FROM follows WHERE follower_id = ? AND followed_id = ?')
            .get(o.user_id, me);
          const isFirstMessage = !(await db
            .prepare('SELECT 1 FROM messages WHERE conversation_id = ? AND sender_id = ? AND id <> ? LIMIT 1')
            .get(conversationId, me, messageId));
          const isRequest = !recipientFollowsSender && isFirstMessage;

          void pushTo(o.user_id, {
            title: isRequest ? `${meRow?.name ?? 'Someone'} sent a message request` : meRow?.name ?? 'Someone',
            body: isRequest
              ? 'Tap to see. Ignore or reply — tera call.'
              : body.body.length > 0
                ? body.body.slice(0, 60)
                : 'sent you a message',
            type: 'message',
            category: 'dm',
            conversationId,
            actorId: me,
          });
        }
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

  /**
   * DELETE a message, WhatsApp-style.
   *   scope=me       — hides it for the caller only (adds them to
   *                    `deleted_for_json`); the other side is unaffected.
   *   scope=everyone — tombstones it for both sides; only the SENDER may do
   *                    this, and the UI renders "This message was deleted".
   */
  app.post('/conversations/:id/messages/:messageId/delete', { preHandler: requireUser }, async (req) => {
    const me = currentUserId(req);
    const { id, messageId } = parseParams(req, MessageParams);
    await ensureParticipant(id, me);
    const { scope } = parseBody(req, DeleteMessageBody);
    const db = getDb();
    const row = (await db
      .prepare('SELECT sender_id, deleted_for_json FROM messages WHERE id = ? AND conversation_id = ?')
      .get(messageId, id)) as { sender_id: string; deleted_for_json: string } | undefined;
    if (!row) throw NotFound('message');

    if (scope === 'everyone') {
      if (row.sender_id !== me) throw Forbidden('you can only delete your own messages for everyone');
      await db
        .prepare("UPDATE messages SET deleted_for_everyone = 1, body = '', media_url = NULL, document_json = NULL WHERE id = ?")
        .run(messageId);
    } else {
      const list = safeIdList(row.deleted_for_json);
      if (!list.includes(me)) {
        list.push(me);
        await db.prepare('UPDATE messages SET deleted_for_json = ? WHERE id = ?').run(JSON.stringify(list), messageId);
      }
    }
    return { ok: true, scope };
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
