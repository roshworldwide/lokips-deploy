/**
 * Two-step verification for app accounts (iOS builds 51+): standard TOTP
 * (SHA1, 6 digits, 30 s — what every authenticator app expects) plus ten
 * single-use backup codes.
 *
 * The TOTP maths is the admin portal's (src/admin/totp.ts), reused rather than
 * copied. The secret is encrypted at rest (lib/crypto.ts); backup codes are
 * stored only as SHA-256 hashes. A code that worked is remembered by its time
 * step, so it can't be replayed inside its 90-second window.
 *
 * The secrets use BANKING_ENC_KEY (already required in production). Rotating
 * that key therefore also needs these rows re-encrypted, or two-step stops
 * working for everyone who has it on.
 */
import { createHash, randomBytes } from 'node:crypto';
import { getDb } from '../db.js';
import { decryptField, encryptField } from './crypto.js';
import { generateSecret, otpauthUrl, stepFor, verifyTotp } from '../admin/totp.js';
import { makeId } from './paginate.js';

export const BACKUP_CODE_COUNT = 10;
const BACKUP_ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789';

interface Row {
  user_id: string;
  secret_enc: string | null;
  enabled_at: number | null;
  pending_secret_enc: string | null;
  pending_created_at: number | null;
  backup_codes_json: string;
  last_used_step: number | null;
}

type StoredCode = { h: string; used: boolean };

async function row(userId: string): Promise<Row | undefined> {
  return (await getDb().prepare('SELECT * FROM user_two_step WHERE user_id = ?').get(userId)) as Row | undefined;
}

const hashCode = (code: string) => createHash('sha256').update(normalizeBackup(code)).digest('hex');

/** Backup codes are compared ignoring case, spaces and dashes. */
export function normalizeBackup(code: string): string {
  return code.toLowerCase().replace(/[\s-]/g, '');
}

function newBackupCodes(): { plain: string[]; stored: StoredCode[] } {
  const plain: string[] = [];
  while (plain.length < BACKUP_CODE_COUNT) {
    const bytes = randomBytes(8);
    let s = '';
    for (const b of bytes) s += BACKUP_ALPHABET[b % BACKUP_ALPHABET.length];
    const code = `${s.slice(0, 4)}-${s.slice(4, 8)}`;
    if (!plain.includes(code)) plain.push(code);
  }
  return { plain, stored: plain.map((p) => ({ h: hashCode(p), used: false })) };
}

function storedCodes(r: Row | undefined): StoredCode[] {
  try {
    const v = JSON.parse(r?.backup_codes_json ?? '[]');
    return Array.isArray(v) ? (v as StoredCode[]) : [];
  } catch {
    return [];
  }
}

/**
 * Every password login asks this, so it fails OPEN: if `user_two_step` were
 * missing (a migration that didn't run), sign-in must keep working rather
 * than answer 500 — nobody can have turned two-step on without the table.
 */
export async function isEnabled(userId: string): Promise<boolean> {
  try {
    const r = await row(userId);
    return !!r?.enabled_at && !!r.secret_enc;
  } catch (err) {
    if ((err as { code?: string })?.code === '42P01') return false;
    throw err;
  }
}

export async function status(userId: string): Promise<{ enabled: boolean; enabledAt?: string; backupCodesLeft?: number }> {
  const r = await row(userId);
  if (!r?.enabled_at || !r.secret_enc) return { enabled: false };
  return {
    enabled: true,
    enabledAt: new Date(Number(r.enabled_at)).toISOString(),
    backupCodesLeft: storedCodes(r).filter((c) => !c.used).length,
  };
}

/** A fresh secret, held as pending until a code from it is confirmed. */
export async function beginSetup(userId: string, label: string, now = Date.now()): Promise<{ secret: string; otpauthUrl: string }> {
  const secret = generateSecret();
  await getDb()
    .prepare(
      `INSERT INTO user_two_step (user_id, pending_secret_enc, pending_created_at) VALUES (?, ?, ?)
       ON CONFLICT (user_id) DO UPDATE SET pending_secret_enc = EXCLUDED.pending_secret_enc,
         pending_created_at = EXCLUDED.pending_created_at`,
    )
    .run(userId, encryptField(secret), now);
  return { secret, otpauthUrl: otpauthUrl(secret, label, 'Lokips') };
}

/** Turns two-step on with the pending secret; returns the new backup codes, or null for a wrong code. */
export async function confirmSetup(userId: string, code: string, now = Date.now()): Promise<string[] | null> {
  const r = await row(userId);
  if (!r?.pending_secret_enc) return null;
  // A setup left for a day has to be started again.
  if (r.pending_created_at && now - Number(r.pending_created_at) > 24 * 60 * 60 * 1000) return null;
  const secret = decryptField(r.pending_secret_enc);
  const ok = verifyTotp(secret, code, now);
  if (!ok) return null;
  const codes = newBackupCodes();
  await getDb()
    .prepare(
      `UPDATE user_two_step SET secret_enc = ?, enabled_at = ?, pending_secret_enc = NULL, pending_created_at = NULL,
              backup_codes_json = ?, last_used_step = ?
        WHERE user_id = ?`,
    )
    .run(r.pending_secret_enc, now, JSON.stringify(codes.stored), ok.step, userId);
  return codes.plain;
}

export async function regenerateBackupCodes(userId: string): Promise<string[] | null> {
  if (!(await isEnabled(userId))) return null;
  const codes = newBackupCodes();
  await getDb().prepare('UPDATE user_two_step SET backup_codes_json = ? WHERE user_id = ?').run(JSON.stringify(codes.stored), userId);
  return codes.plain;
}

export async function disable(userId: string): Promise<void> {
  await getDb().prepare('DELETE FROM user_two_step WHERE user_id = ?').run(userId);
}

/** A current TOTP code, never one already used. */
export async function verifyCode(userId: string, code: string, now = Date.now()): Promise<boolean> {
  const r = await row(userId);
  if (!r?.enabled_at || !r.secret_enc) return false;
  const ok = verifyTotp(decryptField(r.secret_enc), code.replace(/\s/g, ''), now);
  if (!ok) return false;
  // Conditional, so two requests racing with the same code can't both pass.
  const res = await getDb()
    .prepare('UPDATE user_two_step SET last_used_step = ? WHERE user_id = ? AND (last_used_step IS NULL OR last_used_step < ?)')
    .run(ok.step, userId, ok.step);
  return res.changes === 1;
}

/** Spends one backup code. */
export async function useBackupCode(userId: string, code: string): Promise<boolean> {
  const r = await row(userId);
  if (!r?.enabled_at) return false;
  const h = hashCode(code);
  const codes = storedCodes(r);
  const hit = codes.find((c) => !c.used && c.h === h);
  if (!hit) return false;
  hit.used = true;
  // Only if nothing spent a code in between (the same code twice at once).
  const res = await getDb()
    .prepare('UPDATE user_two_step SET backup_codes_json = ? WHERE user_id = ? AND backup_codes_json = ?')
    .run(JSON.stringify(codes), userId, r.backup_codes_json);
  return res.changes === 1;
}

// ─── The half-finished login (POST /auth/login → /auth/login/two-step) ───────

export const LOGIN_CHALLENGE_TTL_MS = 10 * 60 * 1000;
/** Five wrong codes end a challenge; the person logs in again. */
export const LOGIN_CHALLENGE_TRIES = 5;

export async function createLoginChallenge(userId: string, now = Date.now()): Promise<string> {
  const db = getDb();
  await db.prepare('DELETE FROM login_challenges WHERE expires_at < ?').run(now - 24 * 60 * 60 * 1000);
  const id = makeId('tsc');
  await db
    .prepare('INSERT INTO login_challenges (id, user_id, attempts, created_at, expires_at) VALUES (?, ?, 0, ?, ?)')
    .run(id, userId, now, now + LOGIN_CHALLENGE_TTL_MS);
  return id;
}

/**
 * Spends one try on a live challenge, BEFORE the code is checked: one atomic
 * UPDATE, so a burst of parallel guesses gets five tries between them, not
 * five each. Null when the challenge is unknown, used, expired or out of tries.
 */
export async function claimChallenge(id: string, now = Date.now()): Promise<{ userId: string; attempts: number } | null> {
  const r = (await getDb()
    .prepare(
      `UPDATE login_challenges SET attempts = attempts + 1
        WHERE id = ? AND used_at IS NULL AND expires_at > ? AND attempts < ?
        RETURNING user_id, attempts`,
    )
    .get(id, now, LOGIN_CHALLENGE_TRIES)) as { user_id: string; attempts: number } | undefined;
  return r ? { userId: r.user_id, attempts: Number(r.attempts) } : null;
}

/** Single use: false if another request already spent it. */
export async function spendChallenge(id: string, now = Date.now()): Promise<boolean> {
  const res = await getDb().prepare('UPDATE login_challenges SET used_at = ? WHERE id = ? AND used_at IS NULL').run(now, id);
  return res.changes === 1;
}

/** Test hook: the current code for a user's secret. */
export async function currentCodeForTests(userId: string, now = Date.now(), pending = false): Promise<string> {
  const { codeFor } = await import('../admin/totp.js');
  const r = await row(userId);
  const enc = pending ? r?.pending_secret_enc : r?.secret_enc;
  if (!enc) throw new Error('no secret');
  return codeFor(decryptField(enc), stepFor(now));
}
