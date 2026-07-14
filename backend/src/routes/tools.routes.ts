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
const VersionBody = z
  .object({
    version: z.string().trim().min(1).max(40),
    notes: z.string().max(2000).optional(),
    fileUrl: z.string().url().max(2048).optional(),
  })
  .strict();
const VersionActionParam = z.object({ id: z.string().min(1).max(128), versionId: z.string().min(1).max(128) }).strict();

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

async function decorateTool(row: ToolRow, viewerId: string | null) {
  const db = getDb();
  const owner = (await db.prepare('SELECT id, name, username, avatar_url FROM users WHERE id = ?').get(row.owner_id)) as
    | { id: string; name: string; username: string; avatar_url: string | null }
    | undefined;
  const tags = ((await db.prepare('SELECT tag FROM tool_tags WHERE tool_id = ?').all(row.id)) as { tag: string }[]).map((r) => r.tag);
  const likes = ((await db.prepare('SELECT COUNT(*) AS c FROM tool_likes WHERE tool_id = ?').get(row.id)) as { c: number }).c;
  const saves = ((await db.prepare('SELECT COUNT(*) AS c FROM tool_saves WHERE tool_id = ?').get(row.id)) as { c: number }).c;
  const comments = ((await db.prepare('SELECT COUNT(*) AS c FROM tool_comments WHERE tool_id = ?').get(row.id)) as { c: number }).c;
  let isLiked = false;
  let isSaved = false;
  if (viewerId) {
    isLiked = !!(await db.prepare('SELECT 1 FROM tool_likes WHERE tool_id = ? AND user_id = ?').get(row.id, viewerId));
    isSaved = !!(await db.prepare('SELECT 1 FROM tool_saves WHERE tool_id = ? AND user_id = ?').get(row.id, viewerId));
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
    if (await db.prepare('SELECT 1 FROM tools WHERE slug = ?').get(slug)) slug = `${slug}-${Date.now().toString(36)}`;
    const id = makeId('tol');
    const now = Date.now();
    await db.transaction(async () => {
      await db.prepare(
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
      const ins = db.prepare('INSERT INTO tool_tags (tool_id, tag) VALUES (?, ?) ON CONFLICT DO NOTHING');
      for (const t of body.tags) await ins.run(id, t);
    })();
    const row = (await db.prepare('SELECT * FROM tools WHERE id = ?').get(id)) as ToolRow;
    reply.code(201);
    return { tool: await decorateTool(row, userId) };
  });

  app.get('/', { preHandler: optionalUser }, async (req) => {
    const q = parseQuery(req, ListQuery);
    const params: unknown[] = [];
    let where = 'is_published = 1';
    if (q.ownerId) {
      // The owner sees all their tools (live + offline); others see only published.
      where = q.ownerId === tryCurrentUserId(req) ? 'owner_id = ?' : 'owner_id = ? AND is_published = 1';
      params.push(q.ownerId);
    }
    if (q.category) {
      where += ' AND category = ?';
      params.push(q.category);
    }
    if (q.q) {
      where += ' AND (name ILIKE ? OR tagline ILIKE ? OR description ILIKE ?)';
      const like = `%${q.q.replace(/[%_]/g, '')}%`;
      params.push(like, like, like);
    }
    const rows = (await getDb()
      .prepare(`SELECT * FROM tools WHERE ${where} ORDER BY created_at DESC LIMIT ?`)
      .all(...params, q.limit)) as ToolRow[];
    return { tools: await Promise.all(rows.map((r) => decorateTool(r, tryCurrentUserId(req)))) };
  });

  // GET /saved — viewer's saved tools. MUST be declared before /:id below,
  // otherwise Fastify routes /saved → handler with id="saved".
  app.get('/saved', { preHandler: requireUser }, async (req) => {
    const userId = currentUserId(req);
    const rows = (await getDb()
      .prepare(
        `SELECT t.* FROM tools t
         JOIN tool_saves ts ON ts.tool_id = t.id
         WHERE ts.user_id = ?
         ORDER BY ts.saved_at DESC
         LIMIT 200`,
      )
      .all(userId)) as ToolRow[];
    return { tools: await Promise.all(rows.map((r) => decorateTool(r, userId))) };
  });

  // GET /collaborations/me — everything the Manage Projects page needs:
  //   incoming           pending collaboration requests for tools I OWN
  //   collaborating      tools where I'm an ACCEPTED collaborator
  //   collaboratorsByTool accepted collaborators on each tool I own (with requestId)
  // Declared before /:id so it isn't captured as id="collaborations".
  app.get('/collaborations/me', { preHandler: requireUser }, async (req) => {
    const userId = currentUserId(req);
    const db = getDb();

    const incomingRows = (await db
      .prepare(
        `SELECT cr.id AS "requestId", cr.tool_id AS "toolId", cr.message, cr.created_at AS "createdAt",
                t.name AS "toolName",
                u.id AS "requesterId", u.name AS "requesterName", u.username AS "requesterHandle", u.avatar_url AS "requesterAvatar"
           FROM tool_collaboration_requests cr
           JOIN tools t ON t.id = cr.tool_id
           JOIN users u ON u.id = cr.requester_id
          WHERE t.owner_id = ? AND cr.status = 'pending'
          ORDER BY cr.created_at DESC`,
      )
      .all(userId)) as {
      requestId: string; toolId: string; message: string | null; createdAt: number; toolName: string;
      requesterId: string; requesterName: string; requesterHandle: string; requesterAvatar: string | null;
    }[];

    const collaboratingRows = (await db
      .prepare(
        `SELECT t.* FROM tools t
           JOIN tool_collaboration_requests cr ON cr.tool_id = t.id
          WHERE cr.requester_id = ? AND cr.status = 'accepted'
          ORDER BY t.created_at DESC`,
      )
      .all(userId)) as ToolRow[];

    const acceptedRows = (await db
      .prepare(
        `SELECT cr.id AS "requestId", cr.tool_id AS "toolId",
                u.id AS "userId", u.name AS "userName", u.username AS "userHandle", u.avatar_url AS "userAvatar"
           FROM tool_collaboration_requests cr
           JOIN tools t ON t.id = cr.tool_id
           JOIN users u ON u.id = cr.requester_id
          WHERE t.owner_id = ? AND cr.status = 'accepted'
          ORDER BY cr.responded_at DESC`,
      )
      .all(userId)) as {
      requestId: string; toolId: string; userId: string; userName: string; userHandle: string; userAvatar: string | null;
    }[];

    const collaboratorsByTool: Record<string, unknown[]> = {};
    for (const a of acceptedRows) {
      (collaboratorsByTool[a.toolId] ??= []).push({
        requestId: a.requestId,
        userId: a.userId,
        userName: a.userName,
        userHandle: a.userHandle,
        userAvatar: a.userAvatar,
      });
    }

    return {
      incoming: incomingRows.map((r) => ({
        requestId: r.requestId,
        toolId: r.toolId,
        toolName: r.toolName,
        message: r.message,
        createdAt: r.createdAt,
        requester: { id: r.requesterId, name: r.requesterName, username: r.requesterHandle, avatar: r.requesterAvatar },
      })),
      collaborating: await Promise.all(collaboratingRows.map((t) => decorateTool(t, userId))),
      collaboratorsByTool,
    };
  });

  app.get('/:id', { preHandler: optionalUser }, async (req) => {
    const { id } = parseParams(req, IdParam);
    const row = (await getDb().prepare('SELECT * FROM tools WHERE id = ? OR slug = ?').get(id, id)) as ToolRow | undefined;
    if (!row) throw NotFound('tool not found');
    return { tool: await decorateTool(row, tryCurrentUserId(req)) };
  });

  app.patch('/:id', { preHandler: requireUser }, async (req) => {
    const userId = currentUserId(req);
    const { id } = parseParams(req, IdParam);
    const body = parseBody(req, UpdateToolBody);
    const db = getDb();
    const row = (await db.prepare('SELECT owner_id FROM tools WHERE id = ?').get(id)) as { owner_id: string } | undefined;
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
    await db.transaction(async () => {
      if (sets.length) {
        sets.push('updated_at = ?');
        vals.push(Date.now());
        await db.prepare(`UPDATE tools SET ${sets.join(', ')} WHERE id = ?`).run(...vals, id);
      }
      if (body.tags) {
        await db.prepare('DELETE FROM tool_tags WHERE tool_id = ?').run(id);
        const ins = db.prepare('INSERT INTO tool_tags (tool_id, tag) VALUES (?, ?) ON CONFLICT DO NOTHING');
        for (const t of body.tags) await ins.run(id, t);
      }
    })();
    const updated = (await db.prepare('SELECT * FROM tools WHERE id = ?').get(id)) as ToolRow;
    return { tool: await decorateTool(updated, userId) };
  });

  app.delete('/:id', { preHandler: requireUser }, async (req) => {
    const userId = currentUserId(req);
    const { id } = parseParams(req, IdParam);
    const db = getDb();
    const row = (await db.prepare('SELECT owner_id FROM tools WHERE id = ?').get(id)) as { owner_id: string } | undefined;
    if (!row) throw NotFound('tool not found');
    if (row.owner_id !== userId) throw Forbidden('not your tool');
    await db.prepare('DELETE FROM tools WHERE id = ?').run(id);
    return { ok: true };
  });

  app.post('/:id/like', { preHandler: requireUser }, async (req) => {
    const userId = currentUserId(req);
    const { id } = parseParams(req, IdParam);
    const db = getDb();
    if (!(await db.prepare('SELECT 1 FROM tools WHERE id = ?').get(id))) throw NotFound('tool not found');
    await db.prepare('INSERT INTO tool_likes (tool_id, user_id, created_at) VALUES (?, ?, ?) ON CONFLICT DO NOTHING').run(id, userId, Date.now());
    return { isLiked: true };
  });
  app.delete('/:id/like', { preHandler: requireUser }, async (req) => {
    const userId = currentUserId(req);
    const { id } = parseParams(req, IdParam);
    await getDb().prepare('DELETE FROM tool_likes WHERE tool_id = ? AND user_id = ?').run(id, userId);
    return { isLiked: false };
  });
  app.post('/:id/save', { preHandler: requireUser }, async (req) => {
    const userId = currentUserId(req);
    const { id } = parseParams(req, IdParam);
    const db = getDb();
    if (!(await db.prepare('SELECT 1 FROM tools WHERE id = ?').get(id))) throw NotFound('tool not found');
    await db.prepare('INSERT INTO tool_saves (tool_id, user_id, saved_at) VALUES (?, ?, ?) ON CONFLICT DO NOTHING').run(id, userId, Date.now());
    return { isSaved: true };
  });
  app.delete('/:id/save', { preHandler: requireUser }, async (req) => {
    const userId = currentUserId(req);
    const { id } = parseParams(req, IdParam);
    await getDb().prepare('DELETE FROM tool_saves WHERE tool_id = ? AND user_id = ?').run(id, userId);
    return { isSaved: false };
  });

  app.post('/:id/report', { preHandler: requireUser }, async (req) => {
    const userId = currentUserId(req);
    const { id } = parseParams(req, IdParam);
    const body = parseBody(req, ReportBody);
    await getDb()
      .prepare('INSERT INTO tool_reports (tool_id, reporter_id, reason, created_at) VALUES (?, ?, ?, ?)')
      .run(id, userId, body.reason, Date.now());
    return { ok: true };
  });

  app.get('/:id/comments', async (req) => {
    const { id } = parseParams(req, IdParam);
    const rows = (await getDb()
      .prepare(
        `SELECT c.id, c.content, c.created_at, u.id AS uid, u.name, u.username, u.avatar_url
         FROM tool_comments c JOIN users u ON u.id = c.user_id WHERE c.tool_id = ?
         ORDER BY c.created_at ASC LIMIT 200`,
      )
      .all(id)) as { id: string; content: string; created_at: number; uid: string; name: string; username: string; avatar_url: string | null }[];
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
    if (!(await db.prepare('SELECT 1 FROM tools WHERE id = ?').get(id))) throw NotFound('tool not found');
    const cid = makeId('tcm');
    await db.prepare('INSERT INTO tool_comments (id, tool_id, user_id, content, created_at) VALUES (?, ?, ?, ?, ?)').run(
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
    const tool = (await db.prepare('SELECT owner_id, name FROM tools WHERE id = ?').get(id)) as { owner_id: string; name: string } | undefined;
    if (!tool) throw NotFound('tool not found');
    if (tool.owner_id === userId) throw Forbidden('cannot collaborate on own tool');
    const reqId = makeId('col');
    await db.prepare(
      `INSERT INTO tool_collaboration_requests (id, tool_id, requester_id, message, created_at) VALUES (?, ?, ?, ?, ?)`,
    ).run(reqId, id, userId, body.message ?? null, Date.now());
    const me = (await db.prepare('SELECT name, username, avatar_url FROM users WHERE id = ?').get(userId)) as
      | { name: string; username: string; avatar_url: string | null }
      | undefined;
    await db.prepare(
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
    const tool = (await db.prepare('SELECT owner_id FROM tools WHERE id = ?').get(id)) as { owner_id: string } | undefined;
    if (!tool) throw NotFound('tool not found');
    if (tool.owner_id !== userId) throw Forbidden('only the tool owner can accept');
    const r = await db
      .prepare("UPDATE tool_collaboration_requests SET status = 'accepted', responded_at = ? WHERE id = ? AND tool_id = ?")
      .run(Date.now(), requestId, id);
    if (r.changes === 0) throw NotFound('request not found');
    return { ok: true };
  });

  app.post('/:id/collaborate/:requestId/reject', { preHandler: requireUser }, async (req) => {
    const userId = currentUserId(req);
    const { id, requestId } = parseParams(req, CollabActionParam);
    const db = getDb();
    const tool = (await db.prepare('SELECT owner_id FROM tools WHERE id = ?').get(id)) as { owner_id: string } | undefined;
    if (!tool) throw NotFound('tool not found');
    if (tool.owner_id !== userId) throw Forbidden('only the tool owner can reject');
    const r = await db
      .prepare("UPDATE tool_collaboration_requests SET status = 'rejected', responded_at = ? WHERE id = ? AND tool_id = ?")
      .run(Date.now(), requestId, id);
    if (r.changes === 0) throw NotFound('request not found');
    return { ok: true };
  });

  // ── Tool version submissions ─────────────────────────────────────────────────
  async function decorateVersion(v: {
    id: string; tool_id: string; uploader_id: string; version: string; notes: string | null;
    file_url: string | null; status: string; created_at: number; responded_at: number | null;
  }) {
    const u = (await getDb().prepare('SELECT name, username, avatar_url FROM users WHERE id = ?').get(v.uploader_id)) as
      | { name: string; username: string; avatar_url: string | null } | undefined;
    return {
      id: v.id, toolId: v.tool_id, uploaderId: v.uploader_id, version: v.version, notes: v.notes,
      fileUrl: v.file_url, status: v.status, createdAt: v.created_at, respondedAt: v.responded_at,
      uploaderName: u?.name ?? null, uploaderHandle: u?.username ?? null, uploaderAvatar: u?.avatar_url ?? null,
    };
  }

  app.get('/:id/versions', { preHandler: requireUser }, async (req) => {
    const userId = currentUserId(req);
    const { id } = parseParams(req, IdParam);
    const db = getDb();
    const tool = (await db.prepare('SELECT owner_id FROM tools WHERE id = ?').get(id)) as { owner_id: string } | undefined;
    if (!tool) throw NotFound('tool not found');
    // Owner sees every submission; others see only their own.
    const rows =
      tool.owner_id === userId
        ? await db.prepare('SELECT * FROM tool_versions WHERE tool_id = ? ORDER BY created_at DESC').all(id)
        : await db.prepare('SELECT * FROM tool_versions WHERE tool_id = ? AND uploader_id = ? ORDER BY created_at DESC').all(id, userId);
    return { versions: await Promise.all((rows as Parameters<typeof decorateVersion>[0][]).map(decorateVersion)) };
  });

  app.post('/:id/versions', { preHandler: requireUser }, async (req, reply) => {
    const userId = currentUserId(req);
    const { id } = parseParams(req, IdParam);
    const body = parseBody(req, VersionBody);
    const db = getDb();
    if (!(await db.prepare('SELECT 1 FROM tools WHERE id = ?').get(id))) throw NotFound('tool not found');
    const vid = makeId('tv');
    await db.prepare(
      `INSERT INTO tool_versions (id, tool_id, uploader_id, version, notes, file_url, status, created_at)
       VALUES (?, ?, ?, ?, ?, ?, 'pending', ?)`,
    ).run(vid, id, userId, body.version, body.notes ?? null, body.fileUrl ?? null, Date.now());
    const tool = (await db.prepare('SELECT owner_id, name FROM tools WHERE id = ?').get(id)) as { owner_id: string; name: string };
    if (tool.owner_id !== userId) {
      const me = (await db.prepare('SELECT name, username, avatar_url FROM users WHERE id = ?').get(userId)) as
        | { name: string; username: string; avatar_url: string | null } | undefined;
      await db.prepare(
        `INSERT INTO notifications (id, user_id, actor_id, type, tool_id, payload_json, created_at)
         VALUES (?, ?, ?, 'tool_version', ?, ?, ?)`,
      ).run(makeId('ntf'), tool.owner_id, userId, id, JSON.stringify({ userName: me?.name, userHandle: me?.username, userAvatar: me?.avatar_url, toolName: tool.name, version: body.version, versionId: vid }), Date.now());
      void pushTo(tool.owner_id, { title: me?.name ?? 'A collaborator', body: `submitted v${body.version} for ${tool.name}`, type: 'tool_version', actorId: userId });
    }
    const row = (await db.prepare('SELECT * FROM tool_versions WHERE id = ?').get(vid)) as Parameters<typeof decorateVersion>[0];
    reply.code(201);
    return { version: await decorateVersion(row) };
  });

  const respondToVersion = (status: 'approved' | 'rejected') =>
    async (req: import('fastify').FastifyRequest) => {
      const userId = currentUserId(req);
      const { id, versionId } = parseParams(req, VersionActionParam);
      const db = getDb();
      const tool = (await db.prepare('SELECT owner_id FROM tools WHERE id = ?').get(id)) as { owner_id: string } | undefined;
      if (!tool) throw NotFound('tool not found');
      if (tool.owner_id !== userId) throw Forbidden('only the tool owner can respond');
      const v = (await db.prepare('SELECT * FROM tool_versions WHERE id = ? AND tool_id = ?').get(versionId, id)) as
        | Parameters<typeof decorateVersion>[0] | undefined;
      if (!v) throw NotFound('version not found');
      await db.transaction(async () => {
        await db.prepare('UPDATE tool_versions SET status = ?, responded_at = ? WHERE id = ?').run(status, Date.now(), versionId);
        if (status === 'approved') await db.prepare('UPDATE tools SET updated_at = ? WHERE id = ?').run(Date.now(), id);
        await db.prepare(
          `INSERT INTO notifications (id, user_id, actor_id, type, tool_id, payload_json, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?)`,
        ).run(makeId('ntf'), v.uploader_id, userId, status === 'approved' ? 'tool_version_approved' : 'tool_version_rejected', id, JSON.stringify({ version: v.version, versionId }), Date.now());
      })();
      const updated = (await db.prepare('SELECT * FROM tool_versions WHERE id = ?').get(versionId)) as Parameters<typeof decorateVersion>[0];
      return { version: await decorateVersion(updated) };
    };

  app.post('/:id/versions/:versionId/approve', { preHandler: requireUser }, respondToVersion('approved'));
  app.post('/:id/versions/:versionId/reject', { preHandler: requireUser }, respondToVersion('rejected'));
};

export default routes;
