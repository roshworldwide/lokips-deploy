import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { getDb } from '../db.js';
import { currentUserId, optionalUser, requireUser, tryCurrentUserId } from '../auth/middleware.js';
import { NotFound } from '../lib/errors.js';
import { parseBody, parseParams, parseQuery, IdParam } from '../lib/validate.js';
import { makeId } from '../lib/paginate.js';
import { personBadges } from '../lib/serializers.js';

const CreateIdeaBody = z
  .object({
    title: z.string().trim().min(1).max(200),
    body: z.string().max(8000).default(''),
    tags: z.array(z.string().min(1).max(40)).max(20).default([]),
  })
  .strict();

const ListQuery = z.object({ q: z.string().max(80).optional(), limit: z.coerce.number().int().min(1).max(100).default(50) }).strict();

type IdeaRow = {
  id: string;
  author_id: string;
  title: string;
  body: string;
  tags_json: string;
  created_at: number;
};

async function decorate(row: IdeaRow, viewerId: string | null) {
  const db = getDb();
  const author = (await db.prepare('SELECT id, name, username, avatar_url, is_verified, subscription_tier FROM users WHERE id = ?').get(row.author_id)) as
    | { id: string; name: string; username: string; avatar_url: string | null; is_verified: number; subscription_tier: string | null }
    | undefined;
  const savesCount = ((await db.prepare('SELECT COUNT(*) AS c FROM innovation_saves WHERE idea_id = ?').get(row.id)) as { c: number }).c;
  const isSaved = viewerId
    ? !!(await db.prepare('SELECT 1 FROM innovation_saves WHERE idea_id = ? AND user_id = ?').get(row.id, viewerId))
    : false;
  return {
    id: row.id,
    title: row.title,
    body: row.body,
    tags: JSON.parse(row.tags_json) as string[],
    createdAt: row.created_at,
    author: author
      ? { id: author.id, name: author.name, username: author.username, avatar: author.avatar_url, ...personBadges(author) }
      : null,
    savesCount,
    isSaved,
  };
}

const routes: FastifyPluginAsync = async (app) => {
  app.post('/ideas', { preHandler: requireUser }, async (req, reply) => {
    const userId = currentUserId(req);
    const body = parseBody(req, CreateIdeaBody);
    const id = makeId('idea');
    await getDb()
      .prepare('INSERT INTO innovation_ideas (id, author_id, title, body, tags_json, created_at) VALUES (?, ?, ?, ?, ?, ?)')
      .run(id, userId, body.title, body.body, JSON.stringify(body.tags), Date.now());
    const row = (await getDb().prepare('SELECT * FROM innovation_ideas WHERE id = ?').get(id)) as IdeaRow;
    reply.code(201);
    return { idea: await decorate(row, userId) };
  });

  app.get('/ideas', { preHandler: optionalUser }, async (req) => {
    const q = parseQuery(req, ListQuery);
    const params: unknown[] = [];
    let where = '1=1';
    if (q.q) {
      where = '(title ILIKE ? OR body ILIKE ?)';
      const like = `%${q.q.replace(/[%_]/g, '')}%`;
      params.push(like, like);
    }
    const rows = (await getDb()
      .prepare(`SELECT * FROM innovation_ideas WHERE ${where} ORDER BY created_at DESC LIMIT ?`)
      .all(...params, q.limit)) as IdeaRow[];
    const viewerId = tryCurrentUserId(req);
    return { ideas: await Promise.all(rows.map((r) => decorate(r, viewerId))) };
  });

  app.post('/ideas/:id/save', { preHandler: requireUser }, async (req) => {
    const userId = currentUserId(req);
    const { id } = parseParams(req, IdParam);
    const db = getDb();
    if (!(await db.prepare('SELECT 1 FROM innovation_ideas WHERE id = ?').get(id))) throw NotFound('idea not found');
    const exists = await db.prepare('SELECT 1 FROM innovation_saves WHERE idea_id = ? AND user_id = ?').get(id, userId);
    if (exists) {
      await db.prepare('DELETE FROM innovation_saves WHERE idea_id = ? AND user_id = ?').run(id, userId);
      return { isSaved: false };
    }
    await db.prepare('INSERT INTO innovation_saves (idea_id, user_id, saved_at) VALUES (?, ?, ?)').run(id, userId, Date.now());
    return { isSaved: true };
  });
};

export default routes;
