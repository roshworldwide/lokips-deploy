import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { getDb } from '../db.js';
import { currentUserId, requireUser } from '../auth/middleware.js';
import { AppError, BadRequest, Forbidden, NotFound } from '../lib/errors.js';
import { isBlockedEitherWay, isMuted } from '../lib/blocks.js';
import { parseBody, parseParams, parseQuery, Cursor, IdParam } from '../lib/validate.js';
import {
  decodeCursor,
  decodeShareRecipientCursor,
  encodeCursor,
  encodeShareRecipientCursor,
  makeId,
} from '../lib/paginate.js';
import { pushTo } from '../lib/pushNotify.js';
import { botBadge } from '../bots/badge.js';

const FindOrCreateBody = z.object({ targetUserId: z.string().min(1).max(128) }).strict();
const DeleteMessageBody = z.object({ scope: z.enum(['me', 'everyone']) }).strict();
const MessageParams = z
  .object({ id: z.string().min(1).max(128), messageId: z.string().min(1).max(128) })
  .strict();
const ShareRecipientsQuery = z
  .object({
    // Absent/empty = the default list (followers first), which is what the Send
    // video screen shows before anyone types.
    q: z.string().max(120).optional(),
    limit: z.coerce.number().int().min(1).max(50).default(20),
    // Opaque keyset cursor from the previous page's `nextCursor`. Omitted on
    // the first page. Changing `q` invalidates it — the result set is different,
    // so the client must start a new scroll rather than carry the old position.
    cursor: z.string().max(512).optional(),
  })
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
    // Share a post into the thread (migration 049). The optional `body` rides
    // along as the sender's note, which the spec renders as a normal bubble
    // ABOVE the card rather than as a caption inside it.
    sharedPostId: z.string().min(1).max(128).optional(),
  })
  .strict()
  .refine((b) => b.body.trim().length > 0 || b.mediaUrl || b.document || b.sharedPostId, {
    message: 'message must have content, media, a document, or a shared post',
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
      // The media/share columns let the inbox label a body-less message
      // ("Photo", "Shared a clip") instead of guessing — clients used to call
      // every empty body a photo, so a shared clip read as "📷 Photo".
      const lastMsg = (await db
        .prepare(
          `SELECT m.body, m.sender_id, m.created_at, m.media_url, m.shared_post_id, p.media_type AS shared_post_media_type
             FROM messages m LEFT JOIN posts p ON p.id = m.shared_post_id
            WHERE m.conversation_id = ? ORDER BY m.created_at DESC LIMIT 1`,
        )
        .get(c.id)) as
        | {
            body: string;
            sender_id: string;
            created_at: number;
            media_url: string | null;
            shared_post_id: string | null;
            shared_post_media_type: string | null;
          }
        | undefined;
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
          ? {
              body: lastMsg.body,
              senderId: lastMsg.sender_id,
              createdAt: lastMsg.created_at,
              // Additive (shipped clients ignore them). sharedPostMediaType is
              // null when the shared post was deleted or has no media.
              mediaUrl: lastMsg.media_url,
              sharedPostId: lastMsg.shared_post_id,
              sharedPostMediaType: lastMsg.shared_post_media_type,
            }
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

  /**
   * Who the caller may send a post to — the "Search people" list on the Send
   * video screen (spec "Send video & inbox share v2" §4).
   *
   * This is NOT `/search?type=users`. That endpoint ranks by verification and
   * account age and applies no messaging rules at all, so it happily lists
   * people who cannot be messaged. Showing an ineligible account here and then
   * rejecting the send is exactly the failure §5 is written to prevent.
   *
   * The eligibility predicate below is a deliberate mirror of the enforcement in
   * `POST /conversations`. The two must agree; if you change one, change both.
   *
   * > **Spec conflict, resolved toward the shipped behaviour.** §4 says to hide
   * > "private accounts that do not follow the sender", and the §5 table repeats
   * > it. Read literally that means a *private* account is reachable when **it
   * > follows you**. But every other row of that same table — and the live code
   * > since migration 016 — defines `followers` as "only this user's followers
   * > may message them", i.e. **you follow them**. Those are opposite
   * > directions, and the literal reading would also contradict the table's own
   * > "Private → Followers only" cell. This implements the shipped meaning
   * > (sender must follow the private account), because the alternative is a
   * > list that disagrees with the send API. Flagged for product sign-off.
   */
  app.get('/share-recipients', { preHandler: requireUser }, async (req) => {
    const me = currentUserId(req);
    const q = parseQuery(req, ShareRecipientsQuery);

    // Join order matters for placeholders: both LEFT JOINs bind before WHERE.
    const params: unknown[] = [me, me, me, me, me];
    let search = '';
    const term = q.q?.trim();
    if (term) {
      const like = `%${term}%`;
      search = ' AND (u.username ILIKE ? OR u.name ILIKE ?)';
      params.push(like, like);
    }

    // A cursor that won't decode is rejected rather than quietly treated as
    // "first page" — silently restarting the list looks to the user like the
    // scroll jumped back to the top for no reason.
    let after: ReturnType<typeof decodeShareRecipientCursor> = null;
    if (q.cursor !== undefined) {
      after = decodeShareRecipientCursor(q.cursor);
      if (!after) throw BadRequest('invalid cursor');
    }
    let keyset = '';
    if (after) {
      // Row-value comparison over the SAME normalised ranks the ORDER BY uses,
      // which is the whole reason the flags are inverted: three ascending
      // components can be compared as one tuple, so "everything after this row"
      // is a single predicate instead of nested ORs.
      keyset =
        ' WHERE ((1 - e.follows_me), (1 - e.is_verified), e.username) > (?, ?, ?)';
      params.push(1 - after.followsMe, 1 - after.isVerified, after.username);
    }

    const rows = (await getDb()
      .prepare(
        // The eligibility set is an inner query so the outer one can filter on
        // `follows_me`, which is computed per row and therefore not referenceable
        // from the WHERE clause that produces it.
        `SELECT e.id, e.name, e.username, e.avatar_url, e.is_bot, e.is_verified, e.follows_me
         FROM (
           SELECT u.id, u.name, u.username, u.avatar_url, u.is_bot, u.is_verified,
                  CASE WHEN f_them_me.follower_id IS NOT NULL THEN 1 ELSE 0 END AS follows_me
           FROM users u
           -- they follow me  → ranks them first, and satisfies 'following'
           LEFT JOIN follows f_them_me ON f_them_me.follower_id = u.id AND f_them_me.followed_id = ?
           -- I follow them   → satisfies 'followers' and the private-account rule
           LEFT JOIN follows f_me_them ON f_me_them.follower_id = ? AND f_me_them.followed_id = u.id
           WHERE u.id <> ?
             AND u.deleted_at IS NULL
             AND COALESCE(u.status, 'active') = 'active'
             AND u.allow_messages = 1
             AND NOT EXISTS (
               SELECT 1 FROM user_blocks b
               WHERE (b.blocker_id = u.id AND b.blocked_id = ?)
                  OR (b.blocker_id = ? AND b.blocked_id = u.id)
             )
             AND CASE
                   WHEN u.is_private = 1 THEN f_me_them.follower_id IS NOT NULL
                   WHEN COALESCE(u.who_can_message, 'everyone') = 'followers' THEN f_me_them.follower_id IS NOT NULL
                   WHEN COALESCE(u.who_can_message, 'everyone') = 'following' THEN f_them_me.follower_id IS NOT NULL
                   ELSE TRUE
                 END
             ${search}
         ) e
         ${keyset}
         -- §4's ordering: the sender's own followers first, then everyone else
         -- who allows them. Verification and handle only break ties. Expressed
         -- as ascending ranks so the keyset above can compare one tuple; both
         -- flags are NOT NULL so no COALESCE is needed to keep that total.
         ORDER BY (1 - e.follows_me) ASC, (1 - e.is_verified) ASC, e.username ASC
         LIMIT ?`,
      )
      .all(...params, q.limit)) as {
      id: string;
      name: string;
      username: string;
      avatar_url: string | null;
      is_bot: number;
      is_verified: number;
      follows_me: number;
    }[];

    const last = rows[rows.length - 1];
    return {
      recipients: rows.map((r) => ({
        id: r.id,
        name: r.name,
        username: r.username,
        avatar: r.avatar_url,
        isVerified: r.is_verified === 1,
        // Lets the client group "Followers" above "Other people" without a
        // second request, which is how the spec lays the list out.
        followsMe: r.follows_me === 1,
        ...botBadge(r.is_bot),
      })),
      // Null on a short page: fewer rows than asked for means this was the end,
      // so the client stops rather than firing one more request to learn that.
      // Additive — clients built before pagination simply ignore it.
      nextCursor:
        last && rows.length === q.limit
          ? encodeShareRecipientCursor(last.follows_me, last.is_verified, last.username)
          : null,
    };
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
      shared_post_id: string | null;
      created_at: number;
      read_at: number | null;
      deleted_for_everyone: number;
      deleted_for_json: string;
    }[];

    // Hydrate shared posts for the whole page in ONE query rather than per
    // message — a thread of 50 shares would otherwise be 50 round trips through
    // the async facade. Soft-deleted posts are excluded, so a share whose post
    // was removed comes back as `sharedPost: null` while `sharedPostId` stays
    // set: that is how a client tells "never shared" from "no longer available".
    const sharedIds = [...new Set(rows.map((r) => r.shared_post_id).filter((v): v is string => !!v))];
    const sharedPosts = new Map<string, unknown>();
    if (sharedIds.length > 0) {
      const placeholders = sharedIds.map(() => '?').join(', ');
      const postRows = (await getDb()
        .prepare(
          `SELECT p.id, p.media_json, p.media_type, p.content,
                  u.id AS author_id, u.username, u.name, u.avatar_url, u.is_bot
           FROM posts p JOIN users u ON u.id = p.user_id
           WHERE p.id IN (${placeholders}) AND p.deleted_at IS NULL`,
        )
        .all(...sharedIds)) as {
        id: string;
        media_json: string | null;
        media_type: string | null;
        content: string;
        author_id: string;
        username: string;
        name: string;
        avatar_url: string | null;
        is_bot: number;
      }[];
      for (const p of postRows) {
        let media: unknown[] = [];
        try {
          const parsed = p.media_json ? JSON.parse(p.media_json) : [];
          if (Array.isArray(parsed)) media = parsed;
        } catch {
          /* a malformed media_json must not break the whole thread */
        }
        sharedPosts.set(p.id, {
          id: p.id,
          media,
          mediaType: p.media_type,
          content: p.content,
          author: {
            id: p.author_id,
            username: p.username,
            name: p.name,
            avatar: p.avatar_url,
            ...botBadge(p.is_bot),
          },
        });
      }
    }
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
            // Additive (migration 049) — older shipped clients ignore both.
            sharedPostId: wiped ? null : r.shared_post_id,
            sharedPost: wiped || !r.shared_post_id ? null : (sharedPosts.get(r.shared_post_id) ?? null),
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
    // A shared post must exist and still be live at send time. Without this the
    // FK would reject a deleted post with a 500, and a soft-deleted one would be
    // accepted and then render as a permanently broken card.
    if (body.sharedPostId) {
      const post = await db
        .prepare('SELECT id FROM posts WHERE id = ? AND deleted_at IS NULL')
        .get(body.sharedPostId);
      if (!post) throw NotFound('post not found');
    }

    const messageId = makeId('msg');
    const now = Date.now();

    await db.transaction(async () => {
      await db.prepare(
        `INSERT INTO messages (id, conversation_id, sender_id, body, media_url, document_json, reply_to, shared_post_id, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).run(
        messageId,
        conversationId,
        me,
        body.body,
        body.mediaUrl ?? null,
        body.document ? JSON.stringify(body.document) : null,
        body.replyTo ?? null,
        body.sharedPostId ?? null,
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
