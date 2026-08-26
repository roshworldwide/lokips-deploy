import { getDb } from '../db.js';
import { AppError } from './errors.js';

/**
 * Target-keyed auth throttling — the defence behind checklist items 1.1
 * (Login Rate Limiting), 1.2 (OTP Rate Limiting) and 1.3 (Account Lockout).
 *
 * @fastify/rate-limit already caps requests per client IP, but it keys on
 * `req.ip`, which behind a proxy is derived from X-Forwarded-For. The audit
 * confirmed an attacker who rotates that header gets unlimited attempts. These
 * counters key on WHAT is being attacked (the email/username/account), so
 * changing source IP buys nothing.
 *
 * Both layers are kept: per-IP stops one host hammering the whole API, per-target
 * stops a distributed attack on one account.
 */

export type ThrottleRule = {
  /** Attempts permitted inside `windowMs` before the key locks. */
  max: number;
  /** Rolling window the attempts are counted in. */
  windowMs: number;
  /** How long the key stays locked once `max` is exceeded. */
  lockMs: number;
};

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
  return new AppError(
    429,
    'TooManyRequests',
    `Too many attempts. Try again in ${mins} minute${mins === 1 ? '' : 's'}.`,
  );
}

type Row = { attempts: number; window_start: number; locked_until: number | null };

/**
 * Postgres "relation does not exist". The throttle is a DEFENCE layer, not a
 * dependency of authentication: if its table is missing or unreadable, the
 * correct behaviour is to let the request through and log loudly, never to fail
 * the login.
 *
 * This is not hypothetical. Migration 029 did not apply on the 2026-08-26
 * production deploy, and because `assertNotLocked` runs before everything else
 * in the login handler, EVERY sign-in returned 500 until it was fixed. A
 * security control that can take down auth is a worse bug than the one it
 * prevents.
 */
const MISSING_TABLE = '42P01';

function isMissingTable(err: unknown): boolean {
  return (err as { code?: string } | null)?.code === MISSING_TABLE;
}

/**
 * Throws 429 when `key` is currently locked. Call BEFORE doing the work (and
 * before revealing whether the account exists) so a locked key costs an
 * attacker a round trip and nothing else.
 */
export async function assertNotLocked(key: string): Promise<void> {
  let row: Row | undefined;
  try {
    row = (await getDb()
      .prepare('SELECT attempts, window_start, locked_until FROM auth_throttle WHERE key = ?')
      .get(key)) as Row | undefined;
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

async function recordAttemptUnsafe(
  key: string,
  rule: ThrottleRule,
  now: number,
  windowFloor: number,
): Promise<number> {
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
  const res = await getDb()
    .prepare('DELETE FROM auth_throttle WHERE updated_at < ? AND (locked_until IS NULL OR locked_until < ?)')
    .run(cutoff, Date.now());
  return (res as { changes?: number })?.changes ?? 0;
}

/** Normalises an identifier so `Bob@x.com ` and `bob@x.com` share a counter. */
export function throttleKey(scope: string, target: string): string {
  return `${scope}:${target.trim().toLowerCase().replace(/^@/, '').slice(0, 160)}`;
}
