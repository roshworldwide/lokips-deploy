import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { getDb } from '../db.js';
import { currentUserId, optionalUser, requireUser, tryCurrentUserId } from '../auth/middleware.js';
import { Conflict, Forbidden, NotFound } from '../lib/errors.js';
import { parseBody, parseParams, parseQuery, IdParam } from '../lib/validate.js';
import { makeId } from '../lib/paginate.js';
import { decoratePosts } from './posts.routes.js';
import type { PostRow } from '../lib/serializers.js';

const slugify = (s: string) =>
  s.toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || `c-${Date.now().toString(36)}`;

const CreateClubBody = z
  .object({
    name: z.string().trim().min(2).max(80),
    description: z.string().max(2000).default(''),
    category: z.string().max(60).optional(),
    isPrivate: z.boolean().default(false),
    requiresApproval: z.boolean().default(false),
    avatar: z.string().url().nullable().optional(),
    banner: z.string().url().nullable().optional(),
    tags: z.array(z.string().min(1).max(40)).max(20).default([]),
  })
  .strict();

const UpdateClubBody = CreateClubBody.partial();

const ListQuery = z
  .object({
    category: z.string().max(60).optional(),
    q: z.string().max(80).optional(),
    limit: z.coerce.number().int().min(1).max(100).default(50),
  })
  .strict();

const ReportPostBody = z.object({ reason: z.string().max(400).optional() }).strict();
const PostIdParam = z.object({ id: z.string().min(1).max(128), postId: z.string().min(1).max(128) }).strict();
const MemberParam = z.object({ id: z.string().min(1).max(128), userId: z.string().min(1).max(128) }).strict();

type ClubRow = {
  id: string;
  name: string;
  slug: string;
  description: string;
  category: string | null;
  is_private: number;
  requires_approval: number;
  owner_id: string;
  avatar_url: string | null;
  banner_url: string | null;
  activity_level: 'high' | 'medium' | 'low';
  is_verified: number;
  created_at: number;
};

function decorateClub(row: ClubRow, viewerId: string | null) {
  const db = getDb();
  const memberCount = (db.prepare("SELECT COUNT(*) AS c FROM club_members WHERE club_id = ? AND status = 'active'").get(row.id) as { c: number }).c;
  const tags = (db.prepare('SELECT tag FROM club_tags WHERE club_id = ?').all(row.id) as { tag: string }[]).map((r) => r.tag);
  const adminIds = (
    db.prepare("SELECT user_id FROM club_members WHERE club_id = ? AND role IN ('admin','owner')").all(row.id) as { user_id: string }[]
  ).map((r) => r.user_id);
  let isJoined = false;
  let memberStatus: string | null = null;
  if (viewerId) {
    const m = db.prepare('SELECT status FROM club_members WHERE club_id = ? AND user_id = ?').get(row.id, viewerId) as
      | { status: string }
      | undefined;
    if (m) {
      memberStatus = m.status;
      isJoined = m.status === 'active';
    }
  }
  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    description: row.description,
    category: row.category,
    isPrivate: !!row.is_private,
    requiresApproval: !!row.requires_approval,
    avatar: row.avatar_url,
    banner: row.banner_url,
    activityLevel: row.activity_level,
    isVerified: !!row.is_verified,
    ownerId: row.owner_id,
    adminIds,
    tags,
    memberCount,
    isJoined,
    memberStatus,
    createdAt: row.created_at,
  };
}

function ensureAdmin(clubId: string, userId: string) {
  const m = getDb()
    .prepare("SELECT role FROM club_members WHERE club_id = ? AND user_id = ? AND status = 'active'")
    .get(clubId, userId) as { role: string } | undefined;
  if (!m || (m.role !== 'admin' && m.role !== 'owner')) throw Forbidden('admin only');
}

const routes: FastifyPluginAsync = async (app) => {
  app.post('/', { preHandler: requireUser }, async (req, reply) => {
    const userId = currentUserId(req);
    const body = parseBody(req, CreateClubBody);
    const db = getDb();
    let slug = slugify(body.name);
    if (db.prepare('SELECT 1 FROM clubs WHERE slug = ?').get(slug)) slug = `${slug}-${Date.now().toString(36)}`;

    const id = makeId('clb');
    const now = Date.now();
    db.transaction(() => {
      db.prepare(
        `INSERT INTO clubs (id, name, slug, description, category, is_private, requires_approval, owner_id, avatar_url, banner_url, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).run(
        id,
        body.name,
        slug,
        body.description,
        body.category ?? null,
        body.isPrivate ? 1 : 0,
        body.requiresApproval ? 1 : 0,
        userId,
        body.avatar ?? null,
        body.banner ?? null,
        now,
      );
      db.prepare(
        "INSERT INTO club_members (club_id, user_id, role, status, joined_at) VALUES (?, ?, 'owner', 'active', ?)",
      ).run(id, userId, now);
      const ins = db.prepare('INSERT OR IGNORE INTO club_tags (club_id, tag) VALUES (?, ?)');
      for (const t of body.tags) ins.run(id, t);
    })();

    const row = db.prepare('SELECT * FROM clubs WHERE id = ?').get(id) as ClubRow;
    reply.code(201);
    return { club: decorateClub(row, userId) };
  });

  app.get('/', { preHandler: optionalUser }, async (req) => {
    const q = parseQuery(req, ListQuery);
    const params: unknown[] = [];
    let where = '1=1';
    if (q.category) {
      where += ' AND category = ?';
      params.push(q.category);
    }
    if (q.q) {
      where += ' AND (name LIKE ? OR description LIKE ?)';
      const like = `%${q.q.replace(/[%_]/g, '')}%`;
      params.push(like, like);
    }
    const rows = getDb()
      .prepare(`SELECT * FROM clubs WHERE ${where} ORDER BY created_at DESC LIMIT ?`)
      .all(...params, q.limit) as ClubRow[];
    return { clubs: rows.map((r) => decorateClub(r, tryCurrentUserId(req))) };
  });

  // Clubs a user belongs to (web Profile "Clubs" tab).
  app.get('/by-member/:userId', { preHandler: optionalUser }, async (req) => {
    const { userId } = parseParams(req, z.object({ userId: z.string().min(1).max(128) }));
    const rows = getDb()
      .prepare(
        `SELECT c.* FROM club_members m
           JOIN clubs c ON c.id = m.club_id
          WHERE m.user_id = ? AND m.status = 'active'
          ORDER BY m.joined_at DESC`,
      )
      .all(userId) as ClubRow[];
    return { clubs: rows.map((r) => decorateClub(r, tryCurrentUserId(req))) };
  });

  app.get('/:id', { preHandler: optionalUser }, async (req) => {
    const { id } = parseParams(req, IdParam);
    const row = getDb().prepare('SELECT * FROM clubs WHERE id = ? OR slug = ?').get(id, id) as ClubRow | undefined;
    if (!row) throw NotFound('club not found');
    return { club: decorateClub(row, tryCurrentUserId(req)) };
  });

  app.patch('/:id', { preHandler: requireUser }, async (req) => {
    const userId = currentUserId(req);
    const { id } = parseParams(req, IdParam);
    const body = parseBody(req, UpdateClubBody);
    ensureAdmin(id, userId);
    const db = getDb();
    const sets: string[] = [];
    const vals: unknown[] = [];
    const M: Record<string, string> = {
      name: 'name',
      description: 'description',
      category: 'category',
      isPrivate: 'is_private',
      requiresApproval: 'requires_approval',
      avatar: 'avatar_url',
      banner: 'banner_url',
    };
    for (const [k, v] of Object.entries(body)) {
      if (k === 'tags') continue;
      const col = M[k];
      if (!col) continue;
      sets.push(`${col} = ?`);
      vals.push(typeof v === 'boolean' ? (v ? 1 : 0) : v);
    }
    db.transaction(() => {
      if (sets.length) db.prepare(`UPDATE clubs SET ${sets.join(', ')} WHERE id = ?`).run(...vals, id);
      if (body.tags) {
        db.prepare('DELETE FROM club_tags WHERE club_id = ?').run(id);
        const ins = db.prepare('INSERT OR IGNORE INTO club_tags (club_id, tag) VALUES (?, ?)');
        for (const t of body.tags) ins.run(id, t);
      }
    })();
    const row = db.prepare('SELECT * FROM clubs WHERE id = ?').get(id) as ClubRow;
    return { club: decorateClub(row, userId) };
  });

  app.post('/:id/join', { preHandler: requireUser }, async (req) => {
    const userId = currentUserId(req);
    const { id } = parseParams(req, IdParam);
    const db = getDb();
    const club = db.prepare('SELECT requires_approval FROM clubs WHERE id = ?').get(id) as
      | { requires_approval: number }
      | undefined;
    if (!club) throw NotFound('club not found');
    const exists = db.prepare('SELECT 1 FROM club_members WHERE club_id = ? AND user_id = ?').get(id, userId);
    if (exists) throw Conflict('already a member');
    const status = club.requires_approval ? 'pending' : 'active';
    db.prepare(`INSERT INTO club_members (club_id, user_id, role, status, joined_at) VALUES (?, ?, 'member', ?, ?)`).run(
      id,
      userId,
      status,
      Date.now(),
    );
    return { status };
  });

  app.post('/:id/leave', { preHandler: requireUser }, async (req) => {
    const userId = currentUserId(req);
    const { id } = parseParams(req, IdParam);
    const db = getDb();
    const m = db.prepare('SELECT role FROM club_members WHERE club_id = ? AND user_id = ?').get(id, userId) as
      | { role: string }
      | undefined;
    if (!m) return { ok: true };
    if (m.role === 'owner') throw Forbidden('owner cannot leave; transfer ownership first');
    db.prepare('DELETE FROM club_members WHERE club_id = ? AND user_id = ?').run(id, userId);
    return { ok: true };
  });

  app.get('/:id/members', { preHandler: optionalUser }, async (req) => {
    const { id } = parseParams(req, IdParam);
    const rows = getDb()
      .prepare(
        `SELECT u.id, u.name, u.username, u.avatar_url, cm.role, cm.status, cm.joined_at
         FROM club_members cm JOIN users u ON u.id = cm.user_id
         WHERE cm.club_id = ? ORDER BY cm.joined_at ASC LIMIT 500`,
      )
      .all(id) as { id: string; name: string; username: string; avatar_url: string | null; role: string; status: string; joined_at: number }[];
    return {
      members: rows.map((r) => ({
        user: { id: r.id, name: r.name, username: r.username, avatar: r.avatar_url },
        role: r.role,
        status: r.status,
        joinedAt: r.joined_at,
      })),
    };
  });

  app.post('/:id/members/:userId/approve', { preHandler: requireUser }, async (req) => {
    const me = currentUserId(req);
    const { id, userId } = parseParams(req, MemberParam);
    ensureAdmin(id, me);
    const r = getDb()
      .prepare("UPDATE club_members SET status = 'active' WHERE club_id = ? AND user_id = ? AND status = 'pending'")
      .run(id, userId);
    if (r.changes === 0) throw NotFound('no pending request for this user');
    return { ok: true };
  });

  app.post('/:id/members/:userId/admin', { preHandler: requireUser }, async (req) => {
    const me = currentUserId(req);
    const { id, userId } = parseParams(req, MemberParam);
    const db = getDb();
    const c = db.prepare('SELECT owner_id FROM clubs WHERE id = ?').get(id) as { owner_id: string } | undefined;
    if (!c) throw NotFound('club not found');
    if (c.owner_id !== me) throw Forbidden('owner only');
    const r = db
      .prepare("UPDATE club_members SET role = 'admin' WHERE club_id = ? AND user_id = ? AND status = 'active'")
      .run(id, userId);
    if (r.changes === 0) throw NotFound('member not found');
    return { ok: true };
  });

  app.get('/:id/posts', { preHandler: optionalUser }, async (req) => {
    const { id } = parseParams(req, IdParam);
    const rows = getDb()
      .prepare('SELECT * FROM posts WHERE club_id = ? AND deleted_at IS NULL ORDER BY created_at DESC LIMIT 100')
      .all(id) as PostRow[];
    return { posts: decoratePosts(rows, tryCurrentUserId(req)) };
  });

  app.post('/:id/posts/:postId/report', { preHandler: requireUser }, async (req) => {
    const me = currentUserId(req);
    const { id, postId } = parseParams(req, PostIdParam);
    const body = parseBody(req, ReportPostBody);
    getDb()
      .prepare('INSERT INTO club_post_reports (club_id, post_id, reporter_id, reason, created_at) VALUES (?, ?, ?, ?, ?)')
      .run(id, postId, me, body.reason ?? null, Date.now());
    return { ok: true };
  });
};

export default routes;
