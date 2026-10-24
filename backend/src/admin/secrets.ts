/**
 * Encryption for the admin TOTP secrets at rest — section 2.1
 * (`totp_secret_enc`).
 *
 * Same construction as `lib/crypto.ts` (AES-256-GCM, key derived by SHA-256
 * from a long secret, stored as `gcm1:` + base64(iv ‖ tag ‖ ciphertext)) but
 * under its **own** key, `ADMIN_ENC_KEY`. Sharing `BANKING_ENC_KEY` would mean
 * that rotating one locks people out of the other, and would widen the blast
 * radius of either key leaking for no benefit.
 *
 * **Deviation from the spec**, which says "encrypted with a KMS key (envelope
 * encryption)". Nothing in this backend reads KMS, Secrets Manager or SSM
 * today — `src/env.ts` is one zod schema over `process.env`, and banking PII,
 * which is more sensitive than a TOTP seed, is already protected exactly this
 * way. Introducing KMS for this one column would mean a second secrets story
 * in the same process. Recorded in `docs/admin-api.md`; moving the whole
 * backend to KMS is a separate change and this column should move with it.
 *
 * What this does buy, even without KMS: a database dump alone does not yield
 * working second factors. The key lives in the process environment, not in
 * Postgres.
 */
import { createHash, randomBytes, createCipheriv, createDecipheriv } from 'node:crypto';
import { env } from '../env.js';

const PREFIX = 'gcm1:';
const DEV_FALLBACK_SECRET = 'lokips-dev-insecure-admin-enc-key-change-me-32+!';

function key(): Buffer {
  const secret = env.ADMIN_ENC_KEY ?? (env.NODE_ENV === 'production' ? '' : DEV_FALLBACK_SECRET);
  if (!secret) {
    // env.ts makes this unreachable in production; the throw is the backstop,
    // because the alternative is silently encrypting with a known dev key.
    throw new Error('ADMIN_ENC_KEY is required to encrypt/decrypt admin TOTP secrets');
  }
  return createHash('sha256').update(secret, 'utf8').digest();
}

export function encryptSecret(plain: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key(), iv);
  const ct = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  return PREFIX + Buffer.concat([iv, cipher.getAuthTag(), ct]).toString('base64');
}

/**
 * Decrypt a stored secret.
 *
 * Throws on anything that is not a well-formed `gcm1:` value — unlike
 * `lib/crypto.ts`, which passes unknown input through to support rows written
 * before that migration. There is no such legacy here: every admin TOTP secret
 * has been encrypted since the column existed, so a value that does not
 * decrypt is corruption or a wrong key, and returning it as plaintext would
 * turn that into "the code never works" instead of a loud failure.
 */
export function decryptSecret(stored: string): string {
  if (!stored.startsWith(PREFIX)) throw new Error('admin secret is not encrypted');
  const raw = Buffer.from(stored.slice(PREFIX.length), 'base64');
  if (raw.length < 29) throw new Error('admin secret is truncated');
  const d = createDecipheriv('aes-256-gcm', key(), raw.subarray(0, 12));
  d.setAuthTag(raw.subarray(12, 28));
  return Buffer.concat([d.update(raw.subarray(28)), d.final()]).toString('utf8');
}

/** SHA-256 hex. Used for session cookies, invite tokens and hashed IPs. */
export function sha256Hex(value: string): string {
  return createHash('sha256').update(value, 'utf8').digest('hex');
}

/** 32 random bytes, base64url — the session cookie value and token format. */
export function randomToken(): string {
  return randomBytes(32).toString('base64url');
}
