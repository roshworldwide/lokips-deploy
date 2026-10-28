import type { FastifyPluginAsync } from 'fastify';
import { trackServer } from '../lib/analytics/track.js';
import { z } from 'zod';
import { getDb } from '../db.js';
import { currentUserId, requireUser } from '../auth/middleware.js';
import { BadRequest, NotFound } from '../lib/errors.js';
import { parseBody, parseParams, parseQuery, IdParam } from '../lib/validate.js';
import { recordAction } from '../lib/campaigns.js';
import { decodeCursor, encodeCursor } from '../lib/paginate.js';
import { activeUserSql } from '../lib/accountStatus.js';
import { actorBotBadge } from '../bots/badge.js';
import { effectiveMediaType, safeParse } from '../lib/serializers.js';

const ListQuery = z
  .object({
    filter: z.enum(['all', 'interactions', 'comments', 'follows', 'messages', 'updates']).default('all'),
    cursor: z.string().optional(),
    limit: z.coerce.number().int().min(1).max(100).default(20),
  })
  .strict();

const FILTER_TYPES: Record<string, string[]> = {
  all: [],
  interactions: ['like', 'repost', 'tool_like'],
  comments: ['comment', 'reply', 'mention', 'drop_mention'],
  follows: ['follow', 'follow_request', 'follow_accepted'],
  messages: ['message'],
  // Product nudges from lib/campaigns.ts. They have no actor, so they belong
  // in none of the social filters above; 'all' still includes them.
  updates: ['campaign'],
};

type NotifRow = {
  id: string;
  user_id: string;
  actor_id: string | null;
  type: string;
  post_id: string | null;
  tool_id: string | null;
  club_id: string | null;
  conversation_id: string | null;
  payload_json: string;
  is_read: number;
  created_at: number;
  actor_is_bot: number | null;
  actor_name: string | null;
  actor_username: string | null;
  actor_is_verified: number | null;
  actor_plan: string | null;
  actor_avatar: string | null;
  post_media_json: string | null;
  post_media_type: string | null;
};

/** The post's first photo — the row's thumbnail. Videos have no still to show. */
function postThumb(mediaJson: string | null, mediaType: string | null): string | null {
  const media = safeParse<unknown[]>(mediaJson) ?? [];
  const first = media[0];
  if (typeof first !== 'string' || effectiveMediaType(mediaType, media) === 'video') return null;
  return first;
}


/** Section 2.8. Every key is a column on `notification_prefs`. */
const NotificationPrefsBody = z
  .object({
    messages: z.boolean().optional(),
    followers: z.boolean().optional(),
    likes: z.boolean().optional(),
    replies: z.boolean().optional(),
    reposts: z.boolean().optional(),
    mentions: z.boolean().optional(),
    drops: z.boolean().optional(),
    opinions: z.boolean().optional(),
    activity: z.boolean().optional(),
    reminders: z.boolean().optional(),
    account: z.boolean().optional(),
  })
  .strict();

const routes: FastifyPluginAsync = async (app) => {
  app.get('/', { preHandler: requireUser }, async (req) => {
    const me = currentUserId(req);
    const q = parseQuery(req, ListQuery);
    const types = FILTER_TYPES[q.filter];
    const db = getDb();
    const params: unknown[] = [me];
    let where = 'user_id = ?';
    if (types.length) {
      where += ` AND type IN (${types.map(() => '?').join(',')})`;
      params.push(...types);
    }
    const cur = decodeCursor(q.cursor);
    if (cur) {
      // Older notifications come next: created_at strictly less than the cursor's,
      // or equal-and-id-less so we don't repeat the boundary row.
      where += ' AND (created_at < ? OR (created_at = ? AND id < ?))';
      params.push(cur.createdAt, cur.createdAt, cur.id);
    }
    // Notifications FROM a deactivated / pending-deletion account disappear
    // from everyone else's feed — their like on your post stops showing while
    // they are hidden, and reappears if they come back.
    // The actor's bot flag is read here, not frozen into payload_json when the
    // row is written, so the badge follows bot_settings for old rows too.
    // The actor's name/handle/avatar are read live too: payload_json froze
    // them at write time, and a missing name there is what rendered
    // "Unknown User" (and a rename never showed).
    // (Scalar subqueries, not a JOIN: the WHERE/ORDER BY below use bare
    // column names that `users` shares.)
    const actorCol = (col: string) => `(SELECT ab.${col} FROM users ab WHERE ab.id = notifications.actor_id)`;
    // The post's media too, for the row thumbnail (live posts only).
    const postCol = (col: string) =>
      `(SELECT pp.${col} FROM posts pp WHERE pp.id = notifications.post_id AND pp.deleted_at IS NULL)`;
    const sql = `SELECT notifications.*, ${actorCol('is_bot')} AS actor_is_bot, ${actorCol('name')} AS actor_name,
               ${actorCol('username')} AS actor_username, ${actorCol('avatar_url')} AS actor_avatar,
               ${actorCol('is_verified')} AS actor_is_verified, ${actorCol('subscription_tier')} AS actor_plan,
               ${postCol('media_json')} AS post_media_json, ${postCol('media_type')} AS post_media_type
        FROM notifications
        WHERE ${where}
          AND (actor_id IS NULL OR EXISTS (
                SELECT 1 FROM users au
                 WHERE au.id = notifications.actor_id
                   AND ${activeUserSql('au')}))
        ORDER BY created_at DESC, id DESC LIMIT ?`;
    params.push(q.limit);
    const rows = (await db.prepare(sql).all(...params)) as NotifRow[];
    const nextCursor =
      rows.length === q.limit ? encodeCursor(rows[rows.length - 1].created_at, rows[rows.length - 1].id) : null;
    return {
      notifications: rows.map((r) => ({
        id: r.id,
        type: r.type,
        actorId: r.actor_id,
        ...actorBotBadge(r.actor_is_bot),
        postId: r.post_id,
        toolId: r.tool_id,
        clubId: r.club_id,
        conversationId: r.conversation_id,
        payload: {
          ...JSON.parse(r.payload_json),
          ...(r.actor_username
            ? {
                userName: r.actor_name || r.actor_username,
                userHandle: r.actor_username,
                userAvatar: r.actor_avatar,
                // The actor's badges next to their name (iOS builds 51+).
                userIsVerified: Number(r.actor_is_verified) === 1,
                userPlan: r.actor_plan ?? 'free',
              }
            : {}),
          ...(postThumb(r.post_media_json, r.post_media_type) ? { postImage: postThumb(r.post_media_json, r.post_media_type) } : {}),
        },
        isRead: !!r.is_read,
        createdAt: r.created_at,
      })),
      nextCursor,
    };
  });

  /**
   * Notification preferences - section 2.8 of "Lokips - Notifications v3".
   *
   * One toggle per row in the spec's table. Preferences control PUSH only:
   * exempt and activity notifications still reach the in-app list, which is
   * why turning "Likes" off quiets the phone without hiding who liked your
   * post when you next open the app.
   *
   * Security (`tx_password_changed`) has no toggle and no column, by design.
   */
  app.get('/prefs', { preHandler: requireUser }, async (req) => {
    const userId = currentUserId(req);
    const row = (await getDb()
      .prepare('SELECT * FROM notification_prefs WHERE user_id = ?')
      .get(userId)) as Record<string, unknown> | undefined;
    // No row means the user has never opened Settings, which is every toggle
    // on - the same answer the column defaults give.
    return {
      prefs: {
        messages: row ? row.messages !== false : true,
        followers: row ? row.followers !== false : true,
        likes: row ? row.likes !== false : true,
        replies: row ? row.replies !== false : true,
        reposts: row ? row.reposts !== false : true,
        mentions: row ? row.mentions !== false : true,
        drops: row ? row.drops !== false : true,
        opinions: row ? row.opinions !== false : true,
        activity: row ? row.activity !== false : true,
        reminders: row ? row.reminders !== false : true,
        account: row ? row.account !== false : true,
      },
    };
  });

  app.patch('/prefs', { preHandler: requireUser }, async (req) => {
    const userId = currentUserId(req);
    const body = parseBody(req, NotificationPrefsBody);
    const entries = Object.entries(body).filter(([, v]) => v !== undefined) as [string, boolean][];
    if (entries.length === 0) return { ok: true };

    const cols = entries.map(([k]) => k);
    const vals = entries.map(([, v]) => v);
    await getDb()
      .prepare(
        `INSERT INTO notification_prefs (user_id, ${cols.join(', ')}, updated_at)
         VALUES (?, ${cols.map(() => '?').join(', ')}, ?)
         ON CONFLICT (user_id) DO UPDATE SET
           ${cols.map((c) => `${c} = EXCLUDED.${c}`).join(', ')}, updated_at = EXCLUDED.updated_at`,
      )
      .run(userId, ...vals, Date.now());

    // One event per changed setting, so a report can show which toggle people
    // actually reach for (Event Tracking v3, 7.10).
    for (const [setting, value] of entries) {
      trackServer('notification_settings_changed', userId, { setting, value }, req);
    }
    return { ok: true };
  });

  app.get('/unread-count', { preHandler: requireUser }, async (req) => {
    const me = currentUserId(req);
    const row = (await getDb()
      .prepare('SELECT COUNT(*) AS c FROM notifications WHERE user_id = ? AND is_read = 0')
      .get(me)) as { c: number };
    return { count: row.c };
  });

  app.post('/:id/read', { preHandler: requireUser }, async (req) => {
    const me = currentUserId(req);
    const { id } = parseParams(req, IdParam);
    const r = await getDb().prepare('UPDATE notifications SET is_read = 1 WHERE id = ? AND user_id = ?').run(id, me);
    if (r.changes === 0) throw NotFound('notification not found');
    return { ok: true };
  });

  /**
   * Answer a campaign notification's buttons (lib/campaigns.ts). The tap is
   * recorded as an analytics event — which is what makes a multi-choice action
   * set a poll — and a `dismiss` answer retires that campaign for this user.
   *
   * Acting on a notification is also reading it, so this marks it read rather
   * than making the client send two calls.
   */
  app.post('/:id/action', { preHandler: requireUser }, async (req) => {
    const me = currentUserId(req);
    const { id } = parseParams(req, IdParam);
    const { actionId } = parseBody(req, z.object({ actionId: z.string().min(1).max(64) }).strict());

    const row = (await getDb()
      .prepare('SELECT type, payload_json FROM notifications WHERE id = ? AND user_id = ?')
      .get(id, me)) as { type: string; payload_json: string } | undefined;
    if (!row) throw NotFound('notification not found');
    if (row.type !== 'campaign') throw BadRequest('notification has no actions');

    const campaignId = (JSON.parse(row.payload_json) as { campaignId?: string }).campaignId;
    // Unknown ids are rejected rather than recorded: an answer to a question
    // nobody asked would land in analytics as if it were real.
    const action = campaignId ? await recordAction(me, campaignId, actionId) : null;
    if (!action) throw BadRequest('unknown action for this notification');

    await getDb().prepare('UPDATE notifications SET is_read = 1 WHERE id = ?').run(id);
    return { ok: true, route: action.route ?? null, dismissed: action.dismiss === true };
  });

  /** Bulk mark-seen — the client sends ids as they scroll into view. */
  app.post('/read', { preHandler: requireUser }, async (req) => {
    const userId = currentUserId(req);
    const body = parseBody(req, z.object({ ids: z.array(z.string().min(1).max(128)).min(1).max(100) }).strict());
    const ph = body.ids.map(() => '?').join(',');
    await getDb()
      .prepare(`UPDATE notifications SET is_read = 1 WHERE user_id = ? AND id IN (${ph})`)
      .run(userId, ...body.ids);
    return { ok: true };
  });

  app.post('/read-all', { preHandler: requireUser }, async (req) => {
    const me = currentUserId(req);
    await getDb().prepare('UPDATE notifications SET is_read = 1 WHERE user_id = ? AND is_read = 0').run(me);
    return { ok: true };
  });
};

export default routes;
