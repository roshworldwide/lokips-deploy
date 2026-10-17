import { randomBytes } from 'node:crypto';
import { trackServer } from '../lib/analytics/track.js';
import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { getDb } from '../db.js';
import { hiddenUserIds } from '../lib/blocks.js';
import { currentUserId, requireUser } from '../auth/middleware.js';
import { Conflict, Forbidden, NotFound } from '../lib/errors.js';
import { parseBody, parseParams, parseQuery, IdParam } from '../lib/validate.js';
import { decodeCursor, encodeCursor, makeId } from '../lib/paginate.js';
import { authorActiveSql } from './posts.routes.js';

/**
 * Opinions (migration 044): public L.Topics and anonymous opinions. A topic's
 * creator may delete it (and with it every opinion in it); an author may delete
 * their own opinion. Nobody else can remove either — there is no moderator role.
 *
 * The anonymity contract lives in `serializeOpinion`: an opinion goes out with
 * its author's `opinion_id` pseudonym plus the VIEWER's own state (`isMine`,
 * `myVote`, `isSaved`) and nothing else about the author — no user id, name,
 * or username, in any response. Vote and save rows are only ever read as
 * counts or as the viewer's own. Keep it that way when adding fields.
 * Topics are the opposite: the creator's handle is public, and a user's
 * topics list on their profile.
 */

const SLUG = /^[a-zA-Z0-9]{1,50}$/;
const LOGO = /^data:image\/(png|jpeg);base64,[A-Za-z0-9+/=]+$/;
const VIEW_COOLDOWN_MS = 60 * 60 * 1000;

const CreateTopicBody = z
  .object({
    slug: z.string().regex(SLUG, 'Letters and numbers only. No spaces or special characters.'),
    description: z.string().max(200).refine((s) => s.trim().length > 0, 'description required'),
    // The clients crop logos to 160px; 200k chars is a generous ceiling for that.
    logo: z.string().max(200_000).regex(LOGO).nullable().optional(),
  })
  .strict();
const CreateOpinionBody = z
  .object({
    text: z.string().max(5000).refine((s) => s.trim().length > 0, 'text required'),
    avatarSeed: z.string().regex(/^[A-Za-z0-9-]{1,40}$/).optional(),
  })
  .strict();
// `dir` null or absent = clear the vote (Android's codec drops null fields).
const VoteBody = z.object({ dir: z.enum(['up', 'down']).nullable().default(null) }).strict();
const SaveBody = z.object({ saved: z.boolean() }).strict();
const ReportBody = z.object({ reason: z.string().trim().min(1).max(120) }).strict();
const ViewsBody = z
  .object({
    topicIds: z.array(z.string().min(1).max(128)).max(50).default([]),
    opinionIds: z.array(z.string().min(1).max(128)).max(100).default([]),
  })
  .strict();
const ListTopicsQuery = z
  .object({
    userId: z.string().min(1).max(128).optional(),
    cursor: z.string().max(256).optional(),
    limit: z.coerce.number().int().min(1).max(50).default(30),
  })
  .strict();
const ThreadQuery = z
  .object({
    // Offset, not keyset: the thread is ordered by live vote score.
    cursor: z.string().regex(/^\d{1,6}$/).optional(),
    focus: z.string().min(1).max(128).optional(),
  })
  .strict();
const PageQuery = z.object({ cursor: z.string().max(256).optional() }).strict();
const SlugQuery = z.object({ slug: z.string().max(60) }).strict();
const TopicParam = z.object({ idOrSlug: z.string().min(1).max(128) }).strict();

type TopicRow = {
  id: string;
  slug: string;
  description: string;
  logo: string | null;
  views: number;
  created_at: number;
  user_id: string;
  creator_handle: string;
  opinion_count: number;
  is_saved: boolean;
};

type OpinionRow = {
  id: string;
  topic_id: string;
  user_id: string;
  body: string;
  avatar_seed: string;
  views: number;
  created_at: number;
  opinion_id: string;
  upvotes: number;
  downvotes: number;
  my_vote: number | null;
  is_saved: boolean;
  topic_slug?: string;
  topic_description?: string;
};

// ponytail: counts are COUNT(*) subqueries per row; move them to
// trigger-maintained columns (the posts.likes_count pattern) if lists get slow.

/** First `?` is the viewer (for `is_saved`). */
const TOPIC_SELECT = `
  SELECT t.id, t.slug, t.description, t.logo, t.views, t.created_at, t.user_id,
         u.username AS creator_handle,
         (SELECT COUNT(*) FROM opinions o WHERE o.topic_id = t.id AND ${authorActiveSql('o')}) AS opinion_count,
         EXISTS (SELECT 1 FROM ltopic_saves s WHERE s.topic_id = t.id AND s.user_id = ?) AS is_saved
    FROM ltopics t JOIN users u ON u.id = t.user_id`;

/** First two `?` are the viewer (for `my_vote`, `is_saved`). */
function opinionSelect(extraCols = '', extraJoin = ''): string {
  return `
  SELECT o.id, o.topic_id, o.user_id, o.body, o.avatar_seed, o.views, o.created_at, u.opinion_id,
         (SELECT COUNT(*) FROM opinion_votes v WHERE v.opinion_id = o.id AND v.dir = 1) AS upvotes,
         (SELECT COUNT(*) FROM opinion_votes v WHERE v.opinion_id = o.id AND v.dir = -1) AS downvotes,
         (SELECT v.dir FROM opinion_votes v WHERE v.opinion_id = o.id AND v.user_id = ?) AS my_vote,
         EXISTS (SELECT 1 FROM opinion_saves s WHERE s.opinion_id = o.id AND s.user_id = ?) AS is_saved
         ${extraCols}
    FROM opinions o JOIN users u ON u.id = o.user_id ${extraJoin}`;
}

function serializeTopic(r: TopicRow, viewerId: string | null) {
  return {
    id: r.id,
    slug: r.slug,
    name: `L.${r.slug}`,
    description: r.description,
    logo: r.logo,
    createdAt: r.created_at,
    opinionCount: r.opinion_count,
    views: r.views,
    creatorHandle: r.creator_handle,
    isSaved: r.is_saved,
    // Safe to expose: topics are attributed on purpose (the handle is above).
    // Lets clients offer "Delete topic" without comparing handles.
    isMine: r.user_id === viewerId,
  };
}

function serializeOpinion(r: OpinionRow, viewerId: string | null) {
  return {
    id: r.id,
    topicId: r.topic_id,
    authorOpinionId: r.opinion_id,
    text: r.body,
    avatarSeed: r.avatar_seed,
    upvotes: r.upvotes,
    downvotes: r.downvotes,
    // The thread's sort key, so no client has to re-derive it its own way.
    score: r.upvotes - r.downvotes,
    views: r.views,
    createdAt: r.created_at,
    myVote: r.my_vote === 1 ? 'up' : r.my_vote === -1 ? 'down' : null,
    isSaved: r.is_saved,
    isMine: r.user_id === viewerId,
    ...(r.topic_slug !== undefined
      ? {
          topic: {
            id: r.topic_id,
            slug: r.topic_slug,
            name: `L.${r.topic_slug}`,
            description: r.topic_description,
          },
        }
      : {}),
  };
}

async function loadTopic(idOrSlug: string, viewerId: string | null): Promise<TopicRow> {
  const row = (await getDb()
    .prepare(`${TOPIC_SELECT} WHERE (t.id = ? OR t.slug = ?) AND ${authorActiveSql('t')}`)
    .get(viewerId, idOrSlug, idOrSlug)) as TopicRow | undefined;
  if (!row) throw NotFound('topic');
  return row;
}

async function loadOpinion(id: string, viewerId: string): Promise<OpinionRow> {
  const row = (await getDb()
    .prepare(`${opinionSelect()} WHERE o.id = ? AND ${authorActiveSql('o')}`)
    .get(viewerId, viewerId, id)) as OpinionRow | undefined;
  if (!row) throw NotFound('opinion');
  return row;
}

/**
 * Count one view of a topic/opinion unless this viewer already counted one in
 * the last hour. Returns the current total, or null when the target is gone.
 */
async function recordView(kind: 'topic' | 'opinion', id: string, viewerId: string, now: number) {
  const db = getDb();
  const table = kind === 'topic' ? 'ltopics' : 'opinions';
  const current = (await db.prepare(`SELECT views FROM ${table} WHERE id = ?`).get(id)) as
    | { views: number }
    | undefined;
  if (!current) return null;
  const counted = await db
    .prepare(
      `INSERT INTO opinion_view_log (kind, target_id, user_id, viewed_at) VALUES (?, ?, ?, ?)
       ON CONFLICT (kind, target_id, user_id) DO UPDATE SET viewed_at = EXCLUDED.viewed_at
         WHERE opinion_view_log.viewed_at < ?
       RETURNING 1 AS ok`,
    )
    .get(kind, id, viewerId, now, now - VIEW_COOLDOWN_MS);
  if (!counted) return current.views;
  const bumped = (await db.prepare(`UPDATE ${table} SET views = views + 1 WHERE id = ? RETURNING views`).get(id)) as {
    views: number;
  };
  return bumped.views;
}

const routes: FastifyPluginAsync = async (app) => {
  app.get('/topics', { preHandler: requireUser }, async (req) => {
    const me = currentUserId(req);
    const q = parseQuery(req, ListTopicsQuery);
    const c = decodeCursor(q.cursor);
    const params: unknown[] = [me];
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
    const items = rows.slice(0, q.limit);
    const last = items[items.length - 1];
    // Creators are public, so the platform-wide block rule applies to topics.
    const hidden = await hiddenUserIds(me);
    return {
      topics: items.filter((r) => !hidden.has(r.user_id)).map((r) => serializeTopic(r, me)),
      nextCursor: rows.length > q.limit && last ? encodeCursor(last.created_at, last.id) : null,
    };
  });

  /** Live "already exists" check for the Create a Topic form. */
  app.get('/slug-available', { preHandler: requireUser }, async (req) => {
    const { slug } = parseQuery(req, SlugQuery);
    if (!SLUG.test(slug)) return { available: false, valid: false };
    const taken = await getDb().prepare('SELECT 1 AS ok FROM ltopics WHERE slug = ?').get(slug);
    return { available: !taken, valid: true };
  });

  app.post('/topics', { preHandler: requireUser }, async (req, reply) => {
    const me = currentUserId(req);
    const body = parseBody(req, CreateTopicBody);
    const db = getDb();
    const conflict = () => Conflict('This topic already exists. Try a different name.');
    if (await db.prepare('SELECT 1 AS ok FROM ltopics WHERE slug = ?').get(body.slug)) throw conflict();
    const id = makeId('ltp');
    // (`as` keeps TS from narrowing this to undefined past the closure.)
    let topic = undefined as TopicRow | undefined;
    try {
      // One transaction, so a failed read-back can't leave a topic the client
      // was told failed (and would retry into a 409).
      await db.transaction(async () => {
        await db
          .prepare('INSERT INTO ltopics (id, user_id, slug, description, logo, created_at) VALUES (?, ?, ?, ?, ?, ?)')
          .run(id, me, body.slug, body.description.trim(), body.logo ?? null, Date.now());
        topic = await loadTopic(id, me);
      })();
    } catch (e) {
      // Lost a race for the same slug between the check and the insert.
      if ((e as { code?: string }).code === '23505') throw conflict();
      throw e;
    }
    reply.code(201);
    return { topic: serializeTopic(topic!, me) };
  });

  app.get('/topics/:idOrSlug', { preHandler: requireUser }, async (req) => {
    const me = currentUserId(req);
    const { idOrSlug } = parseParams(req, TopicParam);
    const q = parseQuery(req, ThreadQuery);
    const topic = await loadTopic(idOrSlug, me);
    const limit = 30;
    const offset = q.cursor ? Number(q.cursor) : 0;
    const rows = (await getDb()
      .prepare(
        `SELECT * FROM (${opinionSelect()} WHERE o.topic_id = ? AND ${authorActiveSql('o')}) x
          ORDER BY (x.upvotes - x.downvotes) DESC, x.upvotes DESC, x.created_at DESC, x.id DESC
          LIMIT ? OFFSET ?`,
      )
      .all(me, me, topic.id, limit + 1, offset)) as OpinionRow[];
    // A shared /opinions/<slug>/<opinion> link must show that opinion even
    // when it isn't on the first page.
    const focus = q.focus
      ? ((await getDb()
          .prepare(`${opinionSelect()} WHERE o.id = ? AND o.topic_id = ? AND ${authorActiveSql('o')}`)
          .get(me, me, q.focus, topic.id)) as OpinionRow | undefined)
      : undefined;
    return {
      topic: serializeTopic(topic, me),
      opinions: rows.slice(0, limit).map((r) => serializeOpinion(r, me)),
      nextCursor: rows.length > limit ? String(offset + limit) : null,
      focus: focus ? serializeOpinion(focus, me) : null,
    };
  });

  /**
   * Creator-only. Opinions, votes, saves and reports go with it via ON DELETE
   * CASCADE; the view log has no FK (it keys topics and opinions alike), so its
   * rows are cleared here in the same transaction.
   */
  app.delete('/topics/:idOrSlug', { preHandler: requireUser }, async (req) => {
    const me = currentUserId(req);
    const { idOrSlug } = parseParams(req, TopicParam);
    const db = getDb();
    const row = (await db.prepare('SELECT id, user_id FROM ltopics WHERE id = ? OR slug = ?').get(idOrSlug, idOrSlug)) as
      | { id: string; user_id: string }
      | undefined;
    if (!row) throw NotFound('topic');
    if (row.user_id !== me) throw Forbidden('not your topic');
    await db.transaction(async () => {
      await db
        .prepare(
          `DELETE FROM opinion_view_log
            WHERE (kind = 'topic' AND target_id = ?)
               OR (kind = 'opinion' AND target_id IN (SELECT id FROM opinions WHERE topic_id = ?))`,
        )
        .run(row.id, row.id);
      await db.prepare('DELETE FROM ltopics WHERE id = ?').run(row.id);
    })();
    return { ok: true };
  });

  app.post('/topics/:idOrSlug/save', { preHandler: requireUser }, async (req) => {
    const me = currentUserId(req);
    const { idOrSlug } = parseParams(req, TopicParam);
    const { saved } = parseBody(req, SaveBody);
    const topic = await loadTopic(idOrSlug, me);
    const db = getDb();
    if (saved) {
      await db
        .prepare('INSERT INTO ltopic_saves (topic_id, user_id, created_at) VALUES (?, ?, ?) ON CONFLICT DO NOTHING')
        .run(topic.id, me, Date.now());
    } else {
      await db.prepare('DELETE FROM ltopic_saves WHERE topic_id = ? AND user_id = ?').run(topic.id, me);
    }
    return { saved };
  });

  app.post('/topics/:idOrSlug/opinions', { preHandler: requireUser }, async (req, reply) => {
    const me = currentUserId(req);
    const { idOrSlug } = parseParams(req, TopicParam);
    const body = parseBody(req, CreateOpinionBody);
    const topic = await loadTopic(idOrSlug, me);
    const id = makeId('opn');
    const db = getDb();
    // Read before the insert: afterwards this row would always exist and the
    // answer would always be "no".
    const firstOpinionForUser = !(await db
      .prepare('SELECT 1 FROM opinions WHERE user_id = ? LIMIT 1')
      .get(me));
    let opinion = undefined as OpinionRow | undefined;
    // One transaction, so a failed read-back can't leave a posted opinion the
    // client was told failed (a retry would then post it twice).
    await db.transaction(async () => {
      await db
        .prepare('INSERT INTO opinions (id, topic_id, user_id, body, avatar_seed, created_at) VALUES (?, ?, ?, ?, ?, ?)')
        .run(id, topic.id, me, body.text.trim(), body.avatarSeed ?? `seed-${randomBytes(4).toString('hex')}`, Date.now());
      opinion = await loadOpinion(id, me);
    })();

    // Opinions are anonymous (section 5.3): no author id, no anonymous id, no
    // text. A length bucket is the most that may be recorded about what was
    // written, and the acting user is only ever the envelope's user_id.
    const n = body.text.trim().length;
    trackServer(
      'opinion_posted',
      me,
      {
        opinion_id: id,
        topic_id: topic.id,
        length_bucket: n < 50 ? 'under_50' : n < 280 ? '50_280' : n <= 1000 ? '280_1000' : 'over_1000',
        is_topic_owner: topic.user_id === me,
        is_first_opinion: firstOpinionForUser,
      },
      req,
    );
    reply.code(201);
    return { opinion: serializeOpinion(opinion!, me) };
  });

  /** "My Opinions" — the only place a user's opinions are listed together. */
  app.get('/me', { preHandler: requireUser }, async (req) => {
    const me = currentUserId(req);
    const q = parseQuery(req, PageQuery);
    const db = getDb();
    const self = (await db.prepare('SELECT opinion_id, username FROM users WHERE id = ?').get(me)) as {
      opinion_id: string;
      username: string;
    };
    const c = decodeCursor(q.cursor);
    const params: unknown[] = [me, me, me];
    let where = 'o.user_id = ?';
    if (c) {
      where += ' AND (o.created_at, o.id) < (?, ?)';
      params.push(c.createdAt, c.id);
    }
    const limit = 30;
    const rows = (await db
      .prepare(
        `${opinionSelect(', t.slug AS topic_slug, t.description AS topic_description', 'JOIN ltopics t ON t.id = o.topic_id')}
          WHERE ${where} ORDER BY o.created_at DESC, o.id DESC LIMIT ?`,
      )
      .all(...params, limit + 1)) as OpinionRow[];
    const items = rows.slice(0, limit);
    const last = items[items.length - 1];
    return {
      opinionId: self.opinion_id,
      handle: self.username,
      opinions: items.map((r) => serializeOpinion(r, me)),
      nextCursor: rows.length > limit && last ? encodeCursor(last.created_at, last.id) : null,
    };
  });

  /**
   * The Saved page's Opinions tab: saved L.Topics and saved opinions, newest
   * save first. The two are independent — saving an opinion doesn't save its
   * topic, and saving a topic doesn't save its opinions.
   */
  app.get('/saved', { preHandler: requireUser }, async (req) => {
    const me = currentUserId(req);
    const db = getDb();
    // ponytail: newest 100 of each, no cursor; page it when someone saves more.
    const topics = (await db
      .prepare(
        `${TOPIC_SELECT} JOIN ltopic_saves ls ON ls.topic_id = t.id AND ls.user_id = ?
          WHERE ${authorActiveSql('t')} ORDER BY ls.created_at DESC LIMIT 100`,
      )
      .all(me, me)) as TopicRow[];
    const opinions = (await db
      .prepare(
        `${opinionSelect(
          ', t.slug AS topic_slug, t.description AS topic_description',
          'JOIN ltopics t ON t.id = o.topic_id JOIN opinion_saves os ON os.opinion_id = o.id AND os.user_id = ?',
        )}
          WHERE ${authorActiveSql('o')} ORDER BY os.created_at DESC LIMIT 100`,
      )
      .all(me, me, me)) as OpinionRow[];
    const hidden = await hiddenUserIds(me);
    return {
      topics: topics.filter((r) => !hidden.has(r.user_id)).map((r) => serializeTopic(r, me)),
      opinions: opinions.map((r) => serializeOpinion(r, me)),
    };
  });

  /**
   * Batched view counting — the clients report what scrolled into view.
   *
   * Stays signed-in only, even though browsing Opinions no longer is. The
   * dedupe key is `(kind, target_id, user_id)` and Postgres treats NULLs as
   * distinct in a unique constraint, so an anonymous viewer would never hit
   * the `ON CONFLICT` cooldown: every scroll-past would insert a fresh log row
   * and bump the counter. That is both unbounded table growth and a free
   * view-inflation lever. Anonymous views simply aren't counted; the clients
   * skip the call when there's no session (`queueView` in
   * `web/src/components/opinions/store.ts`). Counting them needs a different
   * key (an IP/device hash) and a retention policy — a deliberate change, not
   * a preHandler swap.
   */
  app.post('/views', { preHandler: requireUser }, async (req) => {
    const me = currentUserId(req);
    const body = parseBody(req, ViewsBody);
    const now = Date.now();
    const topics: Record<string, number> = {};
    const opinions: Record<string, number> = {};
    // ponytail: sequential queries per id (≤150/request); batch into one
    // statement if this shows up in latency.
    for (const id of new Set(body.topicIds)) {
      const views = await recordView('topic', id, me, now);
      if (views !== null) topics[id] = views;
    }
    for (const id of new Set(body.opinionIds)) {
      const views = await recordView('opinion', id, me, now);
      if (views !== null) opinions[id] = views;
    }
    return { topics, opinions };
  });

  app.post('/:id/vote', { preHandler: requireUser }, async (req) => {
    const me = currentUserId(req);
    const { id } = parseParams(req, IdParam);
    const { dir } = parseBody(req, VoteBody);
    const target = await loadOpinion(id, me);
    const db = getDb();
    // Read the prior vote before writing: the event records what it changed
    // from, and afterwards that is unrecoverable.
    const prior = (await db
      .prepare('SELECT dir FROM opinion_votes WHERE opinion_id = ? AND user_id = ?')
      .get(id, me)) as { dir: number } | undefined;
    if (dir === null) {
      await db.prepare('DELETE FROM opinion_votes WHERE opinion_id = ? AND user_id = ?').run(id, me);
    } else {
      await db
        .prepare(
          `INSERT INTO opinion_votes (opinion_id, user_id, dir) VALUES (?, ?, ?)
           ON CONFLICT (opinion_id, user_id) DO UPDATE SET dir = EXCLUDED.dir`,
        )
        .run(id, me, dir === 'up' ? 1 : -1);
    }
    // The voter is the envelope's user. The opinion's author is deliberately
    // absent (section 3): recording who wrote what someone voted on would
    // undo the anonymity the feature is built on.
    trackServer(
      'opinion_voted',
      me,
      {
        opinion_id: id,
        topic_id: target.topic_id,
        vote: dir ?? 'clear',
        previous: prior ? (prior.dir === 1 ? 'up' : 'down') : 'none',
      },
      req,
    );
    return { opinion: serializeOpinion(await loadOpinion(id, me), me) };
  });

  app.post('/:id/save', { preHandler: requireUser }, async (req) => {
    const me = currentUserId(req);
    const { id } = parseParams(req, IdParam);
    const { saved } = parseBody(req, SaveBody);
    const target = await loadOpinion(id, me);
    const db = getDb();
    if (saved) {
      await db
        .prepare('INSERT INTO opinion_saves (opinion_id, user_id, created_at) VALUES (?, ?, ?) ON CONFLICT DO NOTHING')
        .run(id, me, Date.now());
    } else {
      await db.prepare('DELETE FROM opinion_saves WHERE opinion_id = ? AND user_id = ?').run(id, me);
    }
    trackServer(saved ? 'opinion_saved' : 'opinion_unsaved', me, { opinion_id: id, topic_id: target.topic_id }, req);
    return { saved };
  });

  /**
   * Author-only. Votes, saves and reports cascade; the view log has no FK (it
   * keys topics and opinions alike), so its rows are cleared here in the same
   * transaction — as the topic delete above does for a whole thread.
   */
  app.delete('/:id', { preHandler: requireUser }, async (req) => {
    const me = currentUserId(req);
    const { id } = parseParams(req, IdParam);
    const db = getDb();
    const row = (await db.prepare('SELECT user_id FROM opinions WHERE id = ?').get(id)) as { user_id: string } | undefined;
    if (!row) throw NotFound('opinion');
    if (row.user_id !== me) throw Forbidden('not your opinion');
    await db.transaction(async () => {
      await db.prepare(`DELETE FROM opinion_view_log WHERE kind = 'opinion' AND target_id = ?`).run(id);
      await db.prepare('DELETE FROM opinions WHERE id = ?').run(id);
    })();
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
