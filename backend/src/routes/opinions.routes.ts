import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { getDb } from '../db.js';
import { currentUserId, optionalUser, requireUser, tryCurrentUserId } from '../auth/middleware.js';
import { Forbidden, NotFound } from '../lib/errors.js';
import { parseBody, parseParams, parseQuery, IdParam } from '../lib/validate.js';
import { makeId } from '../lib/paginate.js';
import { publicOpinion, publicTopic, type OpinionRow, type TopicRow } from '../lib/serializers.js';

/**
 * L.Topics and pseudonymous Opinions. Mounts two top-level paths, so it is
 * registered without a prefix (like follows/blocks):
 *
 *   /topics                  L.Topics — attributed to their creator
 *   /topics/:id/opinions     the pseudonymous opinions under one topic
 *   /opinions/mine           the caller's own opinions ("My Opinions")
 *   /opinions/:id/vote       agree / disagree
 *
 * **The privacy contract:** a topic's creator is public. An opinion's author is
 * published as a *pseudonym* — their Opinion ID (migration 045) — and never as
 * an account. `publicOpinion()` in lib/serializers.ts is the only serializer
 * used for an opinion; read its doc comment before changing anything here.
 *
 * Two rules keep the pseudonym meaningful, and both are easy to break by
 * accident:
 *
 *   1. No response may pair an Opinion ID with the account that owns it. It is
 *      in `selfUser()` (your own record) and nowhere else — never
 *      `publicUser()`, never a profile, search, follower or mention payload.
 *   2. There is still no "opinions by user X" endpoint and no opinion count on
 *      any user/profile serializer. Either would let a caller correlate a named
 *      account with a body of pseudonymous text. `/opinions/mine` is the only
 *      path to your own, and it is gated to you.
 *
 * A breach of either is retroactive: it attributes every opinion the account
 * has already written, not just the next one.
 */

const CreateTopicBody = z
  .object({
    title: z.string().trim().min(1).max(200),
    description: z.string().trim().max(2000).default(''),
    category: z.string().trim().min(1).max(60).optional(),
  })
  .strict();

const CreateOpinionBody = z.object({ body: z.string().trim().min(1).max(4000) }).strict();

const VoteBody = z.object({ value: z.union([z.literal(1), z.literal(-1)]) }).strict();

const TopicListQuery = z
  .object({
    /** Username. Present ⇒ only topics created by that user (the profile tab). */
    creator: z.string().trim().min(1).max(60).optional(),
    q: z.string().max(80).optional(),
    limit: z.coerce.number().int().min(1).max(100).default(50),
  })
  .strict();

const ListQuery = z.object({ limit: z.coerce.number().int().min(1).max(100).default(50) }).strict();

type CreatorCols = {
  creator_user_id: string | null;
  creator_name: string | null;
  creator_username: string | null;
  creator_avatar: string | null;
  creator_verified: number | null;
};

/**
 * Topic columns plus its creator's public columns, so a list costs one query
 * instead of one per row.
 */
const TOPIC_SELECT = `
  SELECT t.*,
         u.id         AS creator_user_id,
         u.name       AS creator_name,
         u.username   AS creator_username,
         u.avatar_url AS creator_avatar,
         u.is_verified AS creator_verified
    FROM topics t
    JOIN users u ON u.id = t.creator_id
`;

function serializeTopic(row: TopicRow & CreatorCols): Record<string, unknown> {
  return publicTopic(
    row,
    row.creator_user_id
      ? {
          id: row.creator_user_id,
          name: row.creator_name ?? 'Unknown',
          username: row.creator_username ?? 'unknown',
          avatar: row.creator_avatar,
          isVerified: !!row.creator_verified,
        }
      : null,
  );
}

/**
 * Opinion columns plus the author's **Opinion ID** — the published pseudonym.
 *
 * Note what this join does and does not select: `u.opinion_handle` only. Never
 * `u.id`, `u.username`, `u.name` or `u.avatar_url`. Widening this select list
 * is how the pseudonym gets accidentally tied back to an account, so add a
 * column here only if you have checked what `publicOpinion()` does with it.
 *
 * Beware the name collision: `opinion_votes.opinion_id` below is a foreign key
 * to `opinions(id)` — a completely different thing from `users.opinion_handle`.
 * That is why the user column is not called `opinion_id`.
 */
const OPINION_SELECT = `
  SELECT o.*, u.opinion_handle AS author_opinion_handle
    FROM opinions o
    JOIN users u ON u.id = o.author_id
`;

/**
 * The viewer's own votes on a set of opinions, as a map. One query for the
 * whole page rather than one per row.
 */
async function myVotes(opinionIds: string[], viewerId: string | null): Promise<Map<string, -1 | 1>> {
  const out = new Map<string, -1 | 1>();
  if (!viewerId || opinionIds.length === 0) return out;
  const placeholders = opinionIds.map(() => '?').join(', ');
  const rows = (await getDb()
    .prepare(`SELECT opinion_id, value FROM opinion_votes WHERE user_id = ? AND opinion_id IN (${placeholders})`)
    .all(viewerId, ...opinionIds)) as { opinion_id: string; value: number }[];
  for (const r of rows) out.set(r.opinion_id, r.value === 1 ? 1 : -1);
  return out;
}

const routes: FastifyPluginAsync = async (app) => {
  // ─── L.Topics ──────────────────────────────────────────────────────────────

  app.post('/topics', { preHandler: requireUser }, async (req, reply) => {
    const userId = currentUserId(req);
    const body = parseBody(req, CreateTopicBody);
    const id = makeId('topic');
    await getDb()
      .prepare('INSERT INTO topics (id, creator_id, title, description, category, created_at) VALUES (?, ?, ?, ?, ?, ?)')
      .run(id, userId, body.title, body.description, body.category ?? null, Date.now());
    const row = (await getDb().prepare(`${TOPIC_SELECT} WHERE t.id = ?`).get(id)) as TopicRow & CreatorCols;
    reply.code(201);
    return { topic: serializeTopic(row) };
  });

  app.get('/topics', { preHandler: optionalUser }, async (req) => {
    const q = parseQuery(req, TopicListQuery);
    const clauses: string[] = ['1=1'];
    const params: unknown[] = [];

    // `creator` is a username, not an id: the profile knows the handle from the
    // URL and should not have to resolve it first. Unknown handle ⇒ empty list,
    // not a 404 — the profile renders its own empty state either way.
    if (q.creator) {
      const creator = (await getDb()
        .prepare('SELECT id FROM users WHERE lower(username) = lower(?)')
        .get(q.creator)) as { id: string } | undefined;
      if (!creator) return { topics: [] };
      clauses.push('t.creator_id = ?');
      params.push(creator.id);
    }
    if (q.q) {
      clauses.push('(t.title ILIKE ? OR t.description ILIKE ?)');
      const like = `%${q.q.replace(/[%_]/g, '')}%`;
      params.push(like, like);
    }

    const rows = (await getDb()
      .prepare(`${TOPIC_SELECT} WHERE ${clauses.join(' AND ')} ORDER BY t.created_at DESC LIMIT ?`)
      .all(...params, q.limit)) as (TopicRow & CreatorCols)[];
    return { topics: rows.map(serializeTopic) };
  });

  app.get('/topics/:id', { preHandler: optionalUser }, async (req) => {
    const { id } = parseParams(req, IdParam);
    const row = (await getDb().prepare(`${TOPIC_SELECT} WHERE t.id = ?`).get(id)) as
      | (TopicRow & CreatorCols)
      | undefined;
    if (!row) throw NotFound('topic not found');
    return { topic: serializeTopic(row) };
  });

  app.delete('/topics/:id', { preHandler: requireUser }, async (req) => {
    const userId = currentUserId(req);
    const { id } = parseParams(req, IdParam);
    const row = (await getDb().prepare('SELECT creator_id FROM topics WHERE id = ?').get(id)) as
      | { creator_id: string }
      | undefined;
    if (!row) throw NotFound('topic not found');
    if (row.creator_id !== userId) throw Forbidden('only the creator can delete this topic');
    // Opinions cascade (FK ON DELETE CASCADE), and with them their votes.
    await getDb().prepare('DELETE FROM topics WHERE id = ?').run(id);
    return { deleted: true };
  });

  // ─── Opinions under a topic (anonymous) ────────────────────────────────────

  app.get('/topics/:id/opinions', { preHandler: optionalUser }, async (req) => {
    const { id } = parseParams(req, IdParam);
    const q = parseQuery(req, ListQuery);
    if (!(await getDb().prepare('SELECT 1 FROM topics WHERE id = ?').get(id))) throw NotFound('topic not found');
    const rows = (await getDb()
      .prepare(`${OPINION_SELECT} WHERE o.topic_id = ? ORDER BY o.created_at DESC LIMIT ?`)
      .all(id, q.limit)) as OpinionRow[];
    const viewerId = tryCurrentUserId(req);
    const votes = await myVotes(
      rows.map((r) => r.id),
      viewerId,
    );
    return {
      opinions: rows.map((r) =>
        publicOpinion(r, { isMine: !!viewerId && r.author_id === viewerId, myVote: votes.get(r.id) ?? null }),
      ),
    };
  });

  app.post('/topics/:id/opinions', { preHandler: requireUser }, async (req, reply) => {
    const userId = currentUserId(req);
    const { id } = parseParams(req, IdParam);
    const body = parseBody(req, CreateOpinionBody);
    if (!(await getDb().prepare('SELECT 1 FROM topics WHERE id = ?').get(id))) throw NotFound('topic not found');
    const opinionId = makeId('opinion');
    await getDb()
      .prepare('INSERT INTO opinions (id, topic_id, author_id, body, created_at) VALUES (?, ?, ?, ?, ?)')
      .run(opinionId, id, userId, body.body, Date.now());
    const row = (await getDb().prepare(`${OPINION_SELECT} WHERE o.id = ?`).get(opinionId)) as OpinionRow;
    reply.code(201);
    // `isMine` is true for the author's own echo, which is safe: it is scoped to
    // this caller and is how the composer shows what they just wrote.
    return { opinion: publicOpinion(row, { isMine: true, myVote: null }) };
  });

  // ─── The caller's own opinions ("My Opinions") ─────────────────────────────

  // Registered before /opinions/:id so the literal segment is unambiguous to a
  // reader (Fastify's router already prefers static over parametric).
  app.get('/opinions/mine', { preHandler: requireUser }, async (req) => {
    const userId = currentUserId(req);
    const q = parseQuery(req, ListQuery);
    const rows = (await getDb()
      .prepare(
        `SELECT o.*, t.title AS topic_title, u.opinion_handle AS author_opinion_handle
           FROM opinions o
           JOIN topics t ON t.id = o.topic_id
           JOIN users u ON u.id = o.author_id
          WHERE o.author_id = ?
          ORDER BY o.created_at DESC
          LIMIT ?`,
      )
      .all(userId, q.limit)) as (OpinionRow & { topic_title: string })[];
    const votes = await myVotes(
      rows.map((r) => r.id),
      userId,
    );
    // `topicTitle` is added on top of publicOpinion so the list is readable
    // without a second fetch. It says nothing about who wrote the opinion, and
    // this endpoint only ever returns the caller's own rows.
    return {
      opinions: rows.map((r) => ({
        ...publicOpinion(r, { isMine: true, myVote: votes.get(r.id) ?? null }),
        topicTitle: r.topic_title,
      })),
    };
  });

  app.post('/opinions/:id/vote', { preHandler: requireUser }, async (req) => {
    const userId = currentUserId(req);
    const { id } = parseParams(req, IdParam);
    const { value } = parseBody(req, VoteBody);
    const db = getDb();
    if (!(await db.prepare('SELECT 1 FROM opinions WHERE id = ?').get(id))) throw NotFound('opinion not found');

    const existing = (await db
      .prepare('SELECT value FROM opinion_votes WHERE opinion_id = ? AND user_id = ?')
      .get(id, userId)) as { value: number } | undefined;

    if (existing && existing.value === value) {
      // Same button twice ⇒ withdraw the vote.
      await db.prepare('DELETE FROM opinion_votes WHERE opinion_id = ? AND user_id = ?').run(id, userId);
    } else {
      // Insert, or flip an existing vote. The UPDATE branch of
      // trg_opinion_vote_counts moves the tally across in one statement.
      await db
        .prepare(
          `INSERT INTO opinion_votes (opinion_id, user_id, value, voted_at) VALUES (?, ?, ?, ?)
           ON CONFLICT (opinion_id, user_id) DO UPDATE SET value = EXCLUDED.value, voted_at = EXCLUDED.voted_at`,
        )
        .run(id, userId, value, Date.now());
    }

    const row = (await db.prepare(`${OPINION_SELECT} WHERE o.id = ?`).get(id)) as OpinionRow;
    const myVote = existing && existing.value === value ? null : value;
    return { opinion: publicOpinion(row, { isMine: row.author_id === userId, myVote }) };
  });

  app.delete('/opinions/:id', { preHandler: requireUser }, async (req) => {
    const userId = currentUserId(req);
    const { id } = parseParams(req, IdParam);
    const row = (await getDb().prepare('SELECT author_id FROM opinions WHERE id = ?').get(id)) as
      | { author_id: string }
      | undefined;
    if (!row) throw NotFound('opinion not found');
    // Deliberately a flat 403, with no hint about who the author is.
    if (row.author_id !== userId) throw Forbidden('only the author can delete this opinion');
    await getDb().prepare('DELETE FROM opinions WHERE id = ?').run(id);
    return { deleted: true };
  });
};

export default routes;
