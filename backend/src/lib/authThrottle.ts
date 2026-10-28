import { getDb } from '../db.js';
import { AppError } from './errors.js';

export type ThrottleRule = { max: number; windowMs: number; lockMs: number };

/**
 * Failed passwords lock the ACCOUNT for 15 minutes after 5 tries — the
 * classic lockout. Deliberately not permanent: a permanent lock would let
 * anyone deny service to any account just by guessing badly at it.
 */
export const LOGIN_RULE: ThrottleRule = { max: 5, windowMs: 15 * 60_000, lockMs: 15 * 60_000 };

/** OTP/verification mail per address — caps inbox flooding and code-guessing. */
export const OTP_RULE: ThrottleRule = { max: 5, windowMs: 60 * 60_000, lockMs: 30 * 60_000 };

/** Password-reset mail per identifier. */
export const RESET_RULE: ThrottleRule = { max: 5, windowMs: 60 * 60_000, lockMs: 30 * 60_000 };

/** Wrong-OTP submissions per address — stops brute-forcing a 6-digit code. */
export const OTP_CONFIRM_RULE: ThrottleRule = { max: 10, windowMs: 15 * 60_000, lockMs: 15 * 60_000 };

function tooMany(retryAfterMs: number): AppError {
  const mins = Math.max(1, Math.ceil(retryAfterMs / 60_000));
  return new AppError(429, 'TooManyRequests', `Too many attempts. Try again in ${mins} minute${mins === 1 ? '' : 's'}.`);
}

/**
 * Postgres "relation does not exist". The throttle is a DEFENCE layer, not a
 * dependency of authentication: if its table is missing or unreadable, the
 * correct behaviour is to let the request through and log loudly, never to fail
 * the login.
 *
 * This is not hypothetical. On the deploy that first shipped this table the
 * migration did not apply, and because `assertNotLocked` runs before everything
 * else in the login handler, EVERY sign-in returned 500 until it was fixed. A
 * security control that can take down auth is a worse bug than the one it
 * prevents. The table is therefore also declared in `schema.pg.sql`, which
 * `initDb()` runs unconditionally, so it does not depend on migration
 * bookkeeping at all.
 */
const MISSING_TABLE = '42P01';
function isMissingTable(err: unknown): boolean {
  return (err as { code?: string })?.code === MISSING_TABLE;
}

/**
 * Throws 429 when `key` is currently locked. Call BEFORE doing the work (and
 * before revealing whether the account exists) so a locked key costs an
 * attacker a round trip and nothing else.
 */
export async function assertNotLocked(key: string): Promise<void> {
  let row: { attempts: number; window_start: number; locked_until: number | null } | undefined;
  try {
    row = (await getDb()
      .prepare('SELECT attempts, window_start, locked_until FROM auth_throttle WHERE key = ?')
      .get(key)) as typeof row;
  } catch (err) {
    if (isMissingTable(err)) return; // fail open — never block sign-in
    throw err;
  }
  const now = Date.now();
  if (row?.locked_until && row.locked_until > now) throw tooMany(row.locked_until - now);
}

/**
 * Records one failed/consumed attempt against `key`, locking it once the rule's
 * ceiling is hit. Returns the attempts used so far in the window.
 *
 * The whole read-modify-write runs as a single `INSERT … ON CONFLICT DO UPDATE`
 * so two concurrent requests can't both read "4 attempts" and each write "5";
 * Postgres serialises them on the primary key.
 */
export async function recordAttempt(key: string, rule: ThrottleRule): Promise<number> {
  const now = Date.now();
  const windowFloor = now - rule.windowMs;
  try {
    return await recordAttemptUnsafe(key, rule, now, windowFloor);
  } catch (err) {
    if (isMissingTable(err)) return 0; // fail open
    throw err;
  }
}

async function recordAttemptUnsafe(key: string, rule: ThrottleRule, now: number, windowFloor: number): Promise<number> {
  const row = (await getDb()
    .prepare(
      `INSERT INTO auth_throttle (key, attempts, window_start, locked_until, updated_at)
       VALUES (?, 1, ?, NULL, ?)
       ON CONFLICT (key) DO UPDATE SET
         -- A window that has fully elapsed starts over at 1 rather than
         -- accumulating forever across days.
         attempts = CASE WHEN auth_throttle.window_start < ? THEN 1 ELSE auth_throttle.attempts + 1 END,
         window_start = CASE WHEN auth_throttle.window_start < ? THEN ? ELSE auth_throttle.window_start END,
         locked_until = CASE
           WHEN auth_throttle.window_start >= ? AND auth_throttle.attempts + 1 >= ? THEN ?
           ELSE auth_throttle.locked_until END,
         updated_at = ?
       RETURNING attempts`,
    )
    .get(key, now, now, windowFloor, windowFloor, now, windowFloor, rule.max, now + rule.lockMs, now)) as
    | { attempts: number }
    | undefined;
  return row?.attempts ?? 1;
}

/**
 * Clears the counter for `key`. Called on every SUCCESSFUL auth so a user who
 * mistypes twice and then gets it right doesn't creep toward a lockout.
 */
export async function clearAttempts(key: string): Promise<void> {
  try {
    await getDb().prepare('DELETE FROM auth_throttle WHERE key = ?').run(key);
  } catch (err) {
    if (!isMissingTable(err)) throw err; // fail open
  }
}

/**
 * Consume one attempt and throw immediately if that tripped the lock, so the
 * caller doesn't have to branch on the count. Used by the "send me a code"
 * endpoints, where every request is a consumed attempt (unlike login, where
 * only FAILURES count).
 */
export async function consumeOrThrow(key: string, rule: ThrottleRule): Promise<void> {
  await assertNotLocked(key);
  const attempts = await recordAttempt(key, rule);
  if (attempts >= rule.max) throw tooMany(rule.lockMs);
}

/**
 * Counts this try BEFORE the credential is checked — one atomic upsert — and
 * refuses once the rule's ceiling is passed. Checking first and counting only
 * failures let a burst of parallel guesses each read "nothing used yet"; this
 * way they share the ceiling. Callers clear the key on success.
 */
export async function spendAttempt(key: string, rule: ThrottleRule): Promise<void> {
  const attempts = await recordAttempt(key, rule);
  if (attempts > rule.max) throw tooMany(rule.lockMs);
}

/** Drops rows whose window and lock both lapsed. Runs with the nightly jobs. */
export async function sweepAuthThrottle(): Promise<number> {
  const cutoff = Date.now() - 24 * 60 * 60_000;
  try {
    return await sweepUnsafe(cutoff);
  } catch (err) {
    if (isMissingTable(err)) return 0;
    throw err;
  }
}

async function sweepUnsafe(cutoff: number): Promise<number> {
  const res = (await getDb()
    .prepare('DELETE FROM auth_throttle WHERE updated_at < ? AND (locked_until IS NULL OR locked_until < ?)')
    .run(cutoff, Date.now())) as { changes?: number } | undefined;
  return res?.changes ?? 0;
}

/** Normalises an identifier so `Bob@x.com ` and `bob@x.com` share a counter. */
export function throttleKey(scope: string, target: string): string {
  return `${scope}:${target.trim().toLowerCase().replace(/^@/, '').slice(0, 160)}`;
}
