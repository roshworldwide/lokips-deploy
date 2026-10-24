/**
 * Admin sessions — section 2.2.
 *
 * An opaque cookie, not a JWT. The product's auth embeds a session id in a
 * signed 60-day token; this is 32 random bytes whose SHA-256 is the primary
 * lookup, with a 12-hour absolute life and a 30-minute idle life. Revocation is
 * therefore immediate and total, which is what you want for a credential that
 * reads the whole product's analytics, and a dump of `admin_sessions` does not
 * let anyone sign in.
 */
import type { FastifyReply, FastifyRequest } from 'fastify';
import { getDb } from '../db.js';
import { makeId } from '../lib/paginate.js';
import { randomToken, sha256Hex } from './secrets.js';

/**
 * `__Host-` is not decoration. The prefix makes the browser refuse the cookie
 * unless it is Secure, has `Path=/` and has **no `Domain`** — which means a
 * sibling subdomain cannot set it. Without it, anything that could write a
 * cookie for `.lokips.com` could fixate an admin session.
 */
export const COOKIE = '__Host-lokips_admin';

export const IDLE_MS = 30 * 60 * 1000;
export const ABSOLUTE_MS = 12 * 60 * 60 * 1000;
/** Section 2.2: "Update `last_active_at` at most once a minute." */
const TOUCH_EVERY_MS = 60 * 1000;

export interface AdminIdentity {
  id: string;
  name: string;
  email: string;
}

export interface AdminSession {
  sessionId: string;
  user: AdminIdentity;
}

const COOKIE_OPTS = {
  httpOnly: true,
  secure: true,
  sameSite: 'strict' as const,
  path: '/',
  // No `domain`, no `maxAge`: __Host- forbids Domain, and a session cookie
  // that dies with the browser session is strictly safer than one that
  // outlives it. The server's `expires_at` is the real authority either way.
};

/**
 * Describe the device from the user agent, for the Account → Sessions list.
 *
 * Coarse on purpose. The list exists so a member can recognise "that's my
 * phone" and revoke what isn't; a full UA string is both unreadable and more
 * fingerprint than this table needs to keep.
 */
export function describeDevice(userAgent: string | undefined): string {
  const ua = userAgent ?? '';
  const platform =
    /iPhone|iPad|iPod/i.test(ua) ? 'iPhone'
    : /Android/i.test(ua) ? 'Android'
    : /Macintosh|Mac OS X/i.test(ua) ? 'Mac'
    : /Windows/i.test(ua) ? 'Windows'
    : /Linux/i.test(ua) ? 'Linux'
    : 'Unknown device';
  // Order matters: Chrome's UA contains "Safari", and Edge's contains both.
  const browser =
    /Edg\//i.test(ua) ? 'Edge'
    : /OPR\//i.test(ua) ? 'Opera'
    : /Chrome\//i.test(ua) ? 'Chrome'
    : /Firefox\//i.test(ua) ? 'Firefox'
    : /Safari\//i.test(ua) ? 'Safari'
    : null;
  return browser ? `${platform} · ${browser}` : platform;
}

/**
 * The location shown beside a session.
 *
 * **Deviation from section 2.1**, which asks for "city and country from an
 * offline GeoIP lookup at sign-in". There is no GeoIP database in this repo and
 * adding one means shipping and licensing a ~60 MB .mmdb and keeping it
 * current. Until that is a decision someone makes deliberately, this returns
 * 'Unknown' rather than guessing.
 *
 * The part of that requirement that matters is honoured exactly: **the IP is
 * never stored.** A wrong city is cosmetic; an IP log on the admin surface is
 * not, and "never the IP" is the instruction worth keeping.
 */
export function describeLocation(): string {
  return 'Unknown';
}

export async function createSession(
  adminUserId: string,
  userAgent: string | undefined,
  reply: FastifyReply,
  now = Date.now(),
): Promise<string> {
  const db = getDb();
  const token = randomToken();
  const id = makeId('as');
  await db
    .prepare(
      `INSERT INTO admin_sessions
         (id, admin_user_id, token_hash, device, location, created_at, last_active_at, expires_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      id,
      adminUserId,
      sha256Hex(token),
      describeDevice(userAgent),
      describeLocation(),
      now,
      now,
      now + ABSOLUTE_MS,
    );
  reply.setCookie(COOKIE, token, COOKIE_OPTS);
  return id;
}

/**
 * Resolve the cookie to a live session, or null.
 *
 * One query does the whole decision — not revoked, not past its absolute
 * expiry, not idle too long, and the member not removed — because splitting it
 * into "find the session, then check it" is how a revoked session survives one
 * more request.
 */
export async function readSession(req: FastifyRequest, now = Date.now()): Promise<AdminSession | null> {
  const token = req.cookies?.[COOKIE];
  if (!token) return null;

  const db = getDb();
  const row = await db
    .prepare(
      `SELECT s.id        AS session_id,
              s.last_active_at,
              u.id        AS user_id,
              u.name      AS user_name,
              u.email     AS user_email
         FROM admin_sessions s
         JOIN admin_users u ON u.id = s.admin_user_id
        WHERE s.token_hash = ?
          AND s.revoked_at IS NULL
          AND s.expires_at > ?
          AND s.last_active_at > ?
          AND u.removed_at IS NULL`,
    )
    .get<{
      session_id: string;
      last_active_at: string | number;
      user_id: string;
      user_name: string;
      user_email: string;
    }>(sha256Hex(token), now, now - IDLE_MS);

  if (!row) return null;

  // `bigint` comes back from pg as a string; Number() before arithmetic or
  // `now - '1761...'` silently becomes NaN and every session looks fresh.
  const lastActive = Number(row.last_active_at);
  if (now - lastActive > TOUCH_EVERY_MS) {
    await db
      .prepare('UPDATE admin_sessions SET last_active_at = ? WHERE id = ?')
      .run(now, row.session_id);
    await db.prepare('UPDATE admin_users SET last_active_at = ? WHERE id = ?').run(now, row.user_id);
  }

  return {
    sessionId: row.session_id,
    user: { id: row.user_id, name: row.user_name, email: row.user_email },
  };
}

export async function revokeSession(sessionId: string, now = Date.now()): Promise<void> {
  await getDb()
    .prepare('UPDATE admin_sessions SET revoked_at = ? WHERE id = ? AND revoked_at IS NULL')
    .run(now, sessionId);
}

export async function revokeAllSessions(
  adminUserId: string,
  except: string | null,
  now = Date.now(),
): Promise<number> {
  const res = await getDb()
    .prepare(
      `UPDATE admin_sessions SET revoked_at = ?
        WHERE admin_user_id = ? AND revoked_at IS NULL AND id <> COALESCE(?, '')`,
    )
    .run(now, adminUserId, except);
  return res.changes ?? 0;
}

export function clearSessionCookie(reply: FastifyReply): void {
  // Same attributes as when it was set, or the browser keeps the old cookie.
  reply.clearCookie(COOKIE, COOKIE_OPTS);
}

/** How old this session is, for the "sign in again to add a passkey" gate. */
export async function sessionAgeMs(sessionId: string, now = Date.now()): Promise<number> {
  const row = await getDb()
    .prepare('SELECT created_at FROM admin_sessions WHERE id = ?')
    .get<{ created_at: string | number }>(sessionId);
  return row ? now - Number(row.created_at) : Number.POSITIVE_INFINITY;
}
