import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { getDb } from '../db.js';
import { hiddenUserIds } from '../lib/blocks.js';
import { currentUserId, optionalUser, requireUser, tryCurrentUserId } from '../auth/middleware.js';
import { BadRequest, Conflict, Forbidden, NotFound } from '../lib/errors.js';
import { parseBody, parseParams, parseQuery, IdParam } from '../lib/validate.js';
import { makeId } from '../lib/paginate.js';
import { decoratePosts, publishedSql, authorActiveSql } from './posts.routes.js';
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
    // The Rules tab's free text. Both admin dashboards edited this and then
    // dropped it in localStorage / component state, so it was invisible to
    // every other admin and to the members it exists for.
    rules: z.string().max(8000).default(''),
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

const AvailabilityQuery = z.object({ name: z.string().trim().min(1).max(80) }).strict();
const BanBody = z.object({ reason: z.string().max(400).optional() }).strict();
/** `minutes` omitted / null = mute indefinitely (until an explicit unmute). */
const MuteBody = z.object({ minutes: z.number().int().min(1).max(60 * 24 * 365).nullable().optional() }).strict();
const TransferBody = z.object({ userId: z.string().min(1).max(128) }).strict();
const AnnouncementBody = z.object({ content: z.string().trim().min(1).max(4000) }).strict();
const AnnouncementParam = z
  .object({ id: z.string().min(1).max(128), announcementId: z.string().min(1).max(128) })
  .strict();
const ReportsQuery = z
  .object({
    status: z.enum(['open', 'resolved', 'all']).default('open'),
    limit: z.coerce.number().int().min(1).max(200).default(50),
  })
  .strict();
const ReportActionBody = z
  .object({
    /**
     * What the admin did about it. `dismiss` closes the report untouched;
     * `delete_post` soft-deletes the reported post; `ban_author` does both and
     * bans the author from the club (the Reports tab's "Ban Author" button).
     */
    action: z.enum(['dismiss', 'delete_post', 'ban_author']).default('dismiss'),
    reason: z.string().max(400).optional(),
  })
  .strict();
const ReportIdParam = z.object({ id: z.string().min(1).max(128), reportId: z.coerce.number().int() }).strict();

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
  rules: string;
  created_at: number;
};

async function decorateClub(row: ClubRow, viewerId: string | null) {
  const db = getDb();
  const memberCount = ((await db.prepare("SELECT COUNT(*) AS c FROM club_members WHERE club_id = ? AND status = 'active'").get(row.id)) as { c: number }).c;
  const tags = ((await db.prepare('SELECT tag FROM club_tags WHERE club_id = ?').all(row.id)) as { tag: string }[]).map((r) => r.tag);
  const adminIds = (
    (await db.prepare("SELECT user_id FROM club_members WHERE club_id = ? AND role IN ('admin','owner')").all(row.id)) as { user_id: string }[]
  ).map((r) => r.user_id);
  let isJoined = false;
  let memberStatus: string | null = null;
  let isMuted = false;
  let mutedUntil: number | null = null;
  if (viewerId) {
    const m = (await db
      .prepare('SELECT status, muted_until FROM club_members WHERE club_id = ? AND user_id = ?')
      .get(row.id, viewerId)) as { status: string; muted_until: number | null } | undefined;
    if (m) {
      memberStatus = m.status;
      isJoined = m.status === 'active';
      mutedUntil = m.muted_until;
      isMuted = m.muted_until !== null && (m.muted_until === 0 || m.muted_until > Date.now());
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
    rules: row.rules ?? '',
    /** The VIEWER's own moderation state — clients disable the composer on it. */
    isMuted,
    mutedUntil,
    isBanned: memberStatus === 'banned',
    createdAt: row.created_at,
  };
}

/** Owner-only guard (delete / transfer / promote). */
async function ensureOwner(clubId: string, userId: string): Promise<ClubRow> {
  const club = (await getDb().prepare('SELECT * FROM clubs WHERE id = ?').get(clubId)) as ClubRow | undefined;
  if (!club) throw NotFound('club not found');
  if (club.owner_id !== userId) throw Forbidden('owner only');
  return club;
}

/**
 * A muted member may read the club but not post into it. `muted_until = 0`
 * means "indefinitely"; any other value is an epoch-millis expiry, so an
 * elapsed mute lifts itself without a sweep job.
 */
export async function isMutedInClub(clubId: string, userId: string): Promise<boolean> {
  const m = (await getDb()
    .prepare('SELECT muted_until FROM club_members WHERE club_id = ? AND user_id = ?')
    .get(clubId, userId)) as { muted_until: number | null } | undefined;
  if (!m || m.muted_until === null) return false;
  return m.muted_until === 0 || m.muted_until > Date.now();
}

async function ensureAdmin(clubId: string, userId: string) {
  const m = (await getDb()
    .prepare("SELECT role FROM club_members WHERE club_id = ? AND user_id = ? AND status = 'active'")
    .get(clubId, userId)) as { role: string } | undefined;
  if (!m || (m.role !== 'admin' && m.role !== 'owner')) throw Forbidden('admin only');
}

const routes: FastifyPluginAsync = async (app) => {
  app.post('/', { preHandler: requireUser }, async (req, reply) => {
    const userId = currentUserId(req);
    const body = parseBody(req, CreateClubBody);
    const db = getDb();
    let slug = slugify(body.name);
    if (await db.prepare('SELECT 1 FROM clubs WHERE slug = ?').get(slug)) slug = `${slug}-${Date.now().toString(36)}`;

    const id = makeId('clb');
    const now = Date.now();
    await db.transaction(async () => {
      await db.prepare(
        `INSERT INTO clubs (id, name, slug, description, category, is_private, requires_approval, owner_id, avatar_url, banner_url, rules, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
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
        body.rules,
        now,
      );
      await db.prepare(
        "INSERT INTO club_members (club_id, user_id, role, status, joined_at) VALUES (?, ?, 'owner', 'active', ?)",
      ).run(id, userId, now);
      const ins = db.prepare('INSERT INTO club_tags (club_id, tag) VALUES (?, ?) ON CONFLICT DO NOTHING');
      for (const t of body.tags) await ins.run(id, t);
    })();

    const row = (await db.prepare('SELECT * FROM clubs WHERE id = ?').get(id)) as ClubRow;
    reply.code(201);
    return { club: await decorateClub(row, userId) };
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
      where += ' AND (name ILIKE ? OR description ILIKE ?)';
      const like = `%${q.q.replace(/[%_]/g, '')}%`;
      params.push(like, like);
    }
    const rows = (await getDb()
      .prepare(`SELECT * FROM clubs WHERE ${where} ORDER BY created_at DESC LIMIT ?`)
      .all(...params, q.limit)) as ClubRow[];
    const viewer = tryCurrentUserId(req);
    // Hide clubs created by blocked/blocking users.
    const hidden = await hiddenUserIds(viewer);
    const visible = hidden.size ? rows.filter((r) => !hidden.has(r.owner_id)) : rows;
    return { clubs: await Promise.all(visible.map((r) => decorateClub(r, viewer))) };
  });

  // Clubs a user belongs to (web Profile "Clubs" tab).
  app.get('/by-member/:userId', { preHandler: optionalUser }, async (req) => {
    const { userId } = parseParams(req, z.object({ userId: z.string().min(1).max(128) }));
    const rows = (await getDb()
      .prepare(
        `SELECT c.* FROM club_members m
           JOIN clubs c ON c.id = m.club_id
          WHERE m.user_id = ? AND m.status = 'active'
          ORDER BY m.joined_at DESC`,
      )
      .all(userId)) as ClubRow[];
    return { clubs: await Promise.all(rows.map((r) => decorateClub(r, tryCurrentUserId(req)))) };
  });

  /**
   * Is this club ID / name still free?
   *
   * The create-club form on both clients shows a live "available / taken"
   * check next to the club ID. Neither could actually ask: web looked in
   * `localStorage` (always empty, so everything read as available) and
   * Android's own comment says "No backend availability endpoint … treat a
   * well-formed ID as available". Users therefore only learned the name was
   * taken when the slug got a `-lq3f8` suffix silently appended on create.
   *
   * Returns the slug that WOULD be assigned, plus suggestions when taken.
   */
  app.get('/availability', async (req) => {
    const q = parseQuery(req, AvailabilityQuery);
    const db = getDb();
    const slug = slugify(q.name);
    const taken = !!(await db.prepare('SELECT 1 FROM clubs WHERE slug = ?').get(slug));
    if (!taken) return { slug, available: true, suggestions: [] };
    // Offer the first few free variants rather than making the user guess.
    const candidates = [1, 2, 3, 4, 5, 6, 7, 8].map((n) => `${slug}-${n}`.slice(0, 60));
    const used = new Set(
      ((await db.prepare('SELECT slug FROM clubs WHERE slug = ANY(?::citext[])').all(candidates)) as {
        slug: string;
      }[]).map((r) => r.slug.toLowerCase()),
    );
    return { slug, available: false, suggestions: candidates.filter((c) => !used.has(c)).slice(0, 3) };
  });

  app.get('/:id', { preHandler: optionalUser }, async (req) => {
    const { id } = parseParams(req, IdParam);
    const row = (await getDb().prepare('SELECT * FROM clubs WHERE id = ? OR slug = ?').get(id, id)) as ClubRow | undefined;
    if (!row) throw NotFound('club not found');
    return { club: await decorateClub(row, tryCurrentUserId(req)) };
  });

  app.patch('/:id', { preHandler: requireUser }, async (req) => {
    const userId = currentUserId(req);
    const { id } = parseParams(req, IdParam);
    const body = parseBody(req, UpdateClubBody);
    await ensureAdmin(id, userId);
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
      rules: 'rules',
    };
    for (const [k, v] of Object.entries(body)) {
      if (k === 'tags') continue;
      const col = M[k];
      if (!col) continue;
      sets.push(`${col} = ?`);
      vals.push(typeof v === 'boolean' ? (v ? 1 : 0) : v);
    }
    await db.transaction(async () => {
      if (sets.length) await db.prepare(`UPDATE clubs SET ${sets.join(', ')} WHERE id = ?`).run(...vals, id);
      if (body.tags) {
        await db.prepare('DELETE FROM club_tags WHERE club_id = ?').run(id);
        const ins = db.prepare('INSERT INTO club_tags (club_id, tag) VALUES (?, ?) ON CONFLICT DO NOTHING');
        for (const t of body.tags) await ins.run(id, t);
      }
    })();
    const row = (await db.prepare('SELECT * FROM clubs WHERE id = ?').get(id)) as ClubRow;
    return { club: await decorateClub(row, userId) };
  });

  app.post('/:id/join', { preHandler: requireUser }, async (req) => {
    const userId = currentUserId(req);
    const { id } = parseParams(req, IdParam);
    const db = getDb();
    const club = (await db.prepare('SELECT requires_approval FROM clubs WHERE id = ?').get(id)) as
      | { requires_approval: number }
      | undefined;
    if (!club) throw NotFound('club not found');
    const status = club.requires_approval ? 'pending' : 'active';
    const existing = (await db.prepare('SELECT status FROM club_members WHERE club_id = ? AND user_id = ?').get(id, userId)) as
      | { status: string }
      | undefined;
    if (existing) {
      // "They won't be able to rejoin" is what the ban dialog promises on both
      // clients — so the ban has to hold here, not just hide them from a list.
      if (existing.status === 'banned') throw Forbidden('you are banned from this club');
      // A second tap while the request is pending is a no-op, not an error.
      if (existing.status === 'pending') return { status: 'pending' };
      // A denied user may re-request: flip the declined row back to pending
      // (or straight to active if the club no longer requires approval).
      if (existing.status === 'declined') {
        await db
          .prepare('UPDATE club_members SET status = ?, joined_at = ? WHERE club_id = ? AND user_id = ?')
          .run(status, Date.now(), id, userId);
        return { status };
      }
      throw Conflict('already a member');
    }
    await db.prepare(`INSERT INTO club_members (club_id, user_id, role, status, joined_at) VALUES (?, ?, 'member', ?, ?)`).run(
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
    const m = (await db.prepare('SELECT role FROM club_members WHERE club_id = ? AND user_id = ?').get(id, userId)) as
      | { role: string }
      | undefined;
    if (!m) return { ok: true };
    if (m.role === 'owner') throw Forbidden('owner cannot leave; transfer ownership first');
    await db.prepare('DELETE FROM club_members WHERE club_id = ? AND user_id = ?').run(id, userId);
    return { ok: true };
  });

  /**
   * `members` only ever contains ACTIVE members — a pending join request must
   * not surface the requester publicly. When the viewer is the club owner or an
   * admin, a `pending` array (same row shape) is included so the approval UI
   * can list open requests; everyone else gets no pending data at all.
   */
  app.get('/:id/members', { preHandler: optionalUser }, async (req) => {
    const { id } = parseParams(req, IdParam);
    const db = getDb();
    type MemberRow = {
      id: string;
      name: string;
      username: string;
      avatar_url: string | null;
      role: string;
      status: string;
      joined_at: number;
      muted_until: number | null;
      banned_at: number | null;
    };
    const fetchByStatus = async (status: string) =>
      (await db
        .prepare(
          `SELECT u.id, u.name, u.username, u.avatar_url, cm.role, cm.status, cm.joined_at,
                  cm.muted_until, cm.banned_at
           FROM club_members cm JOIN users u ON u.id = cm.user_id
           WHERE cm.club_id = ? AND cm.status = ? ORDER BY cm.joined_at ASC LIMIT 500`,
        )
        .all(id, status)) as MemberRow[];
    const shape = (r: MemberRow) => ({
      user: { id: r.id, name: r.name, username: r.username, avatar: r.avatar_url },
      role: r.role,
      status: r.status,
      joinedAt: r.joined_at,
      // Moderation state, so an admin list can render "Muted"/"Unmute" rather
      // than a mute button that lies about what it will do.
      isMuted: r.muted_until !== null && (r.muted_until === 0 || r.muted_until > Date.now()),
      mutedUntil: r.muted_until,
      bannedAt: r.banned_at,
    });

    const viewer = tryCurrentUserId(req);
    let viewerIsAdmin = false;
    if (viewer) {
      const m = (await db
        .prepare("SELECT role FROM club_members WHERE club_id = ? AND user_id = ? AND status = 'active'")
        .get(id, viewer)) as { role: string } | undefined;
      viewerIsAdmin = !!m && (m.role === 'admin' || m.role === 'owner');
    }

    const members = (await fetchByStatus('active')).map(shape);
    if (!viewerIsAdmin) return { members };
    return {
      members,
      pending: (await fetchByStatus('pending')).map(shape),
      // The ban list is what makes "unban" possible at all — without it a
      // banned member simply vanished from every admin surface.
      banned: (await fetchByStatus('banned')).map(shape),
    };
  });

  /**
   * Deny a PENDING join request. Deliberately not a row delete: the row flips
   * to 'declined' so the requester's client can render the denied state (and
   * `POST /:id/join` lets them re-request later). Kicking an ACTIVE member is a
   * different operation and still removes the row (see /:id/leave for self-removal).
   */
  app.post('/:id/members/:userId/deny', { preHandler: requireUser }, async (req) => {
    const me = currentUserId(req);
    const { id, userId } = parseParams(req, MemberParam);
    await ensureAdmin(id, me);
    const r = await getDb()
      .prepare("UPDATE club_members SET status = 'declined' WHERE club_id = ? AND user_id = ? AND status = 'pending'")
      .run(id, userId);
    if (r.changes === 0) throw NotFound('no pending request for this user');
    return { ok: true };
  });

  app.post('/:id/members/:userId/approve', { preHandler: requireUser }, async (req) => {
    const me = currentUserId(req);
    const { id, userId } = parseParams(req, MemberParam);
    await ensureAdmin(id, me);
    const r = await getDb()
      .prepare("UPDATE club_members SET status = 'active' WHERE club_id = ? AND user_id = ? AND status = 'pending'")
      .run(id, userId);
    if (r.changes === 0) throw NotFound('no pending request for this user');
    return { ok: true };
  });

  app.post('/:id/members/:userId/admin', { preHandler: requireUser }, async (req) => {
    const me = currentUserId(req);
    const { id, userId } = parseParams(req, MemberParam);
    const db = getDb();
    const c = (await db.prepare('SELECT owner_id FROM clubs WHERE id = ?').get(id)) as { owner_id: string } | undefined;
    if (!c) throw NotFound('club not found');
    if (c.owner_id !== me) throw Forbidden('owner only');
    const r = await db
      .prepare("UPDATE club_members SET role = 'admin' WHERE club_id = ? AND user_id = ? AND status = 'active'")
      .run(id, userId);
    if (r.changes === 0) throw NotFound('member not found');
    return { ok: true };
  });

  app.get('/:id/posts', { preHandler: optionalUser }, async (req) => {
    const { id } = parseParams(req, IdParam);
    const rows = (await getDb()
      .prepare(`SELECT * FROM posts WHERE club_id = ? AND deleted_at IS NULL AND ${publishedSql()} AND ${authorActiveSql()} ORDER BY created_at DESC LIMIT 100`)
      .all(id)) as PostRow[];
    return { posts: await decoratePosts(rows, tryCurrentUserId(req)) };
  });

  // ── Moderation ──────────────────────────────────────────────────────────────
  //
  // Everything below existed as a button on web (`ClubAdminDashboard.tsx`) and
  // Android (`ClubAdminScreen.kt`) with no endpoint behind it: mute/ban/remove
  // toasted and mutated local state, transfer/delete did nothing, and the
  // Reports tab could not even list what had been reported. Two admins
  // therefore never saw the same club, and nothing survived a reload.

  /**
   * Kick an ACTIVE member (or withdraw a pending request outright). The row is
   * deleted, so they may re-join like anyone else — that is the difference
   * between "remove" and "ban", which the clients present as separate actions.
   */
  app.delete('/:id/members/:userId', { preHandler: requireUser }, async (req) => {
    const me = currentUserId(req);
    const { id, userId } = parseParams(req, MemberParam);
    await ensureAdmin(id, me);
    const db = getDb();
    const club = (await db.prepare('SELECT owner_id FROM clubs WHERE id = ?').get(id)) as { owner_id: string } | undefined;
    if (!club) throw NotFound('club not found');
    if (club.owner_id === userId) throw Forbidden('the owner cannot be removed — transfer ownership first');
    if (userId === me) throw BadRequest('use POST /:id/leave to remove yourself');
    const target = (await db.prepare('SELECT role FROM club_members WHERE club_id = ? AND user_id = ?').get(id, userId)) as
      | { role: string }
      | undefined;
    if (!target) throw NotFound('member not found');
    // An admin may not remove a peer admin; only the owner outranks them.
    if (target.role === 'admin' && club.owner_id !== me) throw Forbidden('only the owner can remove an admin');
    await db.prepare('DELETE FROM club_members WHERE club_id = ? AND user_id = ?').run(id, userId);
    return { ok: true };
  });

  /**
   * Ban: keep the row at `status = 'banned'` rather than deleting it, so
   * `POST /:id/join` can refuse the rejoin the dialog promises to prevent.
   */
  app.post('/:id/members/:userId/ban', { preHandler: requireUser }, async (req) => {
    const me = currentUserId(req);
    const { id, userId } = parseParams(req, MemberParam);
    const body = parseBody(req, BanBody);
    await ensureAdmin(id, me);
    const db = getDb();
    const club = (await db.prepare('SELECT owner_id FROM clubs WHERE id = ?').get(id)) as { owner_id: string } | undefined;
    if (!club) throw NotFound('club not found');
    if (club.owner_id === userId) throw Forbidden('the owner cannot be banned');
    if (userId === me) throw BadRequest('you cannot ban yourself');
    const target = (await db.prepare('SELECT role FROM club_members WHERE club_id = ? AND user_id = ?').get(id, userId)) as
      | { role: string }
      | undefined;
    if (target?.role === 'admin' && club.owner_id !== me) throw Forbidden('only the owner can ban an admin');
    const now = Date.now();
    // A non-member can be banned pre-emptively (the Reports tab bans authors
    // who may have already left), hence the upsert rather than an UPDATE.
    await db
      .prepare(
        `INSERT INTO club_members (club_id, user_id, role, status, joined_at, banned_at, banned_by)
         VALUES (?, ?, 'member', 'banned', ?, ?, ?)
         ON CONFLICT (club_id, user_id) DO UPDATE
           SET status = 'banned', role = 'member', banned_at = EXCLUDED.banned_at, banned_by = EXCLUDED.banned_by`,
      )
      .run(id, userId, now, now, me);
    return { ok: true, status: 'banned', reason: body.reason ?? null };
  });

  /** Lift a ban. The row is removed, so they re-join through the normal flow. */
  app.delete('/:id/members/:userId/ban', { preHandler: requireUser }, async (req) => {
    const me = currentUserId(req);
    const { id, userId } = parseParams(req, MemberParam);
    await ensureAdmin(id, me);
    const r = await getDb()
      .prepare("DELETE FROM club_members WHERE club_id = ? AND user_id = ? AND status = 'banned'")
      .run(id, userId);
    if (r.changes === 0) throw NotFound('this user is not banned');
    return { ok: true };
  });

  /**
   * Mute: the member keeps reading the club but `POST /posts` refuses their
   * club posts. `minutes` omitted = indefinite (stored as 0), so an explicit
   * unmute is the only thing that lifts it.
   */
  app.post('/:id/members/:userId/mute', { preHandler: requireUser }, async (req) => {
    const me = currentUserId(req);
    const { id, userId } = parseParams(req, MemberParam);
    const body = parseBody(req, MuteBody);
    await ensureAdmin(id, me);
    const db = getDb();
    const club = (await db.prepare('SELECT owner_id FROM clubs WHERE id = ?').get(id)) as { owner_id: string } | undefined;
    if (!club) throw NotFound('club not found');
    if (club.owner_id === userId) throw Forbidden('the owner cannot be muted');
    const until = body.minutes ? Date.now() + body.minutes * 60_000 : 0;
    const r = await db
      .prepare("UPDATE club_members SET muted_until = ? WHERE club_id = ? AND user_id = ? AND status = 'active'")
      .run(until, id, userId);
    if (r.changes === 0) throw NotFound('member not found');
    return { ok: true, mutedUntil: until };
  });

  app.delete('/:id/members/:userId/mute', { preHandler: requireUser }, async (req) => {
    const me = currentUserId(req);
    const { id, userId } = parseParams(req, MemberParam);
    await ensureAdmin(id, me);
    const r = await getDb()
      .prepare('UPDATE club_members SET muted_until = NULL WHERE club_id = ? AND user_id = ?')
      .run(id, userId);
    if (r.changes === 0) throw NotFound('member not found');
    return { ok: true };
  });

  /** Demote an admin back to member. The counterpart of POST .../admin. */
  app.delete('/:id/members/:userId/admin', { preHandler: requireUser }, async (req) => {
    const me = currentUserId(req);
    const { id, userId } = parseParams(req, MemberParam);
    const club = await ensureOwner(id, me);
    if (club.owner_id === userId) throw Forbidden('the owner is not an admin role you can revoke');
    const r = await getDb()
      .prepare("UPDATE club_members SET role = 'member' WHERE club_id = ? AND user_id = ? AND role = 'admin'")
      .run(id, userId);
    if (r.changes === 0) throw NotFound('this user is not an admin');
    return { ok: true };
  });

  /**
   * Hand the club to another ACTIVE member. `clubs.owner_id` and the two
   * `club_members.role` rows move together — anything less leaves a club whose
   * owner isn't its owner (and `POST /:id/leave` already refuses to let the
   * owner walk away without doing this first).
   */
  app.post('/:id/transfer', { preHandler: requireUser }, async (req) => {
    const me = currentUserId(req);
    const { id } = parseParams(req, IdParam);
    const { userId } = parseBody(req, TransferBody);
    await ensureOwner(id, me);
    if (userId === me) throw BadRequest('you already own this club');
    const db = getDb();
    const target = (await db
      .prepare("SELECT 1 AS ok FROM club_members WHERE club_id = ? AND user_id = ? AND status = 'active'")
      .get(id, userId)) as { ok: number } | undefined;
    if (!target) throw NotFound('that user is not an active member of this club');
    await db.transaction(async () => {
      await db.prepare('UPDATE clubs SET owner_id = ? WHERE id = ?').run(userId, id);
      await db.prepare("UPDATE club_members SET role = 'owner' WHERE club_id = ? AND user_id = ?").run(id, userId);
      // The previous owner stays on as an admin rather than dropping to a
      // plain member — they built the club.
      await db.prepare("UPDATE club_members SET role = 'admin' WHERE club_id = ? AND user_id = ?").run(id, me);
    })();
    const row = (await db.prepare('SELECT * FROM clubs WHERE id = ?').get(id)) as ClubRow;
    return { club: await decorateClub(row, me) };
  });

  /**
   * Delete the club. Owner only, and the club's posts go with it — they are
   * only reachable through the club, so leaving them behind would show them
   * nowhere while still counting everywhere. Members, tags, announcements and
   * reports cascade from the FK.
   */
  app.delete('/:id', { preHandler: requireUser }, async (req) => {
    const me = currentUserId(req);
    const { id } = parseParams(req, IdParam);
    await ensureOwner(id, me);
    const db = getDb();
    await db.transaction(async () => {
      await db.prepare('UPDATE posts SET deleted_at = ? WHERE club_id = ? AND deleted_at IS NULL').run(Date.now(), id);
      await db.prepare('DELETE FROM clubs WHERE id = ?').run(id);
    })();
    return { ok: true };
  });

  // ── Announcements ───────────────────────────────────────────────────────────

  /**
   * Club announcements (the Announcements tab). Readable by anyone who can see
   * the club; written by owner/admin only. Web kept these in `localStorage`
   * and Android in a `MutableStateFlow`, so an "announcement" reached exactly
   * one browser tab and nothing else.
   */
  app.get('/:id/announcements', { preHandler: optionalUser }, async (req) => {
    const { id } = parseParams(req, IdParam);
    const rows = (await getDb()
      .prepare(
        `SELECT a.id, a.content, a.created_at, u.id AS author_id, u.name, u.username, u.avatar_url
           FROM club_announcements a JOIN users u ON u.id = a.author_id
          WHERE a.club_id = ? ORDER BY a.created_at DESC LIMIT 100`,
      )
      .all(id)) as {
      id: string;
      content: string;
      created_at: number;
      author_id: string;
      name: string;
      username: string;
      avatar_url: string | null;
    }[];
    return {
      announcements: rows.map((r) => ({
        id: r.id,
        content: r.content,
        createdAt: r.created_at,
        authorId: r.author_id,
        authorName: r.name,
        authorHandle: r.username,
        authorAvatar: r.avatar_url,
      })),
    };
  });

  app.post('/:id/announcements', { preHandler: requireUser }, async (req, reply) => {
    const me = currentUserId(req);
    const { id } = parseParams(req, IdParam);
    const body = parseBody(req, AnnouncementBody);
    await ensureAdmin(id, me);
    const db = getDb();
    const aid = makeId('ann');
    const now = Date.now();
    await db
      .prepare('INSERT INTO club_announcements (id, club_id, author_id, content, created_at) VALUES (?, ?, ?, ?, ?)')
      .run(aid, id, me, body.content, now);
    const author = (await db.prepare('SELECT id, name, username, avatar_url FROM users WHERE id = ?').get(me)) as {
      id: string;
      name: string;
      username: string;
      avatar_url: string | null;
    };
    reply.code(201);
    return {
      announcement: {
        id: aid,
        content: body.content,
        createdAt: now,
        authorId: author.id,
        authorName: author.name,
        authorHandle: author.username,
        authorAvatar: author.avatar_url,
      },
    };
  });

  app.delete('/:id/announcements/:announcementId', { preHandler: requireUser }, async (req) => {
    const me = currentUserId(req);
    const { id, announcementId } = parseParams(req, AnnouncementParam);
    await ensureAdmin(id, me);
    const r = await getDb().prepare('DELETE FROM club_announcements WHERE id = ? AND club_id = ?').run(announcementId, id);
    if (r.changes === 0) throw NotFound('announcement not found');
    return { ok: true };
  });

  // ── Reports queue ───────────────────────────────────────────────────────────

  /**
   * The admin Reports tab. `POST /:id/posts/:postId/report` has always written
   * rows here; nothing ever read them back, so every reported post was
   * invisible to the moderators it was reported to.
   *
   * Reports are grouped per post — five people reporting one post is one item
   * with `reportCount: 5`, not five identical cards.
   */
  app.get('/:id/reports', { preHandler: requireUser }, async (req) => {
    const me = currentUserId(req);
    const { id } = parseParams(req, IdParam);
    const q = parseQuery(req, ReportsQuery);
    await ensureAdmin(id, me);
    const db = getDb();
    const params: unknown[] = [id];
    let where = 'r.club_id = ?';
    if (q.status !== 'all') {
      where += ' AND r.status = ?';
      params.push(q.status);
    }
    const rows = (await db
      .prepare(
        `SELECT MIN(r.id) AS id, r.post_id, COUNT(*) AS report_count,
                MAX(r.created_at) AS created_at, MIN(r.status) AS status,
                string_agg(DISTINCT r.reason, ' | ') AS reasons
           FROM club_post_reports r
          WHERE ${where}
          GROUP BY r.post_id
          ORDER BY MAX(r.created_at) DESC
          LIMIT ?`,
      )
      .all(...params, q.limit)) as {
      id: string;
      post_id: string;
      report_count: number;
      created_at: number;
      status: string;
      reasons: string | null;
    }[];
    if (rows.length === 0) return { reports: [] };
    const postRows = (await db
      .prepare('SELECT * FROM posts WHERE id = ANY(?::text[])')
      .all(rows.map((r) => r.post_id))) as PostRow[];
    const posts = new Map((await decoratePosts(postRows, me)).map((p) => [p.id, p]));
    return {
      reports: rows.map((r) => ({
        id: String(r.id),
        postId: r.post_id,
        post: posts.get(r.post_id) ?? null,
        reportCount: Number(r.report_count),
        reasons: r.reasons ? r.reasons.split(' | ') : [],
        status: r.status,
        createdAt: Number(r.created_at),
      })),
    };
  });

  /**
   * Resolve every open report on one post at once — the Reports tab acts on a
   * post, not on an individual reporter's row.
   */
  app.post('/:id/reports/:postId/resolve', { preHandler: requireUser }, async (req) => {
    const me = currentUserId(req);
    const { id, postId } = parseParams(req, PostIdParam);
    const body = parseBody(req, ReportActionBody);
    await ensureAdmin(id, me);
    const db = getDb();
    const post = (await db.prepare('SELECT id, user_id, club_id FROM posts WHERE id = ?').get(postId)) as
      | { id: string; user_id: string; club_id: string | null }
      | undefined;
    if (!post || post.club_id !== id) throw NotFound('reported post not found in this club');
    const club = (await db.prepare('SELECT owner_id FROM clubs WHERE id = ?').get(id)) as { owner_id: string };
    const now = Date.now();

    await db.transaction(async () => {
      if (body.action === 'delete_post' || body.action === 'ban_author') {
        await db.prepare('UPDATE posts SET deleted_at = ? WHERE id = ? AND deleted_at IS NULL').run(now, postId);
      }
      if (body.action === 'ban_author' && post.user_id !== club.owner_id && post.user_id !== me) {
        await db
          .prepare(
            `INSERT INTO club_members (club_id, user_id, role, status, joined_at, banned_at, banned_by)
             VALUES (?, ?, 'member', 'banned', ?, ?, ?)
             ON CONFLICT (club_id, user_id) DO UPDATE
               SET status = 'banned', role = 'member', banned_at = EXCLUDED.banned_at, banned_by = EXCLUDED.banned_by`,
          )
          .run(id, post.user_id, now, now, me);
      }
      await db
        .prepare(
          `UPDATE club_post_reports
              SET status = 'resolved', resolved_at = ?, resolved_by = ?, resolution = ?
            WHERE club_id = ? AND post_id = ? AND status = 'open'`,
        )
        .run(now, me, body.reason ? `${body.action}: ${body.reason}` : body.action, id, postId);
    })();

    return { ok: true, action: body.action };
  });

  app.post('/:id/posts/:postId/report', { preHandler: requireUser }, async (req) => {
    const me = currentUserId(req);
    const { id, postId } = parseParams(req, PostIdParam);
    const body = parseBody(req, ReportPostBody);
    await getDb()
      .prepare('INSERT INTO club_post_reports (club_id, post_id, reporter_id, reason, created_at) VALUES (?, ?, ?, ?, ?)')
      .run(id, postId, me, body.reason ?? null, Date.now());
    return { ok: true };
  });
};

export default routes;
