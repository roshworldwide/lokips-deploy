import type { FastifyReply, FastifyRequest } from 'fastify';
import { Unauthorized } from '../lib/errors.js';
import { isSessionActive } from '../lib/sessions.js';
import { getDb } from '../db.js';

/** Throttle window for the last_active_at bump below — once/hour keeps a hot
 *  auth path from writing every single authenticated request. */
const LAST_ACTIVE_THROTTLE_MS = 60 * 60 * 1000;

/**
 * Cheap "last seen" signal for the re-engagement/dormancy campaigns in
 * lib/campaigns.ts (no session-duration table exists, and this is the
 * lightest thing that answers "has this user opened the app recently").
 * Fire-and-forget and throttled: a write on every authenticated request would
 * be needless amplification on the hottest path in the app.
 * ponytail: throttle is a flat 1h window with no per-user memoization, so a
 * user right at the boundary can occasionally get two writes an hour apart —
 * harmless for a dormancy signal measured in days.
 * Bot accounts (every runner action is an authenticated request) never bump
 * it, so any activity figure built on last_active_at stays human (spec R3).
 */
function bumpLastActive(userId: string): void {
  const now = Date.now();
  void getDb()
    .prepare(
      `UPDATE users SET last_active_at = ?
        WHERE id = ? AND is_bot = 0 AND (last_active_at IS NULL OR last_active_at < ?)`,
    )
    .run(now, userId, now - LAST_ACTIVE_THROTTLE_MS)
    .catch(() => {});
}

/**
 * "Last active" for Settings → Where you're logged in (sessions.last_seen_at).
 * At most one write per session a minute, remembered in memory so the hot
 * path doesn't even issue the no-op UPDATE; fire-and-forget.
 */
const SESSION_SEEN_THROTTLE_MS = 60 * 1000;
const sessionSeen = new Map<string, number>();
function bumpSessionSeen(sid: string): void {
  const now = Date.now();
  if (now - (sessionSeen.get(sid) ?? 0) < SESSION_SEEN_THROTTLE_MS) return;
  if (sessionSeen.size > 50_000) sessionSeen.clear();
  sessionSeen.set(sid, now);
  void getDb()
    .prepare('UPDATE sessions SET last_seen_at = ? WHERE id = ?')
    .run(now, sid)
    .catch(() => {});
}

declare module '@fastify/jwt' {
  interface FastifyJWT {
    payload: { sub: string; username: string; sid: string };
    user: { sub: string; username: string; sid: string };
  }
}

/** Hard auth: throws 401 if no/invalid token OR the session has been revoked. */
export async function requireUser(req: FastifyRequest, _reply: FastifyReply): Promise<void> {
  try {
    await req.jwtVerify();
  } catch {
    throw Unauthorized();
  }
  // Tokens issued before sessions existed have no sid → treated as invalid.
  const sid = (req.user as { sid?: string }).sid;
  if (!sid || !(await isSessionActive(sid))) throw Unauthorized('session expired or revoked');
  bumpSessionSeen(sid);
  const uid = (req.user as { sub?: string }).sub;
  if (uid) bumpLastActive(uid);
}

/** Soft auth: populates req.user when present + session active; ignores otherwise. */
export async function optionalUser(req: FastifyRequest, _reply: FastifyReply): Promise<void> {
  try {
    await req.jwtVerify();
    const sid = (req.user as { sid?: string }).sid;
    if (!sid || !(await isSessionActive(sid))) {
      (req as unknown as { user?: unknown }).user = undefined; // treat as anon
    } else {
      bumpSessionSeen(sid);
    }
  } catch {
    /* anon */
  }
}

export function currentUserId(req: FastifyRequest): string {
  const u = (req as unknown as { user?: { sub?: string } }).user;
  if (!u?.sub) throw Unauthorized();
  return u.sub;
}

export function tryCurrentUserId(req: FastifyRequest): string | null {
  const u = (req as unknown as { user?: { sub?: string } }).user;
  return u?.sub ?? null;
}

/** The session id (sid) embedded in the current request's token. */
export function currentSessionId(req: FastifyRequest): string | null {
  const u = (req as unknown as { user?: { sid?: string } }).user;
  return u?.sid ?? null;
}
