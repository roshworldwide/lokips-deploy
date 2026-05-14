import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { getDb } from '../db.js';
import { currentUserId, optionalUser, requireUser, tryCurrentUserId } from '../auth/middleware.js';
import { Forbidden, NotFound } from '../lib/errors.js';
import { parseBody, parseParams, parseQuery, IdParam } from '../lib/validate.js';
import { makeId } from '../lib/paginate.js';
import { pushTo } from '../lib/pushNotify.js';

const slugify = (s: string) =>
  s.toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || `t-${Date.now().toString(36)}`;

const CreateToolBody = z
  .object({
    name: z.string().trim().min(1).max(120),
    tagline: z.string().max(200).default(''),
    description: z.string().max(8000).default(''),
    category: z.string().max(60).optional(),
    image: z.string().url().nullable().optional(),
    websiteUrl: z.string().url().nullable().optional(),
    priceInr: z.number().int().min(0).max(10_000_000).default(0),
    isPublished: z.boolean().default(false),
    tags: z.array(z.string().min(1).max(40)).max(20).default([]),
  })
  .strict();

const UpdateToolBody = CreateToolBody.partial();

const ListQuery = z
  .object({
    q: z.string().max(80).optional(),
    category: z.string().max(60).optional(),
    ownerId: z.string().max(128).optional(),
    limit: z.coerce.number().int().min(1).max(100).default(50),
  })
  .strict();

const CommentBody = z.object({ content: z.string().trim().min(1).max(2000) }).strict();
const ReportBody = z.object({ reason: z.string().min(1).max(500) }).strict();
const CollabBody = z.object({ message: z.string().max(2000).optional() }).strict();
const CollabActionParam = z.object({ id: z.string().min(1).max(128), requestId: z.string().min(1).max(128) }).strict();

type ToolRow = {
  id: string;
  owner_id: string;
  name: string;
  slug: string;
  tagline: string;
  description: string;
  category: string | null;
  image_url: string | null;
  website_url: string | null;
  price_inr: number;
  is_published: number;
  created_at: number;
  updated_at: number;
};

function decorateTool(row: ToolRow, viewerId: string | null) {
  const db = getDb();
  const owner = db.prepare('SELECT id, name, username, avatar_url FROM users WHERE id = ?').get(row.owner_id) as
    | { id: string; name: string; username: string; avatar_url: string | null }
    | undefined;
  const tags = (db.prepare('SELECT tag FROM tool_tags WHERE tool_id = ?').all(row.id) as { tag: string }[]).map((r) => r.tag);
  const likes = (db.prepare('SELECT COUNT(*) AS c FROM tool_likes WHERE tool_id = ?').get(row.id) as { c: number }).c;
  const saves = (db.prepare('SELECT COUNT(*) AS c FROM tool_saves WHERE tool_id = ?').get(row.id) as { c: number }).c;
  const comments = (db.prepare('SELECT COUNT(*) AS c FROM tool_comments WHERE tool_id = ?').get(row.id) as { c: number }).c;
  let isLiked = false;
  let isSaved = false;
  if (viewerId) {
    isLiked = !!db.prepare('SELECT 1 FROM tool_likes WHERE tool_id = ? AND user_id = ?').get(row.id, viewerId);
    isSaved = !!db.prepare('SELECT 1 FROM tool_saves WHERE tool_id = ? AND user_id = ?').get(row.id, viewerId);
  }
  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    tagline: row.tagline,
    description: row.description,
    category: row.category,
    imageUrl: row.image_url,
    websiteUrl: row.website_url,
    priceInr: row.price_inr,
    isPublished: !!row.is_published,
    tags,
    sellerId: row.owner_id,
    publisherName: owner?.name ?? null,
    publisherHandle: owner?.username ?? null,
    publisherAvatar: owner?.avatar_url ?? null,
    likesCount: likes,
    savesCount: saves,
    commentsCount: comments,
    isLiked,
    isSaved,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

const routes: FastifyPluginAsync = async (app) => {
  app.post('/', { preHandler: requireUser }, async (req, reply) => {
    const userId = currentUserId(req);
    const body = parseBody(req, CreateToolBody);
    const db = getDb();
    let slug = slugify(body.name);
    if (db.prepare('SELECT 1 FROM tools WHERE slug = ?').get(slug)) slug = `${slug}-${Date.now().toString(36)}`;
    const id = makeId('tol');
    const now = Date.now();
    db.transaction(() => {
      db.prepare(
        `INSERT INTO tools (id, owner_id, name, slug, tagline, description, category, image_url, website_url, price_inr, is_published, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).run(
        id,
        userId,
        body.name,
        slug,
        body.tagline,
        body.description,
        body.category ?? null,
        body.image ?? null,
        body.websiteUrl ?? null,
        body.priceInr,
        body.isPublished ? 1 : 0,
        now,
        now,
      );
      const ins = db.prepare('INSERT OR IGNORE INTO tool_tags (tool_id, tag) VALUES (?, ?)');
      for (const t of body.tags) ins.run(id, t);
    })();
    const row = db.prepare('SELECT * FROM tools WHERE id = ?').get(id) as ToolRow;
    reply.code(201);
    return { tool: decorateTool(row, userId) };
  });

  app.get('/', { preHandler: optionalUser }, async (req) => {
    const q = parseQuery(req, ListQuery);
    const params: unknown[] = [];
    let where = 'is_published = 1';
    if (q.ownerId) {
      where = 'owner_id = ?';
      params.push(q.ownerId);
    }
    if (q.category) {
      where += ' AND category = ?';
      params.push(q.category);
    }
    if (q.q) {
      where += ' AND (name LIKE ? OR tagline LIKE ? OR description LIKE ?)';
      const like = `%${q.q.replace(/[%_]/g, '')}%`;
      params.push(like, like, like);
    }
    const rows = getDb()
      .prepare(`SELECT * FROM tools WHERE ${where} ORDER BY created_at DESC LIMIT ?`)
      .all(...params, q.limit) as ToolRow[];
    return { tools: rows.map((r) => decorateTool(r, tryCurrentUserId(req))) };
  });

  // GET /saved — viewer's saved tools. MUST be declared before /:id below,
  // otherwise Fastify routes /saved → handler with id="saved".
  app.get('/saved', { preHandler: requireUser }, async (req) => {
    const userId = currentUserId(req);
    const rows = getDb()
      .prepare(
        `SELECT t.* FROM tools t
         JOIN tool_saves ts ON ts.tool_id = t.id
         WHERE ts.user_id = ?
         ORDER BY ts.saved_at DESC
         LIMIT 200`,
      )
      .all(userId) as ToolRow[];
    return { tools: rows.map((r) => decorateTool(r, userId)) };
  });

  app.get('/:id', { preHandler: optionalUser }, async (req) => {
    const { id } = parseParams(req, IdParam);
    const row = getDb().prepare('SELECT * FROM tools WHERE id = ? OR slug = ?').get(id, id) as ToolRow | undefined;
    if (!row) throw NotFound('tool not found');
    return { tool: decorateTool(row, tryCurrentUserId(req)) };
  });

  app.patch('/:id', { preHandler: requireUser }, async (req) => {
    const userId = currentUserId(req);
    const { id } = parseParams(req, IdParam);
    const body = parseBody(req, UpdateToolBody);
    const db = getDb();
    const row = db.prepare('SELECT owner_id FROM tools WHERE id = ?').get(id) as { owner_id: string } | undefined;
    if (!row) throw NotFound('tool not found');
    if (row.owner_id !== userId) throw Forbidden('not your tool');

    const M: Record<string, string> = {
      name: 'name',
      tagline: 'tagline',
      description: 'description',
      category: 'category',
      image: 'image_url',
      websiteUrl: 'website_url',
      priceInr: 'price_inr',
      isPublished: 'is_published',
    };
    const sets: string[] = [];
    const vals: unknown[] = [];
    for (const [k, v] of Object.entries(body)) {
      if (k === 'tags') continue;
      const col = M[k];
      if (!col) continue;
      sets.push(`${col} = ?`);
      vals.push(typeof v === 'boolean' ? (v ? 1 : 0) : v);
    }
    db.transaction(() => {
      if (sets.length) {
        sets.push('updated_at = ?');
        vals.push(Date.now());
        db.prepare(`UPDATE tools SET ${sets.join(', ')} WHERE id = ?`).run(...vals, id);
      }
      if (body.tags) {
        db.prepare('DELETE FROM tool_tags WHERE tool_id = ?').run(id);
        const ins = db.prepare('INSERT OR IGNORE INTO tool_tags (tool_id, tag) VALUES (?, ?)');
        for (const t of body.tags) ins.run(id, t);
      }
    })();
    const updated = db.prepare('SELECT * FROM tools WHERE id = ?').get(id) as ToolRow;
    return { tool: decorateTool(updated, userId) };
  });

  app.delete('/:id', { preHandler: requireUser }, async (req) => {
    const userId = currentUserId(req);
    const { id } = parseParams(req, IdParam);
    const db = getDb();
    const row = db.prepare('SELECT owner_id FROM tools WHERE id = ?').get(id) as { owner_id: string } | undefined;
    if (!row) throw NotFound('tool not found');
    if (row.owner_id !== userId) throw Forbidden('not your tool');
    db.prepare('DELETE FROM tools WHERE id = ?').run(id);
    return { ok: true };
  });

  app.post('/:id/like', { preHandler: requireUser }, async (req) => {
    const userId = currentUserId(req);
    const { id } = parseParams(req, IdParam);
    const db = getDb();
    if (!db.prepare('SELECT 1 FROM tools WHERE id = ?').get(id)) throw NotFound('tool not found');
    db.prepare('INSERT OR IGNORE INTO tool_likes (tool_id, user_id, created_at) VALUES (?, ?, ?)').run(id, userId, Date.now());
    return { isLiked: true };
  });
  app.delete('/:id/like', { preHandler: requireUser }, async (req) => {
    const userId = currentUserId(req);
    const { id } = parseParams(req, IdParam);
    getDb().prepare('DELETE FROM tool_likes WHERE tool_id = ? AND user_id = ?').run(id, userId);
    return { isLiked: false };
  });
  app.post('/:id/save', { preHandler: requireUser }, async (req) => {
    const userId = currentUserId(req);
    const { id } = parseParams(req, IdParam);
    const db = getDb();
    if (!db.prepare('SELECT 1 FROM tools WHERE id = ?').get(id)) throw NotFound('tool not found');
    db.prepare('INSERT OR IGNORE INTO tool_saves (tool_id, user_id, saved_at) VALUES (?, ?, ?)').run(id, userId, Date.now());
    return { isSaved: true };
  });
  app.delete('/:id/save', { preHandler: requireUser }, async (req) => {
    const userId = currentUserId(req);
    const { id } = parseParams(req, IdParam);
    getDb().prepare('DELETE FROM tool_saves WHERE tool_id = ? AND user_id = ?').run(id, userId);
    return { isSaved: false };
  });

  app.post('/:id/report', { preHandler: requireUser }, async (req) => {
    const userId = currentUserId(req);
    const { id } = parseParams(req, IdParam);
    const body = parseBody(req, ReportBody);
    getDb()
      .prepare('INSERT INTO tool_reports (tool_id, reporter_id, reason, created_at) VALUES (?, ?, ?, ?)')
      .run(id, userId, body.reason, Date.now());
    return { ok: true };
  });

  app.get('/:id/comments', async (req) => {
    const { id } = parseParams(req, IdParam);
    const rows = getDb()
      .prepare(
        `SELECT c.id, c.content, c.created_at, u.id AS uid, u.name, u.username, u.avatar_url
         FROM tool_comments c JOIN users u ON u.id = c.user_id WHERE c.tool_id = ?
         ORDER BY c.created_at ASC LIMIT 200`,
      )
      .all(id) as { id: string; content: string; created_at: number; uid: string; name: string; username: string; avatar_url: string | null }[];
    return {
      comments: rows.map((r) => ({
        id: r.id,
        content: r.content,
        createdAt: r.created_at,
        author: { id: r.uid, name: r.name, username: r.username, avatar: r.avatar_url },
      })),
    };
  });

  app.post('/:id/comments', { preHandler: requireUser }, async (req, reply) => {
    const userId = currentUserId(req);
    const { id } = parseParams(req, IdParam);
    const body = parseBody(req, CommentBody);
    const db = getDb();
    if (!db.prepare('SELECT 1 FROM tools WHERE id = ?').get(id)) throw NotFound('tool not found');
    const cid = makeId('tcm');
    db.prepare('INSERT INTO tool_comments (id, tool_id, user_id, content, created_at) VALUES (?, ?, ?, ?, ?)').run(
      cid,
      id,
      userId,
      body.content,
      Date.now(),
    );
    reply.code(201);
    return { id: cid };
  });

  app.post('/:id/collaborate', { preHandler: requireUser }, async (req, reply) => {
    const userId = currentUserId(req);
    const { id } = parseParams(req, IdParam);
    const body = parseBody(req, CollabBody);
    const db = getDb();
    const tool = db.prepare('SELECT owner_id, name FROM tools WHERE id = ?').get(id) as { owner_id: string; name: string } | undefined;
    if (!tool) throw NotFound('tool not found');
    if (tool.owner_id === userId) throw Forbidden('cannot collaborate on own tool');
    const reqId = makeId('col');
    db.prepare(
      `INSERT INTO tool_collaboration_requests (id, tool_id, requester_id, message, created_at) VALUES (?, ?, ?, ?, ?)`,
    ).run(reqId, id, userId, body.message ?? null, Date.now());
    const me = db.prepare('SELECT name, username, avatar_url FROM users WHERE id = ?').get(userId) as
      | { name: string; username: string; avatar_url: string | null }
      | undefined;
    db.prepare(
      `INSERT INTO notifications (id, user_id, actor_id, type, tool_id, payload_json, created_at)
       VALUES (?, ?, ?, 'collaboration_request', ?, ?, ?)`,
    ).run(
      makeId('ntf'),
      tool.owner_id,
      userId,
      id,
      JSON.stringify({
        userName: me?.name,
        userHandle: me?.username,
        userAvatar: me?.avatar_url,
        toolName: tool.name,
        message: body.message ?? '',
        requestId: reqId,
      }),
      Date.now(),
    );
    void pushTo(tool.owner_id, {
      title: me?.name ?? 'Someone',
      body: `wants to collaborate on ${tool.name}`,
      type: 'collaboration_request',
      actorId: userId,
    });
    reply.code(201);
    return { requestId: reqId };
  });

  app.post('/:id/collaborate/:requestId/accept', { preHandler: requireUser }, async (req) => {
    const userId = currentUserId(req);
    const { id, requestId } = parseParams(req, CollabActionParam);
    const db = getDb();
    const tool = db.prepare('SELECT owner_id FROM tools WHERE id = ?').get(id) as { owner_id: string } | undefined;
    if (!tool) throw NotFound('tool not found');
    if (tool.owner_id !== userId) throw Forbidden('only the tool owner can accept');
    const r = db
      .prepare("UPDATE tool_collaboration_requests SET status = 'accepted', responded_at = ? WHERE id = ? AND tool_id = ?")
      .run(Date.now(), requestId, id);
    if (r.changes === 0) throw NotFound('request not found');
    return { ok: true };
  });
};

export default routes;
