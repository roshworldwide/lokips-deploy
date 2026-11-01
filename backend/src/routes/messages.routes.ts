import type { FastifyPluginAsync } from 'fastify';
import { renderOrEmpty } from '../lib/notifications/render.js';
import { v3Enabled } from '../lib/notifications/engine.js';
import { trackServer } from '../lib/analytics/track.js';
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
import { activeUserSql } from '../lib/accountStatus.js';
import { effectiveMediaType, safeParse } from '../lib/serializers.js';
import { canMessageSql, messagingCheck, NotAcceptingMessages, PostUnavailable } from '../lib/messaging.js';
import { publishedSql } from './posts.routes.js';
import {
  activityFor,
  conversationRequest,
  previewExtras,
  requestFlags,
  serializeMessages,
  type MessageRow,
} from '../lib/messageView.js';
import { forbidDuringRequest, mediaForSend } from '../lib/messageMedia.js';
import { giphyEnabled, isGiphyMediaUrl } from '../lib/messageGifs.js';
import { makeReceipt } from '../lib/deliveryReceipt.js';
import { getSetting, settingForUsers } from '../lib/settings.js';
import { mutedWordPatterns } from '../lib/mutedWords.js';
import { deleteObject, deletePrivateObject, isPrivateRef } from '../lib/storage.js';

/** The API's own origin, for absolute URLs in responses (voice notes, local media). */
export function apiOrigin(req: { protocol: string; hostname: string }): string {
  return `${req.protocol}://${req.hostname}`;
}

/** Message kinds the composer may only send once a request is accepted. */
const REQUEST_LOCKED_TYPES = new Set(['image', 'video', 'voice', 'file', 'poll', 'gif']);
const MEDIA_TYPES = new Set(['image', 'video', 'voice', 'file']);

/** Length the way people count it (code points), not JS UTF-16 units. */
const chars = (s: string) => [...s].length;

const FindOrCreateBody = z.object({ targetUserId: z.string().min(1).max(128) }).strict();
const DeleteMessageBody = z.object({ scope: z.enum(['me', 'everyone']) }).strict();
export const MessageParams = z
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

/**
 * Every body shape the clients send to POST …/messages:
 *   - legacy text / photo:  {body, mediaUrl?, document?, replyTo?}
 *   - a share:              {body, sharedPostId}
 *   - composer v2 media:    {clientId, type, text, mediaIds:[id], voice?, replyTo?, body,
 *                            mediaUrl?/document? on the legacy-upload fallback}
 *   - a poll:               {clientId, type:'poll', text:'', mediaIds:[], poll, body:''}
 * Unknown keys are dropped rather than refused, so a newer client's extra
 * field never turns a send into a 400.
 */
const SendMessageBody = z
  .object({
    body: z.string().max(5000).default(''),
    text: z.string().max(5000).optional(),
    mediaUrl: z.string().url().max(2048).nullable().optional(),
    document: z.object({ name: z.string().max(255), size: z.number().int().nonnegative() }).optional(),
    replyTo: z.string().min(1).max(128).optional(),
    // Share a post into the thread (migration 049). The optional `body` rides
    // along as the sender's note, which the spec renders as a normal bubble
    // ABOVE the card rather than as a caption inside it.
    sharedPostId: z.string().min(1).max(128).optional(),
    // Composer v2 (migration 064).
    clientId: z.string().trim().min(1).max(64).optional(),
    type: z.enum(['text', 'image', 'video', 'voice', 'file', 'poll', 'gif']).optional(),
    mediaIds: z.array(z.string().min(1).max(2048)).max(1).optional(),
    voice: z
      .object({
        durationSec: z.number().finite().min(0).max(3600).optional(),
        waveform: z.array(z.number().finite()).max(512).optional(),
      })
      .optional(),
    poll: z
      .object({
        question: z.string().max(2000),
        options: z.array(z.string().max(1000)).max(50),
        multiple: z.boolean().default(true),
      })
      .optional(),
  })
  .strip();

export async function ensureParticipant(conversationId: string, userId: string) {
  const ok = await getDb()
    .prepare('SELECT 1 FROM conversation_participants WHERE conversation_id = ? AND user_id = ?')
    .get(conversationId, userId);
  if (!ok) throw Forbidden('not a conversation participant');
}

/** The file name of a message's document attachment, if it has one. */
function documentName(json: string | null): string | null {
  const name = safeParse<{ name?: unknown }>(json)?.name;
  return typeof name === 'string' ? name : null;
}

/** The share card a message carries (`sharedPost` in the message JSON). */
type SharedPost = {
  id: string;
  media: unknown[];
  mediaMeta: unknown[];
  mediaType: string | null;
  content: string;
  author: Record<string, unknown>;
};

/**
 * Hydrate shared posts AS `viewerId` SEES THEM, in ONE query for a whole page
 * rather than per message — a thread of 50 shares would otherwise be 50 round
 * trips through the async facade.
 *
 * A post is left out (so the message carries `sharedPost: null` while
 * `sharedPostId` stays set) whenever the viewer could not open it: deleted,
 * not yet published (a future `scheduled_at`), its author deactivated /
 * pending deletion / deleted, or a block in either direction between the
 * viewer and the author. That is how a client tells "never shared" from "no
 * longer available" — and the send path reuses this exact function, so a share
 * is only accepted when the card would render for the sender AND every
 * recipient.
 */
async function loadSharedPosts(postIds: string[], viewerId: string): Promise<Map<string, SharedPost>> {
  const out = new Map<string, SharedPost>();
  const ids = [...new Set(postIds)];
  if (ids.length === 0) return out;
  const placeholders = ids.map(() => '?').join(', ');
  const rows = (await getDb()
    .prepare(
      `SELECT p.id, p.media_json, p.media_meta_json, p.media_type, p.content,
              u.id AS author_id, u.username, u.name, u.avatar_url, u.is_bot
         FROM posts p JOIN users u ON u.id = p.user_id
        WHERE p.id IN (${placeholders})
          AND p.deleted_at IS NULL
          AND ${publishedSql('p')}
          AND u.deleted_at IS NULL AND ${activeUserSql('u')}
          AND NOT EXISTS (
            SELECT 1 FROM user_blocks b
             WHERE (b.blocker_id = u.id AND b.blocked_id = ?) OR (b.blocker_id = ? AND b.blocked_id = u.id)
          )`,
    )
    .all(...ids, viewerId, viewerId)) as {
    id: string;
    media_json: string | null;
    media_meta_json: string | null;
    media_type: string | null;
    content: string;
    author_id: string;
    username: string;
    name: string;
    avatar_url: string | null;
    is_bot: number;
  }[];
  for (const p of rows) {
    // A malformed JSON column must not break the whole thread.
    const parsed = safeParse<unknown>(p.media_json);
    const media = Array.isArray(parsed) ? parsed : [];
    const meta = safeParse<unknown>(p.media_meta_json);
    out.set(p.id, {
      id: p.id,
      media,
      // Parallel to `media`, entries `{ width, height, duration? }` or null;
      // [] when unknown. Lets the card take the media's shape before loading.
      mediaMeta: Array.isArray(meta) ? meta : [],
      mediaType: effectiveMediaType(p.media_type, media),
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
  return out;
}

/**
 * A "message request" is the sender's first message into a conversation whose
 * recipient does not follow them back. Extracted so the push copy and the
 * tracked event answer the question the same way.
 */
async function isMessageRequest(conversationId: string, senderId: string, messageId: string): Promise<boolean> {
  const db = getDb();
  const others = (await db
    .prepare('SELECT user_id FROM conversation_participants WHERE conversation_id = ? AND user_id <> ?')
    .all(conversationId, senderId)) as { user_id: string }[];
  if (others.length === 0) return false;
  const isFirst = !(await db
    .prepare('SELECT 1 FROM messages WHERE conversation_id = ? AND sender_id = ? AND id <> ? LIMIT 1')
    .get(conversationId, senderId, messageId));
  if (!isFirst) return false;
  // Every other participant would have to follow the sender for this not to
  // be a request; in a 1:1 thread that is simply the one recipient.
  for (const o of others) {
    const follows = await db
      .prepare('SELECT 1 FROM follows WHERE follower_id = ? AND followed_id = ?')
      .get(o.user_id, senderId);
    if (!follows) return true;
  }
  return false;
}

/** Participant stubs for a thread or inbox row. `subscriptionTier` is never "basic" (the live old app decodes it strictly). */
type ParticipantRow = {
  id: string;
  name: string;
  username: string;
  avatar_url: string | null;
  is_bot: number;
  is_verified: number;
  subscription_tier: string | null;
};
function participantJson(p: ParticipantRow) {
  const tier = p.subscription_tier === 'portfolio' || p.subscription_tier === 'bureaucrat' ? p.subscription_tier : 'free';
  return {
    id: p.id,
    name: p.name,
    username: p.username,
    avatar: p.avatar_url,
    isVerified: p.is_verified === 1,
    subscriptionTier: tier,
    ...botBadge(p.is_bot),
  };
}

/** The line a push or notification row shows for a message with no text. */
function kindLine(type: string | undefined): string | null {
  switch (type) {
    case 'image':
      return '📷 Photo';
    case 'video':
      return '📹 Video';
    case 'voice':
      return '🎤 Voice message';
    case 'file':
      return '📎 File';
    case 'poll':
      return '📊 Poll';
    case 'gif':
      return 'GIF';
    default:
      return null;
  }
}

/** One message as `viewer` sees it, from its id (the send answer and the single-message GET). */
export async function loadOneMessage(messageId: string, viewer: string, origin: string): Promise<Record<string, unknown> | null> {
  const row = (await getDb().prepare('SELECT * FROM messages WHERE id = ?').get(messageId)) as MessageRow | undefined;
  if (!row) return null;
  const shared = row.shared_post_id ? await loadSharedPosts([row.shared_post_id], viewer) : new Map();
  const [msg] = await serializeMessages([row], viewer, origin, shared);
  return msg;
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
    // A declined request leaves the decliner's inbox (hidden_at) until the
    // requester writes again.
    const convos = (await db
      .prepare(
        `SELECT c.*, cp.unread_count
         FROM conversations c
         JOIN conversation_participants cp ON cp.conversation_id = c.id AND cp.user_id = ?
         WHERE cp.hidden_at IS NULL
         ORDER BY c.last_message_at DESC LIMIT 200`,
      )
      .all(me)) as {
      id: string;
      created_at: number;
      last_message_at: number;
      unread_count: number;
      request_from: string | null;
      request_status: string | null;
    }[];

    // Muted words with the "message requests" scope hide a request whose
    // messages contain one.
    const requestPatterns = await mutedWordPatterns(me, 'message_requests');
    const all = await Promise.all(convos.map(async (c) => {
      const flags = await requestFlags(c, me);
      if (
        flags.incomingRequest &&
        requestPatterns.length > 0 &&
        (await db
          .prepare('SELECT 1 FROM messages WHERE conversation_id = ? AND sender_id <> ? AND body ILIKE ANY (?::text[]) LIMIT 1')
          .get(c.id, me, requestPatterns))
      ) {
        return null;
      }
      const participants = (await db
        .prepare(
          `SELECT u.id, u.name, u.username, u.avatar_url, u.is_bot, u.is_verified, u.subscription_tier
           FROM conversation_participants cp JOIN users u ON u.id = cp.user_id
           WHERE cp.conversation_id = ?`,
        )
        .all(c.id)) as ParticipantRow[];
      // The media/share columns let the inbox label a body-less message
      // ("Photo", "Shared a clip") instead of guessing — clients used to call
      // every empty body a photo, so a shared clip read as "📷 Photo".
      //
      // The preview is the newest message the VIEWER hasn't deleted "for me"
      // (the thread hides those, so the inbox row must too). `deleted_for_json`
      // is a JSON array of ids written only by this file; matching the quoted
      // id as a substring needs no ::jsonb cast, so one malformed row can't
      // fail the whole inbox.
      const lastMsg = (await db
        .prepare(
          `SELECT m.id, m.body, m.sender_id, m.created_at, m.media_url, m.document_json, m.shared_post_id,
                  m.deleted_for_everyone, m.type, m.voice_json, m.media_id, m.drop_mention_json,
                  p.media_type AS shared_post_media_type, p.media_json AS shared_post_media_json,
                  pu.username AS shared_post_author,
                  (p.id IS NOT NULL AND p.deleted_at IS NULL) AS shared_post_alive
             FROM messages m
             LEFT JOIN posts p ON p.id = m.shared_post_id
             LEFT JOIN users pu ON pu.id = p.user_id
            WHERE m.conversation_id = ? AND strpos(m.deleted_for_json, ?) = 0
            ORDER BY m.created_at DESC, m.id DESC LIMIT 1`,
        )
        .get(c.id, JSON.stringify(me))) as
        | {
            id: string;
            body: string;
            sender_id: string;
            created_at: number;
            media_url: string | null;
            document_json: string | null;
            shared_post_id: string | null;
            deleted_for_everyone: number;
            type: string | null;
            voice_json: string | null;
            media_id: string | null;
            drop_mention_json: string | null;
            shared_post_media_type: string | null;
            shared_post_media_json: string | null;
            shared_post_author: string | null;
            shared_post_alive: boolean | null;
          }
        | undefined;
      // Deleted for everyone = a tombstone: the row says only that, whatever it
      // carried (rows wiped before 2026-10-05 may still hold a shared_post_id).
      const wiped = lastMsg?.deleted_for_everyone === 1;
      const sharedType =
        wiped || !lastMsg?.shared_post_id
          ? null
          : effectiveMediaType(lastMsg.shared_post_media_type, safeParse<unknown>(lastMsg.shared_post_media_json));
      return {
        id: c.id,
        createdAt: c.created_at,
        lastMessageAt: c.last_message_at,
        unreadCount: c.unread_count,
        participants: participants.map(participantJson),
        // Real JSON booleans: the app fails the whole inbox on a 1/0 here.
        pendingRequest: flags.pendingRequest,
        incomingRequest: flags.incomingRequest,
        lastMessage: lastMsg
          ? {
              body: wiped ? '' : lastMsg.body,
              senderId: lastMsg.sender_id,
              createdAt: lastMsg.created_at,
              // Additive (shipped clients ignore them). sharedPostMediaType is
              // normalised like every post's mediaType (a NULL stored type is
              // read off the first URL). Unlike the thread's `sharedPost` it is
              // NOT gated on the viewer being able to open the post: deleting a
              // post is a soft delete that keeps its media, so a deleted or
              // no-longer-openable clip still reads "Shared a clip". It is null
              // only when the post row is gone (FK SET NULL, which nulls
              // sharedPostId too) or no type can be read off it (none stored,
              // no recognisable media URL — e.g. a text post).
              mediaUrl: wiped ? null : lastMsg.media_url,
              sharedPostId: wiped ? null : lastMsg.shared_post_id,
              sharedPostMediaType: sharedType,
              documentName: wiped ? null : documentName(lastMsg.document_json),
              deletedForEveryone: wiped,
              // Messages v2 preview fields (type, voiceDurationSec, fileName,
              // pollQuestion, shared, dropMention).
              ...(wiped
                ? {}
                : await previewExtras({
                    ...lastMsg,
                    shared_post_media_type: sharedType,
                  })),
            }
          : null,
      };
    }));
    return { conversations: all.filter((c) => c !== null) };
  });

  app.post('/conversations', { preHandler: requireUser }, async (req, reply) => {
    const me = currentUserId(req);
    const { targetUserId } = parseBody(req, FindOrCreateBody);
    if (targetUserId === me) throw BadRequest('cannot dm yourself');
    const db = getDb();
    // The shared rule (lib/messaging.ts) — the same one /share-recipients
    // filters with, so the list never offers someone this then refuses.
    const target = await messagingCheck(me, targetUserId);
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
    // therefore runs BEFORE the permission checks below. (A SHARE into that
    // thread is re-checked at send time — see POST …/messages.)
    if (existing) return { conversationId: existing.id, created: false };

    switch (target.refusal) {
      // A block severs messaging in both directions, and takes precedence over
      // every other rule (including an already-permissive privacy setting).
      case 'blocked':
        throw new AppError(403, 'Blocked', 'You can no longer message this account');
      // Deactivated, pending deletion, or deleted: nobody can start a thread.
      case 'inactive':
        throw NotAcceptingMessages();
      case 'messages_off':
        throw Forbidden('user is not accepting messages');
      // Only people the TARGET follows may start a chat with them.
      case 'following_only':
        throw new AppError(403, 'MessagesFollowingOnly', `@${target.username} doesn't allow messages from everyone`, {
          username: target.username,
        });
      // Only the TARGET's followers may start a chat with them — which is also
      // what a private account is, whatever it has stored.
      case 'followers_only':
        throw new AppError(403, 'MessagesFollowersOnly', `Follow @${target.username} to send a message`, {
          username: target.username,
        });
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
   * video screen (spec "Send video & inbox share v2" §4), and the New message
   * suggestions.
   *
   * This is NOT `/search?type=users`. That endpoint ranks by verification and
   * account age and applies no messaging rules at all, so it happily lists
   * people who cannot be messaged. Showing an ineligible account here and then
   * rejecting the send is exactly the failure §5 is written to prevent.
   *
   * Eligibility is `canMessageSql` (lib/messaging.ts) — the very predicate
   * `POST /conversations` and a share send evaluate — so a listed row can always
   * be sent to.
   *
   * > **Private accounts — decided 2026-10-05 (P-a).** The spec's §4 hides
   * > "private accounts that do not follow the sender", while the send rule has
   * > always been "only this user's followers may message them" (the sender
   * > follows them) — opposite directions. Product resolved it as BOTH: a
   * > private account is listed only when it and the sender follow each other,
   * > and sending to one still requires the sender to follow it. The list is
   * > therefore a subset of what the send API accepts, never wider.
   */
  app.get('/share-recipients', { preHandler: requireUser }, async (req) => {
    const me = currentUserId(req);
    const q = parseQuery(req, ShareRecipientsQuery);

    const eligible = canMessageSql(me, 'u');
    // Placeholder order = text order: the LEFT JOIN, `u.id <> ?`, the shared
    // eligibility fragment, then the search terms.
    const params: unknown[] = [me, me, ...eligible.params];
    let search = '';
    const term = q.q?.trim();
    if (term) {
      // A typed `%` or `_` is a character to find, not a wildcard: "a_b" must
      // not match "axb", and "%" alone must not list everyone.
      const like = `%${term.replace(/[\\%_]/g, '\\$&')}%`;
      search = " AND (u.username ILIKE ? ESCAPE '\\' OR u.name ILIKE ? ESCAPE '\\')";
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
        `SELECT e.id, e.name, e.username, e.avatar_url, e.is_bot, e.is_verified, e.follows_me, e.subscription_tier
         FROM (
           SELECT u.id, u.name, u.username, u.avatar_url, u.is_bot, u.is_verified, u.subscription_tier,
                  CASE WHEN f_them_me.follower_id IS NOT NULL THEN 1 ELSE 0 END AS follows_me
           FROM users u
           -- they follow me → ranks them first (and is the list-only half of
           -- the private-account rule below)
           LEFT JOIN follows f_them_me ON f_them_me.follower_id = u.id AND f_them_me.followed_id = ?
           WHERE u.id <> ?
             AND ${eligible.sql}
             -- List-only (P-a): a private account also has to follow the
             -- sender, i.e. the two follow each other. The send API needs only
             -- the sender to follow it, which the fragment above already checks.
             AND (u.is_private = 0 OR f_them_me.follower_id IS NOT NULL)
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
      subscription_tier: string | null;
    }[];

    const last = rows[rows.length - 1];
    return {
      recipients: rows.map((r) => ({
        id: r.id,
        name: r.name,
        username: r.username,
        avatar: r.avatar_url,
        isVerified: r.is_verified === 1,
        // Required by the iOS app (builds 51+) — a missing key fails the
        // whole list. Its decoder reads any string (or null) leniently.
        plan: r.subscription_tier ?? 'free',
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
      .all(...params, q.limit)) as MessageRow[];

    // Cards the viewer can't open come back null (loadSharedPosts), with
    // `sharedPostId` kept so the client renders "no longer available".
    const sharedPosts = await loadSharedPosts(
      rows.filter((r) => r.deleted_for_everyone !== 1).map((r) => r.shared_post_id).filter((v): v is string => !!v),
      me,
    );
    const next = rows.length === q.limit ? encodeCursor(rows[rows.length - 1].created_at, rows[rows.length - 1].id) : null;
    // Participants travel with the thread so a brand-new (message-less)
    // conversation can paint its header immediately, instead of the client
    // waiting for the inbox list to be primed (which showed "Conversation" + "?").
    const participants = (await getDb()
      .prepare(
        `SELECT u.id, u.name, u.username, u.avatar_url, u.is_bot, u.is_verified, u.subscription_tier, cp.last_delivered_at
         FROM conversation_participants cp JOIN users u ON u.id = cp.user_id
         WHERE cp.conversation_id = ?`,
      )
      .all(id)) as (ParticipantRow & { last_delivered_at: number | null })[];

    const conv = await conversationRequest(id);
    const flags = conv ? await requestFlags(conv, me) : { pendingRequest: false, incomingRequest: false };
    // Typing / recording: not during a request, not across a block, and not
    // for someone who turned their own indicator off ("you won't see theirs
    // either").
    let activity: { userId: string; state: string }[] = [];
    if (!flags.pendingRequest && !flags.incomingRequest && (await getSetting<boolean>(me, 'messages.typing_indicator')) !== false) {
      const others = participants.filter((p) => p.id !== me).map((p) => p.id);
      let blocked = false;
      for (const o of others) if (await isBlockedEitherWay(me, o)) blocked = true;
      if (!blocked) activity = activityFor(id, me);
    }

    const visible = rows.filter((r) => !safeIdList(r.deleted_for_json).includes(me));
    // "Delete for me" hides the row for that user only; "delete for
    // everyone" keeps a tombstone both sides render as "This message was
    // deleted" (WhatsApp behaviour).
    const messages = await serializeMessages(visible, me, apiOrigin(req), sharedPosts);
    return {
      participants: participants.map((p) => ({
        ...participantJson(p),
        // Lets the sender derive per-message ticks: read (readAt set) →
        // delivered (createdAt <= other's lastDeliveredAt) → sent.
        lastDeliveredAt: p.last_delivered_at ?? 0,
      })),
      messages: messages.reverse(),
      nextCursor: next,
      pendingRequest: flags.pendingRequest,
      incomingRequest: flags.incomingRequest,
      activity,
    };
  });

  app.post('/conversations/:id/messages', { preHandler: requireUser }, async (req, reply) => {
    const me = currentUserId(req);
    const { id: conversationId } = parseParams(req, IdParam);
    await ensureParticipant(conversationId, me);
    const body = parseBody(req, SendMessageBody);
    const db = getDb();
    const origin = apiOrigin(req);

    // Idempotency (composer v2): the same clientId from the same sender is the
    // same message — answer the first one again instead of storing a second.
    if (body.clientId) {
      const prior = (await db
        .prepare('SELECT id, conversation_id FROM messages WHERE sender_id = ? AND client_id = ?')
        .get(me, body.clientId)) as { id: string; conversation_id: string } | undefined;
      if (prior) {
        if (prior.conversation_id !== conversationId) throw BadRequest('clientId was already used in another conversation');
        reply.code(200);
        return { message: await loadOneMessage(prior.id, me, origin) };
      }
    }

    const others = (await db
      .prepare('SELECT user_id FROM conversation_participants WHERE conversation_id = ? AND user_id <> ?')
      .all(conversationId, me)) as { user_id: string }[];

    // What the message is. `text` and `body` carry the same caption; `body` is
    // what every client reads back.
    const type = body.type;
    const note0 = (body.text ?? body.body) || body.body;
    let mediaUrl: string | null = body.mediaUrl ?? null;
    let documentJson: string | null = body.document ? JSON.stringify(body.document) : null;
    let mediaId: string | null = null;
    let voiceJson: string | null = null;
    let poll: { question: string; options: string[]; multiple: boolean } | null = null;

    if (type && MEDIA_TYPES.has(type)) {
      const ref = body.mediaIds?.[0];
      if (!ref) throw BadRequest('mediaIds is required for a media message');
      if (/^https?:\/\//i.test(ref)) {
        // The legacy-upload fallback: the "id" is the /uploads URL itself.
        if (type === 'image' || type === 'video') mediaUrl = mediaUrl ?? ref;
        else {
          mediaUrl = mediaUrl ?? ref;
          if (!body.document) throw BadRequest('a document {name, size} is required for this attachment');
        }
      } else {
        const m = await mediaForSend(ref, me, conversationId, type as 'image' | 'video' | 'voice' | 'file');
        mediaId = m.id;
        if (type === 'image' || type === 'video') mediaUrl = m.storage_ref;
        // A voice note or file is private: the app downloads it through the
        // authenticated voice / file endpoints, never a bare URL.
        if (type === 'voice' || type === 'file') mediaUrl = null;
        if (type === 'file') documentJson = JSON.stringify({ name: m.name ?? 'file', size: Number(m.size_bytes) });
      }
      if (type === 'voice') {
        // Bounded, never refused: a retry after a relaunch has no voice block.
        const d = body.voice?.durationSec;
        const duration = typeof d === 'number' && Number.isFinite(d) ? Math.min(Math.max(d, 0), 600) : 0;
        const wave = (body.voice?.waveform ?? []).slice(0, 64).map((n) => Math.min(100, Math.max(0, Math.round(n))));
        voiceJson = JSON.stringify({ durationSec: Math.round(duration * 100) / 100, waveform: wave });
      }
    } else if (type === 'poll') {
      if (!body.poll) throw BadRequest('poll is required for a poll message');
      const question = body.poll.question.trim();
      if (question.length === 0 || chars(question) > 200) throw BadRequest('The question must be 1–200 characters.');
      const seen = new Set<string>();
      const options: string[] = [];
      for (const raw of body.poll.options) {
        const o = raw.trim();
        if (o.length === 0 || chars(o) > 100) throw BadRequest('Each option must be 1–100 characters.');
        const k = o.toLocaleLowerCase();
        if (seen.has(k)) continue;
        seen.add(k);
        options.push(o);
      }
      if (options.length < 2 || options.length > 12) throw BadRequest('A poll needs 2 to 12 different options.');
      poll = { question, options, multiple: body.poll.multiple };
    } else if (type === 'gif') {
      // A GIF is the picker's own `url` (GIPHY's media CDN, never an arbitrary
      // host), stored like any image URL and played straight from there.
      if (!giphyEnabled()) throw new AppError(503, 'GifsUnavailable', 'GIFs are not available.');
      if (!mediaUrl || !isGiphyMediaUrl(mediaUrl)) throw BadRequest('A GIF must come from the GIF picker.');
    }
    if (type && note0 && chars(note0) > 2000 && type !== 'text') throw BadRequest('A caption can be at most 2000 characters.');

    // A SHARE is re-checked against the recipient's CURRENT settings even in
    // an established thread (decision P-b, 2026-10-05): the Send screen lists
    // people by those settings, so a setting changed after the list loaded must
    // fail the send with the exact copy the clients show, rather than slip a
    // share through a grandfathered thread. Plain DMs keep the grandfathering.
    let sharedPost: SharedPost | null = null;
    if (body.sharedPostId) {
      // Nobody left to receive it (their account is gone) is a refusal too.
      if (others.length === 0) throw NotAcceptingMessages();
      for (const o of others) {
        const target = await messagingCheck(me, o.user_id);
        if (!target || target.refusal) throw NotAcceptingMessages();
      }
      // The card must open for the sender AND every recipient — the same rule
      // that hydrates it, so a share can't be accepted and then render as a
      // dead card. (A deleted post used to reach the FK as a 500, and a
      // soft-deleted one was accepted and stayed broken forever.)
      const card = (await loadSharedPosts([body.sharedPostId], me)).get(body.sharedPostId);
      if (!card) throw PostUnavailable();
      for (const o of others) {
        if (!(await loadSharedPosts([body.sharedPostId], o.user_id)).has(body.sharedPostId)) throw PostUnavailable();
      }
      sharedPost = card;
    }
    // A block stops further messages even in an already-established thread —
    // this is the one rule that overrides the grandfathering above.
    for (const o of others) {
      if (await isBlockedEitherWay(me, o.user_id)) {
        throw new AppError(403, 'Blocked', 'You can no longer message this account');
      }
    }

    // A share's note is optional; a whitespace-only one is no note at all, so
    // it can't render as an empty bubble above the card or win the inbox label.
    const note = sharedPost && note0.trim().length === 0 ? '' : note0;
    const hasContent = note.trim().length > 0 || !!mediaUrl || !!documentJson || !!mediaId || !!poll || !!sharedPost;
    if (!hasContent) throw BadRequest('message must have content, media, a document, or a shared post');

    // Message requests (migration 064). Until the recipient accepts, replies or
    // follows back, the requester may send text only — unless the recipient
    // allows media from people they don't follow.
    const conv = await conversationRequest(conversationId);
    const flags = conv ? await requestFlags(conv, me) : { pendingRequest: false, incomingRequest: false };
    if (flags.pendingRequest && (type && REQUEST_LOCKED_TYPES.has(type))) {
      const allowMedia =
        type !== 'poll' &&
        (await settingForUsers(others.map((o) => o.user_id), 'messages.media_from_non_followers'))
          .values()
          .next().value === true;
      if (!allowMedia) throw forbidDuringRequest();
    }

    // A reply that points outside this thread would break the foreign key.
    let replyTo: string | null = body.replyTo ?? null;
    if (replyTo) {
      const ok = await db.prepare('SELECT 1 FROM messages WHERE id = ? AND conversation_id = ?').get(replyTo, conversationId);
      if (!ok) replyTo = null;
    }

    const messageId = makeId('msg');
    const now = Date.now();
    const storedType = type && type !== 'text' ? type : type === 'text' ? 'text' : null;

    try {
      await db.transaction(async () => {
        await db.prepare(
          `INSERT INTO messages (id, conversation_id, sender_id, body, media_url, document_json, reply_to, shared_post_id,
                                 created_at, client_id, type, media_id, voice_json)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        ).run(
          messageId,
          conversationId,
          me,
          note,
          mediaUrl,
          documentJson,
          replyTo,
          sharedPost?.id ?? null,
          now,
          body.clientId ?? null,
          storedType,
          mediaId,
          voiceJson,
        );
        if (mediaId) {
          // Conditional, so two sends racing with the same upload can't both attach it.
          const attached = await db
            .prepare(`UPDATE message_media SET status = 'attached', message_id = ? WHERE id = ? AND status = 'uploaded'`)
            .run(messageId, mediaId);
          if (attached.changes !== 1) throw new AppError(409, 'MediaAlreadySent', 'This attachment was already sent.');
        }
        if (poll) {
          await db
            .prepare('INSERT INTO message_polls (message_id, question, multiple) VALUES (?, ?, ?)')
            .run(messageId, poll.question, poll.multiple);
          for (const [i, text] of poll.options.entries()) {
            await db
              .prepare('INSERT INTO message_poll_options (id, message_id, position, text) VALUES (?, ?, ?, ?)')
              .run(makeId('opt'), messageId, i, text);
          }
        }

        // Request bookkeeping.
        const isFirstMessage = !(await db
          .prepare('SELECT 1 FROM messages WHERE conversation_id = ? AND id <> ? LIMIT 1')
          .get(conversationId, messageId));
        if (conv && !conv.request_status && isFirstMessage && others.length > 0) {
          // A brand-new thread to someone who doesn't follow the sender opens
          // as a request. Older threads stay grandfathered (status NULL).
          let followedByAll = true;
          for (const o of others) {
            if (!(await db.prepare('SELECT 1 FROM follows WHERE follower_id = ? AND followed_id = ?').get(o.user_id, me))) {
              followedByAll = false;
            }
          }
          if (!followedByAll) {
            await db
              .prepare(`UPDATE conversations SET request_from = ?, request_status = 'pending' WHERE id = ?`)
              .run(me, conversationId);
          }
        } else if (conv && conv.request_from && conv.request_from !== me && conv.request_status === 'pending') {
          // The recipient replying is an acceptance.
          await db.prepare(`UPDATE conversations SET request_status = 'accepted' WHERE id = ?`).run(conversationId);
        } else if (conv && conv.request_from === me && conv.request_status === 'declined') {
          // Writing again after a decline brings the chat back, as a request.
          await db.prepare(`UPDATE conversations SET request_status = 'pending' WHERE id = ?`).run(conversationId);
        }
        // Any new message unhides the thread for everyone.
        await db.prepare('UPDATE conversation_participants SET hidden_at = NULL WHERE conversation_id = ?').run(conversationId);

        // A DM share counts on the post like any other share (its `shares`
        // number), attributed to the 'dm' channel.
        if (sharedPost) {
          await db
            .prepare('INSERT INTO post_shares (post_id, user_id, channel, created_at) VALUES (?, ?, ?, ?)')
            .run(sharedPost.id, me, 'dm', now);
        }
        await db.prepare('UPDATE conversations SET last_message_at = ? WHERE id = ?').run(now, conversationId);
        await db.prepare(
          'UPDATE conversation_participants SET unread_count = unread_count + 1 WHERE conversation_id = ? AND user_id <> ?',
        ).run(conversationId, me);

        // notify each other participant
        const meRow = (await db.prepare('SELECT name, username, avatar_url FROM users WHERE id = ?').get(me)) as
          | { name: string; username: string; avatar_url: string | null }
          | undefined;
        const senderName = meRow?.name ?? 'Someone';
        // A share with no note says what arrived — "sent you a message" over an
        // empty preview told the recipient nothing.
        const isClip = sharedPost?.mediaType === 'video';
        const shareLine = sharedPost && note.length === 0 ? `${senderName} shared ${isClip ? 'a clip' : 'a post'} with you` : null;
        const contentLine = note.length > 0 ? note : kindLine(type);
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
              messagePreview: shareLine ?? (contentLine ?? '').slice(0, 200),
              // Additive: lets a client open the shared post from the row.
              ...(sharedPost ? { sharedPostId: sharedPost.id } : {}),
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
            const isFirstFromMe = !(await db
              .prepare('SELECT 1 FROM messages WHERE conversation_id = ? AND sender_id = ? AND id <> ? LIMIT 1')
              .get(conversationId, me, messageId));
            const isRequest = !recipientFollowsSender && isFirstFromMe;

            // The v3 engine sends this type from its own trigger. Firing both would
            // push the same event twice during the rollout, so the v2 path runs
            // only while the engine is off.
            if (!v3Enabled()) {
              void pushTo(o.user_id, {
                title: shareLine ?? (isRequest ? `${senderName} sent a message request` : senderName),
                body: isRequest
                  ? renderOrEmpty('message_request', 'A', { name: senderName }).body
                  : shareLine
                    ? isClip
                      ? 'Tap to watch.'
                      : 'Tap to see.'
                    : contentLine
                      ? contentLine.slice(0, 60)
                      : 'sent you a message',
                type: isRequest ? 'message_request' : 'message',
                category: 'dm',
                conversationId,
                actorId: me,
                // Lets the iOS notification extension post the delivered tick.
                deliveryReceipt: makeReceipt(conversationId, o.user_id, now),
              });
            }
          }
        }
      })();
    } catch (err) {
      // Two sends with the same clientId racing: the loser answers the winner.
      if (body.clientId && (err as { code?: string })?.code === '23505') {
        const prior = (await db
          .prepare('SELECT id FROM messages WHERE sender_id = ? AND client_id = ?')
          .get(me, body.clientId)) as { id: string } | undefined;
        if (prior) {
          reply.code(200);
          return { message: await loadOneMessage(prior.id, me, origin) };
        }
      }
      throw err;
    }

    // After commit (section 4.1). No message text and no recipient list -
    // section 5.4 allows the conversation id and nothing more.
    const noteLen = note.trim().length;
    trackServer(
      'message_sent',
      me,
      {
        conversation_id: conversationId,
        // Recomputed here rather than reused from the loop above, which runs
        // per recipient and only inside the not-muted branch.
        is_request: await isMessageRequest(conversationId, me, messageId),
        has_media: !!mediaUrl || !!mediaId || !!sharedPost,
        length_bucket:
          noteLen < 50 ? 'under_50' : noteLen < 280 ? '50_280' : noteLen <= 1000 ? '280_1000' : 'over_1000',
      },
      req,
    );

    reply.code(201);
    return { message: await loadOneMessage(messageId, me, origin) };
  });

  /**
   * DELETE a message, WhatsApp-style.
   *   scope=me       — hides it for the caller only (adds them to
   *                    `deleted_for_json`); the other side is unaffected.
   *   scope=everyone — tombstones it for both sides; only the SENDER may do
   *                    this, and the UI renders "This message was deleted".
   *                    Its attachment, poll and reactions go with it.
   */
  app.post('/conversations/:id/messages/:messageId/delete', { preHandler: requireUser }, async (req) => {
    const me = currentUserId(req);
    const { id, messageId } = parseParams(req, MessageParams);
    await ensureParticipant(id, me);
    const { scope } = parseBody(req, DeleteMessageBody);
    const db = getDb();
    const row = (await db
      .prepare('SELECT sender_id, deleted_for_json, media_id FROM messages WHERE id = ? AND conversation_id = ?')
      .get(messageId, id)) as { sender_id: string; deleted_for_json: string; media_id: string | null } | undefined;
    if (!row) throw NotFound('message');

    if (scope === 'everyone') {
      if (row.sender_id !== me) throw Forbidden('you can only delete your own messages for everyone');
      const media = row.media_id
        ? ((await db.prepare('SELECT storage_ref FROM message_media WHERE id = ?').get(row.media_id)) as
            | { storage_ref: string | null }
            | undefined)
        : undefined;
      await db.transaction(async () => {
        // The share goes too: a tombstone carries nothing but the fact of it.
        await db
          .prepare(
            `UPDATE messages SET deleted_for_everyone = 1, body = '', media_url = NULL, document_json = NULL,
                    shared_post_id = NULL, voice_json = NULL, drop_mention_json = NULL
              WHERE id = ?`,
          )
          .run(messageId);
        await db.prepare('DELETE FROM message_reactions WHERE message_id = ?').run(messageId);
        await db.prepare('DELETE FROM message_polls WHERE message_id = ?').run(messageId);
        await db.prepare('DELETE FROM message_poll_options WHERE message_id = ?').run(messageId);
        if (row.media_id) await db.prepare('DELETE FROM message_media WHERE id = ?').run(row.media_id);
      })();
      // The bytes too, best effort, once the row no longer points at them.
      if (media?.storage_ref) {
        const ref = media.storage_ref;
        void (isPrivateRef(ref) ? deletePrivateObject(ref) : deleteObject(ref)).catch(() => {});
      }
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
    // The unread badge clears either way. The "seen" tick is withheld while
    // the chat is still a request (reading a request isn't answering it), and
    // when the reader has turned read receipts off.
    const conv = await conversationRequest(id);
    const flags = conv ? await requestFlags(conv, me) : { pendingRequest: false, incomingRequest: false };
    const receipts = !flags.incomingRequest && (await getSetting<boolean>(me, 'messages.read_receipts')) !== false;
    await db.transaction(async () => {
      await db.prepare('UPDATE conversation_participants SET unread_count = 0 WHERE conversation_id = ? AND user_id = ?').run(id, me);
      if (receipts) {
        await db.prepare('UPDATE messages SET read_at = ? WHERE conversation_id = ? AND sender_id <> ? AND read_at IS NULL').run(now, id, me);
      }
    })();
    return { ok: true };
  });
};

export default routes;
