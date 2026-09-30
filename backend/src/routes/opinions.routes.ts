import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { getDb } from '../db.js';
import { hiddenUserIds } from '../lib/blocks.js';
import { currentUserId, requireUser } from '../auth/middleware.js';
import { Forbidden, NotFound } from '../lib/errors.js';
import { parseBody, parseParams, parseQuery, IdParam } from '../lib/validate.js';
import { decodeCursor, encodeCursor, makeId } from '../lib/paginate.js';
import { authorActiveSql } from './posts.routes.js';

/**
 * Opinions (migration 044): public L.Topics, anonymous opinions on them.
 *
 * The anonymity contract lives in `serializeOpinion`: an opinion goes out with
 * its author's `opinion_id` pseudonym and an `isMine` flag computed here, and
 * NOTHING else about the author — no user id, name, or username, in any
 * response. Keep it that way when adding fields. Topics are the opposite: the
 * creator is public, and a user's topics list on their profile.
 */

const CreateTopicBody = z
  .object({
    title: z.string().trim().min(1).max(140),
    body: z.string().trim().max(1000).optional(),
  })
  .strict();
const CreateOpinionBody = z.object({ body: z.string().trim().min(1).max(1000) }).strict();
const ReportBody = z.object({ reason: z.string().trim().min(1).max(120) }).strict();
const ListTopicsQuery = z
  .object({
    userId: z.string().min(1).max(128).optional(),
    cursor: z.string().max(256).optional(),
    limit: z.coerce.number().int().min(1).max(50).default(20),
  })
  .strict();
const PageQuery = z
  .object({
    cursor: z.string().max(256).optional(),
    limit: z.coerce.number().int().min(1).max(50).default(20),
  })
  .strict();

type TopicRow = {
  id: string;
  title: string;
  body: string | null;
  created_at: number;
  opinions_count: number;
  creator_id: string;
  creator_name: string;
  creator_username: string;
  creator_avatar: string | null;
  creator_verified: number;
};

type OpinionRow = {
  id: string;
  topic_id: string;
  user_id: string;
  body: string;
  created_at: number;
  opinion_id: string;
  topic_title?: string;
};

// ponytail: COUNT(*) per listed topic; move to a trigger-maintained counter
// (the posts.likes_count pattern) if topic lists get slow.
const TOPIC_SELECT = `
  SELECT t.id, t.title, t.body, t.created_at,
         (SELECT COUNT(*) FROM opinions o WHERE o.topic_id = t.id AND ${authorActiveSql('o')}) AS opinions_count,
         u.id AS creator_id, u.name AS creator_name, u.username AS creator_username,
         u.avatar_url AS creator_avatar, u.is_verified AS creator_verified
    FROM ltopics t JOIN users u ON u.id = t.user_id`;

const OPINION_SELECT = `
  SELECT o.id, o.topic_id, o.user_id, o.body, o.created_at, u.opinion_id
    FROM opinions o JOIN users u ON u.id = o.user_id`;

function serializeTopic(r: TopicRow) {
  return {
    id: r.id,
    title: r.title,
    body: r.body,
    createdAt: r.created_at,
    opinionsCount: r.opinions_count,
    creator: {
      id: r.creator_id,
      name: r.creator_name,
      username: r.creator_username,
      avatar: r.creator_avatar,
      isVerified: !!r.creator_verified,
    },
  };
}

function serializeOpinion(r: OpinionRow, viewerId: string) {
  return {
    id: r.id,
    topicId: r.topic_id,
    body: r.body,
    createdAt: r.created_at,
    opinionId: r.opinion_id,
    isMine: r.user_id === viewerId,
    ...(r.topic_title !== undefined ? { topic: { id: r.topic_id, title: r.topic_title } } : {}),
  };
}

/** Keyset page: fetch limit+1 rows, return the first `limit` plus the next cursor. */
function page<T extends { created_at: number; id: string }>(rows: T[], limit: number) {
  const items = rows.slice(0, limit);
  const last = items[items.length - 1];
  return { items, nextCursor: rows.length > limit && last ? encodeCursor(last.created_at, last.id) : null };
}

async function loadTopic(id: string): Promise<TopicRow> {
  const row = (await getDb()
    .prepare(`${TOPIC_SELECT} WHERE t.id = ? AND ${authorActiveSql('t')}`)
    .get(id)) as TopicRow | undefined;
  if (!row) throw NotFound('topic');
  return row;
}

const routes: FastifyPluginAsync = async (app) => {
  app.get('/topics', { preHandler: requireUser }, async (req) => {
    const me = currentUserId(req);
    const q = parseQuery(req, ListTopicsQuery);
    const c = decodeCursor(q.cursor);
    const params: unknown[] = [];
    let where = authorActiveSql('t');
    if (q.userId) {
      where += ' AND t.user_id = ?';
      params.push(q.userId);
    }
    if (c) {
      where += ' AND (t.created_at, t.id) < (?, ?)';
      params.push(c.createdAt, c.id);
    }
    const rows = (await getDb()
      .prepare(`${TOPIC_SELECT} WHERE ${where} ORDER BY t.created_at DESC, t.id DESC LIMIT ?`)
      .all(...params, q.limit + 1)) as TopicRow[];
    const { items, nextCursor } = page(rows, q.limit);
    // Creators are public, so the platform-wide block rule applies to topics.
    const hidden = await hiddenUserIds(me);
    return { topics: items.filter((r) => !hidden.has(r.creator_id)).map(serializeTopic), nextCursor };
  });

  app.post('/topics', { preHandler: requireUser }, async (req, reply) => {
    const me = currentUserId(req);
    const body = parseBody(req, CreateTopicBody);
    const id = makeId('ltp');
    await getDb()
      .prepare('INSERT INTO ltopics (id, user_id, title, body, created_at) VALUES (?, ?, ?, ?, ?)')
      .run(id, me, body.title, body.body || null, Date.now());
    reply.code(201);
    return { topic: serializeTopic(await loadTopic(id)) };
  });

  app.get('/topics/:id', { preHandler: requireUser }, async (req) => {
    const me = currentUserId(req);
    const { id } = parseParams(req, IdParam);
    const q = parseQuery(req, PageQuery);
    const topic = await loadTopic(id);
    const c = decodeCursor(q.cursor);
    const params: unknown[] = [id];
    let where = `o.topic_id = ? AND ${authorActiveSql('o')}`;
    if (c) {
      where += ' AND (o.created_at, o.id) < (?, ?)';
      params.push(c.createdAt, c.id);
    }
    const rows = (await getDb()
      .prepare(`${OPINION_SELECT} WHERE ${where} ORDER BY o.created_at DESC, o.id DESC LIMIT ?`)
      .all(...params, q.limit + 1)) as OpinionRow[];
    const { items, nextCursor } = page(rows, q.limit);
    return { topic: serializeTopic(topic), opinions: items.map((r) => serializeOpinion(r, me)), nextCursor };
  });

  app.delete('/topics/:id', { preHandler: requireUser }, async (req) => {
    const me = currentUserId(req);
    const { id } = parseParams(req, IdParam);
    const db = getDb();
    const row = (await db.prepare('SELECT user_id FROM ltopics WHERE id = ?').get(id)) as { user_id: string } | undefined;
    if (!row) throw NotFound('topic');
    if (row.user_id !== me) throw Forbidden('not your topic');
    await db.prepare('DELETE FROM ltopics WHERE id = ?').run(id);
    return { ok: true };
  });

  app.post('/topics/:id/opinions', { preHandler: requireUser }, async (req, reply) => {
    const me = currentUserId(req);
    const { id } = parseParams(req, IdParam);
    const body = parseBody(req, CreateOpinionBody);
    await loadTopic(id);
    const db = getDb();
    const opinionId = makeId('opn');
    await db
      .prepare('INSERT INTO opinions (id, topic_id, user_id, body, created_at) VALUES (?, ?, ?, ?, ?)')
      .run(opinionId, id, me, body.body, Date.now());
    const row = (await db.prepare(`${OPINION_SELECT} WHERE o.id = ?`).get(opinionId)) as OpinionRow;
    reply.code(201);
    return { opinion: serializeOpinion(row, me) };
  });

  /** "My opinions" — the only place a user's opinions are listed together. */
  app.get('/me', { preHandler: requireUser }, async (req) => {
    const me = currentUserId(req);
    const q = parseQuery(req, PageQuery);
    const db = getDb();
    const self = (await db.prepare('SELECT opinion_id FROM users WHERE id = ?').get(me)) as { opinion_id: string };
    const c = decodeCursor(q.cursor);
    const params: unknown[] = [me];
    let where = 'o.user_id = ?';
    if (c) {
      where += ' AND (o.created_at, o.id) < (?, ?)';
      params.push(c.createdAt, c.id);
    }
    const rows = (await db
      .prepare(
        `SELECT o.id, o.topic_id, o.user_id, o.body, o.created_at, u.opinion_id, t.title AS topic_title
           FROM opinions o JOIN users u ON u.id = o.user_id JOIN ltopics t ON t.id = o.topic_id
          WHERE ${where} ORDER BY o.created_at DESC, o.id DESC LIMIT ?`,
      )
      .all(...params, q.limit + 1)) as OpinionRow[];
    const { items, nextCursor } = page(rows, q.limit);
    return { opinionId: self.opinion_id, opinions: items.map((r) => serializeOpinion(r, me)), nextCursor };
  });

  app.delete('/:id', { preHandler: requireUser }, async (req) => {
    const me = currentUserId(req);
    const { id } = parseParams(req, IdParam);
    const db = getDb();
    const row = (await db.prepare('SELECT user_id FROM opinions WHERE id = ?').get(id)) as { user_id: string } | undefined;
    if (!row) throw NotFound('opinion');
    if (row.user_id !== me) throw Forbidden('not your opinion');
    await db.prepare('DELETE FROM opinions WHERE id = ?').run(id);
    return { ok: true };
  });

  /** Report an opinion for the moderation team. Idempotent per reporter. */
  app.post('/:id/report', { preHandler: requireUser }, async (req) => {
    const me = currentUserId(req);
    const { id } = parseParams(req, IdParam);
    const body = parseBody(req, ReportBody);
    const db = getDb();
    if (!(await db.prepare('SELECT 1 AS ok FROM opinions WHERE id = ?').get(id))) throw NotFound('opinion');
    await db
      .prepare(
        `INSERT INTO opinion_reports (target_id, reporter_id, reason, created_at) VALUES (?, ?, ?, ?)
         ON CONFLICT (target_id, reporter_id) DO NOTHING`,
      )
      .run(id, me, body.reason, Date.now());
    return { ok: true };
  });
};

export default routes;
