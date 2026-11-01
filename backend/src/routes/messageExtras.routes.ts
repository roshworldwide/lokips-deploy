/**
 * Messages v2 endpoints (iOS builds 51+), beside the original messaging routes
 * in messages.routes.ts:
 *
 *   POST   /conversations/:id/request/accept | /request/decline
 *   POST   /conversations/:id/activity                  typing / recording
 *   POST   /messages/uploads                            an upload ticket
 *   PUT    /messages/uploads/:mediaId/content           the signed upload (no auth)
 *   GET    /conversations/:id/messages/:messageId       one message
 *   GET    /conversations/:id/messages/:messageId/file | /voice
 *   POST   /conversations/:id/messages/:messageId/poll/votes | /poll/close
 *   GET    /conversations/:id/messages/:messageId/poll/votes
 *   PUT    /conversations/:id/messages/:messageId/reaction
 *   DELETE /conversations/:id/messages/:messageId/reaction
 *   POST   /conversations/:id/delivered                 signed receipt (no auth)
 */
import type { FastifyPluginAsync, FastifyReply } from 'fastify';
import type { Readable } from 'node:stream';
import { z } from 'zod';
import { getDb } from '../db.js';
import { currentUserId, requireUser } from '../auth/middleware.js';
import { AppError, BadRequest, Forbidden, NotFound } from '../lib/errors.js';
import { isBlockedEitherWay } from '../lib/blocks.js';
import { parseBody, parseParams, parseQuery, IdParam } from '../lib/validate.js';
import { decodeCursor, encodeCursor } from '../lib/paginate.js';
import {
  absUrl,
  conversationRequest,
  loadPolls,
  loadReactions,
  normalizeEmoji,
  requestFlags,
  setActivity,
} from '../lib/messageView.js';
import { createTicket, forbidDuringRequest, mediaRow, receiveUpload, verifyUploadSignature } from '../lib/messageMedia.js';
import { verifyReceipt } from '../lib/deliveryReceipt.js';
import { getSetting, settingForUsers } from '../lib/settings.js';
import { personBadges } from '../lib/serializers.js';
import { openPrivateObject } from '../lib/storage.js';
import { apiOrigin, ensureParticipant, loadOneMessage, MessageParams } from './messages.routes.js';

const ActivityBody = z.object({ state: z.enum(['typing', 'recording', 'idle']) }).strict();
const TicketBody = z
  .object({
    conversationId: z.string().min(1).max(128),
    kind: z.enum(['image', 'video', 'voice', 'file']),
    contentType: z.string().min(1).max(200),
    sizeBytes: z.number().int().positive(),
    name: z.string().max(1000).optional(),
  })
  .strip();
const VotesBody = z.object({ optionIds: z.array(z.string().min(1).max(128)).max(12) }).strict();
const VotersQuery = z
  .object({ optionId: z.string().min(1).max(128), cursor: z.string().max(512).optional() })
  .strict();
const ReactionBody = z.object({ emoji: z.string().min(1).max(32) }).strict();
const UploadParams = z.object({ mediaId: z.string().min(1).max(128) }).strict();
const UploadQuery = z.object({ exp: z.coerce.number().int(), sig: z.string().max(128) }).strict();
const ReceiptQuery = z
  .object({ u: z.string().min(1).max(128), exp: z.coerce.number().int(), sig: z.string().max(128) })
  .strict();

const VOTERS_PAGE = 50;

/** A live (not deleted-for-everyone) message in this conversation, else 404. */
async function liveMessage(conversationId: string, messageId: string) {
  const row = (await getDb()
    .prepare('SELECT id, sender_id, type, media_id, deleted_for_everyone FROM messages WHERE id = ? AND conversation_id = ?')
    .get(messageId, conversationId)) as
    | { id: string; sender_id: string; type: string | null; media_id: string | null; deleted_for_everyone: number }
    | undefined;
  if (!row || row.deleted_for_everyone === 1) throw NotFound('This message is no longer available.');
  return row;
}

async function pollFor(messageId: string, viewer: string, origin: string) {
  const poll = (await loadPolls([messageId], viewer, origin)).get(messageId);
  if (!poll) throw NotFound('This poll is no longer available.');
  return poll;
}

/** Stream a private attachment back to a participant. */
async function sendAttachment(
  reply: FastifyReply,
  ref: string | null,
  contentType: string,
  fileName: string | null,
): Promise<FastifyReply> {
  const obj = ref ? await openPrivateObject(ref) : null;
  if (!obj) throw NotFound('This file is no longer available.');
  reply.header('Content-Type', contentType || 'application/octet-stream');
  reply.header('Cache-Control', 'private, max-age=3600');
  reply.header('X-Content-Type-Options', 'nosniff');
  if (fileName) reply.header('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(fileName)}`);
  if (obj.length != null) reply.header('Content-Length', String(obj.length));
  return reply.send(obj.stream as Readable);
}

const routes: FastifyPluginAsync = async (app) => {
  // ── Message requests ──────────────────────────────────────────────────────

  app.post('/conversations/:id/request/accept', { preHandler: requireUser }, async (req) => {
    const me = currentUserId(req);
    const { id } = parseParams(req, IdParam);
    await ensureParticipant(id, me);
    const conv = await conversationRequest(id);
    const flags = conv ? await requestFlags(conv, me) : { pendingRequest: false, incomingRequest: false };
    if (!flags.incomingRequest) throw new AppError(409, 'Conflict', 'There is no request to answer.');
    const db = getDb();
    await db.prepare(`UPDATE conversations SET request_status = 'accepted' WHERE id = ?`).run(id);
    await db.prepare('UPDATE conversation_participants SET hidden_at = NULL WHERE conversation_id = ?').run(id);
    return { ok: true };
  });

  // The chat leaves the decliner's inbox until the requester writes again;
  // the requester isn't told and sees no change.
  app.post('/conversations/:id/request/decline', { preHandler: requireUser }, async (req) => {
    const me = currentUserId(req);
    const { id } = parseParams(req, IdParam);
    await ensureParticipant(id, me);
    const conv = await conversationRequest(id);
    const flags = conv ? await requestFlags(conv, me) : { pendingRequest: false, incomingRequest: false };
    if (!flags.incomingRequest) throw new AppError(409, 'Conflict', 'There is no request to answer.');
    const db = getDb();
    const now = Date.now();
    await db.prepare(`UPDATE conversations SET request_status = 'declined' WHERE id = ?`).run(id);
    await db
      .prepare('UPDATE conversation_participants SET hidden_at = ?, unread_count = 0 WHERE conversation_id = ? AND user_id = ?')
      .run(now, id, me);
    return { ok: true };
  });

  // ── Typing / recording ────────────────────────────────────────────────────

  app.post(
    '/conversations/:id/activity',
    // A 3-second heartbeat per open chat.
    { preHandler: requireUser, config: { rateLimit: { max: 120, timeWindow: '1 minute' } } },
    async (req) => {
      const me = currentUserId(req);
      const { id } = parseParams(req, IdParam);
      const { state } = parseBody(req, ActivityBody);
      await ensureParticipant(id, me);
      if (state === 'idle') {
        setActivity(id, me, 'idle');
        return { ok: true };
      }
      // Not shared during a request, across a block, or by someone who has
      // turned the indicator off.
      const conv = await conversationRequest(id);
      const flags = conv ? await requestFlags(conv, me) : { pendingRequest: false, incomingRequest: false };
      if (flags.pendingRequest || flags.incomingRequest) return { ok: true };
      if ((await getSetting<boolean>(me, 'messages.typing_indicator')) === false) return { ok: true };
      const others = (await getDb()
        .prepare('SELECT user_id FROM conversation_participants WHERE conversation_id = ? AND user_id <> ?')
        .all(id, me)) as { user_id: string }[];
      for (const o of others) if (await isBlockedEitherWay(me, o.user_id)) return { ok: true };
      setActivity(id, me, state);
      return { ok: true };
    },
  );

  // ── Uploads ───────────────────────────────────────────────────────────────

  app.post(
    '/messages/uploads',
    { preHandler: requireUser, config: { rateLimit: { max: 60, timeWindow: '1 minute' } } },
    async (req) => {
      const me = currentUserId(req);
      const body = parseBody(req, TicketBody);
      // 403, never 404: the app reads any 404 here as "route missing" and
      // falls back to the unchecked legacy upload.
      await ensureParticipant(body.conversationId, me);
      const conv = await conversationRequest(body.conversationId);
      const flags = conv ? await requestFlags(conv, me) : { pendingRequest: false, incomingRequest: false };
      if (flags.pendingRequest) {
        const others = (await getDb()
          .prepare('SELECT user_id FROM conversation_participants WHERE conversation_id = ? AND user_id <> ?')
          .all(body.conversationId, me)) as { user_id: string }[];
        const allow = (await settingForUsers(others.map((o) => o.user_id), 'messages.media_from_non_followers'))
          .values()
          .next().value === true;
        if (!allow) throw forbidDuringRequest();
      }
      for (const o of (await getDb()
        .prepare('SELECT user_id FROM conversation_participants WHERE conversation_id = ? AND user_id <> ?')
        .all(body.conversationId, me)) as { user_id: string }[]) {
        if (await isBlockedEitherWay(me, o.user_id)) throw new AppError(403, 'Blocked', 'You can no longer message this account');
      }
      return createTicket(me, body, apiOrigin(req));
    },
  );

  // The bytes themselves. Its own encapsulated scope so the body arrives as a
  // raw stream (no JSON/text parser, no global body limit): a 200 MB video is
  // spooled to disk, never held in memory. The signed URL is the credential.
  await app.register(async (raw) => {
    raw.removeAllContentTypeParsers();
    raw.addContentTypeParser('*', (_req, payload, done) => done(null, payload));
    raw.put(
      '/messages/uploads/:mediaId/content',
      { config: { rateLimit: { max: 60, timeWindow: '1 minute' } } },
      async (req, reply) => {
        const { mediaId } = parseParams(req, UploadParams);
        const { exp, sig } = parseQuery(req, UploadQuery);
        if (!verifyUploadSignature(mediaId, exp, sig)) throw new AppError(403, 'Forbidden', 'This upload link is not valid.');
        const stream = req.body as Readable | undefined;
        if (!stream || typeof (stream as Readable).pipe !== 'function') throw BadRequest('The upload has no body.');
        await receiveUpload(mediaId, stream, req.headers['content-type']);
        reply.code(200);
        return { ok: true, mediaId };
      },
    );
  });

  // ── One message, its file, its voice note ─────────────────────────────────

  app.get('/conversations/:id/messages/:messageId', { preHandler: requireUser }, async (req) => {
    const me = currentUserId(req);
    const { id, messageId } = parseParams(req, MessageParams);
    await ensureParticipant(id, me);
    const row = (await getDb()
      .prepare('SELECT deleted_for_json FROM messages WHERE id = ? AND conversation_id = ?')
      .get(messageId, id)) as { deleted_for_json: string } | undefined;
    if (!row || row.deleted_for_json.includes(JSON.stringify(me))) throw NotFound('This message is no longer available.');
    return { message: await loadOneMessage(messageId, me, apiOrigin(req)) };
  });

  // 409 while a scan is pending, 410 once removed, else the bytes (streamed,
  // so no redirect carries the app's Authorization header to storage).
  app.get('/conversations/:id/messages/:messageId/file', { preHandler: requireUser }, async (req, reply) => {
    const me = currentUserId(req);
    const { id, messageId } = parseParams(req, MessageParams);
    await ensureParticipant(id, me);
    const msg = await liveMessage(id, messageId);
    const m = msg.media_id ? await mediaRow(msg.media_id) : undefined;
    if (!m || m.kind !== 'file') throw NotFound('This message has no file.');
    if (m.scan_status === 'pending') throw new AppError(409, 'Conflict', 'The file is still being checked.');
    if (m.scan_status === 'removed') throw new AppError(410, 'Gone', 'This file was removed for safety.');
    return sendAttachment(reply, m.storage_ref, 'application/octet-stream', m.name);
  });

  app.get('/conversations/:id/messages/:messageId/voice', { preHandler: requireUser }, async (req, reply) => {
    const me = currentUserId(req);
    const { id, messageId } = parseParams(req, MessageParams);
    await ensureParticipant(id, me);
    const msg = await liveMessage(id, messageId);
    const m = msg.media_id ? await mediaRow(msg.media_id) : undefined;
    if (!m || m.kind !== 'voice') throw NotFound('This message has no voice note.');
    return sendAttachment(reply, m.storage_ref, 'audio/mp4', null);
  });

  // ── Polls ─────────────────────────────────────────────────────────────────

  // The caller's complete choice, replacing any earlier one; [] withdraws it.
  app.post('/conversations/:id/messages/:messageId/poll/votes', { preHandler: requireUser }, async (req) => {
    const me = currentUserId(req);
    const { id, messageId } = parseParams(req, MessageParams);
    await ensureParticipant(id, me);
    await liveMessage(id, messageId);
    const { optionIds } = parseBody(req, VotesBody);
    const db = getDb();
    const poll = (await db
      .prepare('SELECT multiple, closed_at FROM message_polls WHERE message_id = ?')
      .get(messageId)) as { multiple: boolean; closed_at: number | null } | undefined;
    if (!poll) throw NotFound('This poll is no longer available.');
    if (poll.closed_at != null) throw new AppError(409, 'Conflict', 'This poll has ended.');
    const unique = [...new Set(optionIds)];
    if (!poll.multiple && unique.length > 1) throw BadRequest('Choose one option.');
    if (unique.length > 0) {
      const known = (await db
        .prepare(`SELECT id FROM message_poll_options WHERE message_id = ? AND id IN (${unique.map(() => '?').join(',')})`)
        .all(messageId, ...unique)) as { id: string }[];
      if (known.length !== unique.length) throw BadRequest('That option is not part of this poll.');
    }
    const now = Date.now();
    await db.transaction(async () => {
      await db.prepare('DELETE FROM message_poll_votes WHERE message_id = ? AND user_id = ?').run(messageId, me);
      for (const optionId of unique) {
        await db
          .prepare('INSERT INTO message_poll_votes (message_id, option_id, user_id, voted_at) VALUES (?, ?, ?, ?)')
          .run(messageId, optionId, me, now);
      }
    })();
    return { poll: await pollFor(messageId, me, apiOrigin(req)) };
  });

  // Everyone who chose one option, newest first (voters are not anonymous).
  app.get('/conversations/:id/messages/:messageId/poll/votes', { preHandler: requireUser }, async (req) => {
    const me = currentUserId(req);
    const { id, messageId } = parseParams(req, MessageParams);
    await ensureParticipant(id, me);
    await liveMessage(id, messageId);
    const q = parseQuery(req, VotersQuery);
    const cur = q.cursor ? decodeCursor(q.cursor) : null;
    if (q.cursor && !cur) throw BadRequest('invalid cursor');
    const params: unknown[] = [messageId, q.optionId];
    let keyset = '';
    if (cur) {
      keyset = ' AND (v.voted_at < ? OR (v.voted_at = ? AND v.user_id < ?))';
      params.push(cur.createdAt, cur.createdAt, cur.id);
    }
    const rows = (await getDb()
      .prepare(
        `SELECT v.user_id, v.voted_at, u.name, u.username, u.avatar_url, u.is_verified, u.subscription_tier
           FROM message_poll_votes v JOIN users u ON u.id = v.user_id
          WHERE v.message_id = ? AND v.option_id = ?${keyset}
          ORDER BY v.voted_at DESC, v.user_id DESC
          LIMIT ?`,
      )
      .all(...params, VOTERS_PAGE)) as { user_id: string; voted_at: number; name: string; username: string; avatar_url: string | null; is_verified: number; subscription_tier: string | null }[];
    const origin = apiOrigin(req);
    const last = rows[rows.length - 1];
    return {
      items: rows.map((r) => ({
        user: { id: r.user_id, name: r.name || r.username, handle: r.username, avatarUrl: absUrl(r.avatar_url, origin), ...personBadges(r) },
        votedAt: new Date(Number(r.voted_at)).toISOString(),
      })),
      nextCursor: last && rows.length === VOTERS_PAGE ? encodeCursor(Number(last.voted_at), last.user_id) : null,
    };
  });

  // Sender only; ending an ended poll is fine.
  app.post('/conversations/:id/messages/:messageId/poll/close', { preHandler: requireUser }, async (req) => {
    const me = currentUserId(req);
    const { id, messageId } = parseParams(req, MessageParams);
    await ensureParticipant(id, me);
    const msg = await liveMessage(id, messageId);
    if (msg.type !== 'poll') throw NotFound('This poll is no longer available.');
    if (msg.sender_id !== me) throw Forbidden('Only the person who sent the poll can end it.');
    await getDb()
      .prepare('UPDATE message_polls SET closed_at = COALESCE(closed_at, ?) WHERE message_id = ?')
      .run(Date.now(), messageId);
    return { poll: await pollFor(messageId, me, apiOrigin(req)) };
  });

  // ── Reactions ─────────────────────────────────────────────────────────────

  async function reactionGate(conversationId: string, messageId: string, me: string) {
    await ensureParticipant(conversationId, me);
    await liveMessage(conversationId, messageId);
    const conv = await conversationRequest(conversationId);
    const flags = conv ? await requestFlags(conv, me) : { pendingRequest: false, incomingRequest: false };
    if (flags.pendingRequest || flags.incomingRequest) {
      throw new AppError(403, 'RequestPending', 'Reactions are available once the request is accepted.');
    }
  }

  // One reaction per person: PUT sets or replaces it.
  app.put('/conversations/:id/messages/:messageId/reaction', { preHandler: requireUser }, async (req) => {
    const me = currentUserId(req);
    const { id, messageId } = parseParams(req, MessageParams);
    const emoji = normalizeEmoji(parseBody(req, ReactionBody).emoji.trim());
    if (!emoji || /\s/.test(emoji)) throw BadRequest('That reaction is not allowed.');
    await reactionGate(id, messageId, me);
    await getDb()
      .prepare(
        `INSERT INTO message_reactions (message_id, user_id, emoji, created_at) VALUES (?, ?, ?, ?)
         ON CONFLICT (message_id, user_id) DO UPDATE SET emoji = EXCLUDED.emoji, created_at = EXCLUDED.created_at`,
      )
      .run(messageId, me, emoji, Date.now());
    return { reactions: (await loadReactions([messageId], me)).get(messageId) ?? [] };
  });

  // 200 with the list, never 204: the app decodes `reactions` from both.
  app.delete('/conversations/:id/messages/:messageId/reaction', { preHandler: requireUser }, async (req) => {
    const me = currentUserId(req);
    const { id, messageId } = parseParams(req, MessageParams);
    await reactionGate(id, messageId, me);
    await getDb().prepare('DELETE FROM message_reactions WHERE message_id = ? AND user_id = ?').run(messageId, me);
    return { reactions: (await loadReactions([messageId], me)).get(messageId) ?? [] };
  });

  // ── Delivery receipt (iOS notification service extension) ─────────────────

  app.post(
    '/conversations/:id/delivered',
    { config: { rateLimit: { max: 240, timeWindow: '1 minute' } } },
    async (req, reply) => {
      const { id } = parseParams(req, IdParam);
      const q = parseQuery(req, ReceiptQuery);
      const deliveredAt = verifyReceipt(id, q.u, q.exp, q.sig);
      if (deliveredAt == null) throw new AppError(403, 'Forbidden', 'This receipt is not valid.');
      // Monotonic: a late receipt never moves the tick backwards.
      await getDb()
        .prepare(
          `UPDATE conversation_participants
              SET last_delivered_at = GREATEST(COALESCE(last_delivered_at, 0), ?)
            WHERE conversation_id = ? AND user_id = ?`,
        )
        .run(deliveredAt, id, q.u);
      reply.code(204);
      return null;
    },
  );
};

export default routes;
