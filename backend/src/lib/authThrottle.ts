import { getDb } from '../db.js';
import { AppError } from './errors.js';

export type ThrottleRule = {
  max: number;
  windowMs: number;
  lockMs: number;
};

export const LOGIN_RULE: ThrottleRule = { max: 5, windowMs: 15 * 60_000, lockMs: 15 * 60_000 };

export const OTP_RULE: ThrottleRule = { max: 5, windowMs: 60 * 60_000, lockMs: 30 * 60_000 };

export const RESET_RULE: ThrottleRule = { max: 5, windowMs: 60 * 60_000, lockMs: 30 * 60_000 };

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

const MISSING_TABLE = '42P01';

function isMissingTable(err: unknown): boolean {
  return (err as { code?: string } | null)?.code === MISSING_TABLE;
}

export async function assertNotLocked(key: string): Promise<void> {
  let row: Row | undefined;
  try {
    row = (await getDb()
      .prepare('SELECT attempts, window_start, locked_until FROM auth_throttle WHERE key = ?')
      .get(key)) as Row | undefined;
  } catch (err) {
    if (isMissingTable(err)) return;
    throw err;
  }
  const now = Date.now();
  if (row?.locked_until && row.locked_until > now) throw tooMany(row.locked_until - now);
}

export async function recordAttempt(key: string, rule: ThrottleRule): Promise<number> {
  const now = Date.now();
  const windowFloor = now - rule.windowMs;
  try {
    return await recordAttemptUnsafe(key, rule, now, windowFloor);
  } catch (err) {
    if (isMissingTable(err)) return 0;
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

export async function clearAttempts(key: string): Promise<void> {
  try {
    await getDb().prepare('DELETE FROM auth_throttle WHERE key = ?').run(key);
  } catch (err) {
    if (!isMissingTable(err)) throw err;
  }
}

export async function consumeOrThrow(key: string, rule: ThrottleRule): Promise<void> {
  await assertNotLocked(key);
  const attempts = await recordAttempt(key, rule);
  if (attempts >= rule.max) throw tooMany(rule.lockMs);
}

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

export function throttleKey(scope: string, target: string): string {
  return `${scope}:${target.trim().toLowerCase().replace(/^@/, '').slice(0, 160)}`;
}
