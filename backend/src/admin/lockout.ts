/**
 * Sign-in lockout — section 2.3.
 *
 * One row per failure, counted over a sliding 15-minute window. There is no
 * counter to increment, reset or keep in sync, and nothing to clear on success:
 * the window simply moves past old failures. Rows are pruned opportunistically.
 *
 * Why a wrong TOTP code counts as a failure: without it, a stolen password
 * followed by unlimited 6-digit guesses is a 10^6 search with no rate limit at
 * all, and 2FA stops being a second factor.
 */
import { getDb } from '../db.js';
import { sha256Hex } from './secrets.js';

export const WINDOW_MS = 15 * 60 * 1000;
export const EMAIL_LIMIT = 5;
export const IP_LIMIT = 20;

/** The exact wording the frontend shows (section 2.3). */
export const LOCKED_MESSAGE = 'Too many attempts. Try again in 15 minutes.';

const emailKey = (email: string) => `email:${email.trim().toLowerCase()}`;
/**
 * Hashed, not stored raw. This table would otherwise become a log of which IPs
 * tried to reach the admin portal, which is more than it needs to do its job.
 */
const ipKey = (ip: string) => `ip:${sha256Hex(ip)}`;

export interface LockState {
  locked: boolean;
}

/**
 * Is this email or IP currently locked out?
 *
 * `email` is null for passkey sign-in: section 2.3 exempts passkeys from the
 * per-email limit so that someone guessing an admin's password cannot lock them
 * out of the factor that is actually phishing-resistant. The per-IP limit still
 * applies, so passkeys are not an unlimited oracle either.
 */
export async function isLocked(
  email: string | null,
  ip: string | undefined,
  now = Date.now(),
): Promise<boolean> {
  const db = getDb();
  const since = now - WINDOW_MS;

  if (email) {
    const row = await db
      .prepare('SELECT COUNT(*) AS n FROM admin_auth_failures WHERE key = ? AND at > ?')
      .get<{ n: string | number }>(emailKey(email), since);
    if (Number(row?.n ?? 0) >= EMAIL_LIMIT) return true;
  }

  if (ip) {
    const row = await db
      .prepare('SELECT COUNT(*) AS n FROM admin_auth_failures WHERE key = ? AND at > ?')
      .get<{ n: string | number }>(ipKey(ip), since);
    if (Number(row?.n ?? 0) >= IP_LIMIT) return true;
  }

  return false;
}

/**
 * Record one failure against the email (when known) and the IP.
 *
 * Both are recorded for the same event on purpose: the email limit stops
 * someone working on one account, and the IP limit stops them spreading the
 * same number of guesses across many accounts.
 */
export async function recordFailure(
  email: string | null,
  ip: string | undefined,
  now = Date.now(),
): Promise<void> {
  const db = getDb();
  const keys = [email ? emailKey(email) : null, ip ? ipKey(ip) : null].filter(
    (k): k is string => k !== null,
  );
  for (const key of keys) {
    await db.prepare('INSERT INTO admin_auth_failures (key, at) VALUES (?, ?)').run(key, now);
  }
  // Opportunistic prune. Cheap, bounded by the index, and it keeps this table
  // from being the one thing in the database that only ever grows.
  if (keys.length) {
    await db.prepare('DELETE FROM admin_auth_failures WHERE at < ?').run(now - WINDOW_MS * 4);
  }
}

/**
 * Forget this email's failures.
 *
 * Called after a successful sign-in so a member who fumbled their password
 * twice and then got it right is not three failures away from a lockout for
 * the next quarter of an hour. The IP's failures are deliberately NOT cleared:
 * one success must not reset an attacker's budget on a shared address.
 */
export async function clearEmailFailures(email: string): Promise<void> {
  await getDb().prepare('DELETE FROM admin_auth_failures WHERE key = ?').run(emailKey(email));
}
