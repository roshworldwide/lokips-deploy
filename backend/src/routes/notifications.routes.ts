import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { getDb } from '../db.js';
import { currentUserId, requireUser } from '../auth/middleware.js';
import { NotFound } from '../lib/errors.js';
import { parseBody, parseParams, parseQuery, IdParam } from '../lib/validate.js';
import { decodeCursor, encodeCursor } from '../lib/paginate.js';

const ListQuery = z
  .object({
    filter: z.enum(['all', 'interactions', 'comments', 'follows', 'messages']).default('all'),
    cursor: z.string().optional(),
    limit: z.coerce.number().int().min(1).max(100).default(20),
  })
  .strict();

const FILTER_TYPES: Record<string, string[]> = {
  all: [],
  interactions: ['like', 'repost', 'tool_like'],
  comments: ['comment', 'reply', 'mention'],
  follows: ['follow'],
  messages: ['message'],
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
};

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
    // from everyone else's feed (client spec 2026-08-24, rule 7) — e.g. their
    // like on your post stops showing while they are hidden.
    const sql =
      `SELECT * FROM notifications
        WHERE ${where}
          AND (actor_id IS NULL OR EXISTS (
                SELECT 1 FROM users au
                 WHERE au.id = notifications.actor_id
                   AND COALESCE(au.status, 'active') = 'active'))
        ORDER BY created_at DESC, id DESC LIMIT ?`;
    params.push(q.limit);
    const rows = (await db.prepare(sql).all(...params)) as NotifRow[];
    const nextCursor =
      rows.length === q.limit ? encodeCursor(rows[rows.length - 1].created_at, rows[rows.length - 1].id) : null;

    // Actor name/avatar live in the payload, snapshotted when the notification
    // was written. The tier insignia must NOT come from there — it would show
    // whatever the actor's plan was months ago. Resolved live in one extra
    // lookup instead (the shape `decorateReplies` already uses), rather than
    // joining: the filter above references bare `id` / `created_at`, which a
    // join against `users` would make ambiguous.
    const actorIds = [...new Set(rows.map((r) => r.actor_id).filter((x): x is string => !!x))];
    const actorTiers = new Map<string, string | null>();
    if (actorIds.length) {
      const ph = actorIds.map(() => '?').join(',');
      for (const a of (await db
        .prepare(`SELECT id, subscription_tier FROM users WHERE id IN (${ph})`)
        .all(...actorIds)) as { id: string; subscription_tier: string | null }[]) {
        actorTiers.set(a.id, a.subscription_tier);
      }
    }

    return {
      notifications: rows.map((r) => ({
        id: r.id,
        type: r.type,
        actorId: r.actor_id,
        actorSubscriptionTier: r.actor_id ? actorTiers.get(r.actor_id) ?? null : null,
        postId: r.post_id,
        toolId: r.tool_id,
        clubId: r.club_id,
        conversationId: r.conversation_id,
        payload: JSON.parse(r.payload_json),
        isRead: !!r.is_read,
        createdAt: r.created_at,
      })),
      nextCursor,
    };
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
