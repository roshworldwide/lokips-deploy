/**
 * TOTP (RFC 6238) for admin sign-in — section 2.3.
 *
 * SHA-1, 6 digits, a 30-second step, ±1 step of tolerance. Written here rather
 * than pulled in as a dependency: it is ~40 lines of `node:crypto`, and the
 * part that actually matters for security is not the algorithm but the replay
 * guard in the caller (`totp_last_step`), which no library would do for us.
 *
 * SHA-1 is not a mistake. RFC 6238's default is HMAC-SHA1 and it is what every
 * authenticator app assumes when the `otpauth://` URL omits `algorithm`;
 * choosing SHA-256 here would produce codes that Google Authenticator and
 * 1Password silently compute differently, and the failure looks like "the code
 * never works" with nothing in the logs.
 */
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

export const STEP_SECONDS = 30;
export const DIGITS = 6;
/** ±1 step, so a code is accepted for at most 90 seconds (section 2.3). */
const WINDOW = 1;

const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

/** RFC 4648 base32, unpadded — the encoding authenticator apps expect. */
export function base32Encode(buf: Buffer): string {
  let bits = 0;
  let value = 0;
  let out = '';
  for (const byte of buf) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += B32[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += B32[(value << (5 - bits)) & 31];
  return out;
}

export function base32Decode(text: string): Buffer {
  // Tolerate the spacing and padding a person might paste back in.
  const clean = text.toUpperCase().replace(/[\s=]/g, '');
  let bits = 0;
  let value = 0;
  const out: number[] = [];
  for (const ch of clean) {
    const idx = B32.indexOf(ch);
    if (idx === -1) throw new Error('not base32');
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Buffer.from(out);
}

/** A fresh 20-byte (160-bit) secret, the size RFC 4226 recommends for SHA-1. */
export function generateSecret(): string {
  return base32Encode(randomBytes(20));
}

/** The 30-second counter for a moment in time. Also the replay key. */
export function stepFor(atMs: number): number {
  return Math.floor(atMs / 1000 / STEP_SECONDS);
}

/** The 6-digit code for one step. */
export function codeFor(secretBase32: string, step: number): string {
  const counter = Buffer.alloc(8);
  // Big-endian 64-bit counter. The high word is written separately because
  // writeBigUInt64BE would need a BigInt and this is clearer about the layout.
  counter.writeUInt32BE(Math.floor(step / 2 ** 32), 0);
  counter.writeUInt32BE(step >>> 0, 4);

  const mac = createHmac('sha1', base32Decode(secretBase32)).update(counter).digest();
  // Dynamic truncation, RFC 4226 section 5.3.
  const offset = mac[mac.length - 1] & 0x0f;
  const binary =
    ((mac[offset] & 0x7f) << 24) |
    (mac[offset + 1] << 16) |
    (mac[offset + 2] << 8) |
    mac[offset + 3];
  return String(binary % 10 ** DIGITS).padStart(DIGITS, '0');
}

export interface TotpResult {
  /** Which step the code belonged to, for the replay guard. */
  step: number;
}

/**
 * Check a code, and say which step it matched.
 *
 * The caller MUST reject a step at or before `admin_users.totp_last_step` and
 * then store the returned step. Without that, a code stays valid for its whole
 * 90-second window and an observer who sees it once can reuse it — which is
 * exactly the attack TOTP is supposed to stop.
 *
 * Returns null when no step in the window matches.
 */
export function verifyTotp(secretBase32: string, code: string, atMs: number): TotpResult | null {
  const given = code.trim();
  if (!/^\d{6}$/.test(given)) return null;
  const now = stepFor(atMs);
  for (let d = -WINDOW; d <= WINDOW; d++) {
    const step = now + d;
    if (step < 0) continue;
    const expected = codeFor(secretBase32, step);
    // Equal length by construction (both 6 digits), so this is a safe compare.
    if (timingSafeEqual(Buffer.from(expected), Buffer.from(given))) return { step };
  }
  return null;
}

/**
 * The `otpauth://` URL for the QR code shown during invite setup.
 *
 * `algorithm`, `digits` and `period` are written out even though they are the
 * defaults: some authenticators remember whatever was in the URL, and an
 * explicit URL is one less thing to guess when a code mysteriously stops
 * matching.
 */
export function otpauthUrl(secretBase32: string, email: string, issuer = 'Lokips Admin'): string {
  const label = `${issuer}:${email}`;
  const params = new URLSearchParams({
    secret: secretBase32,
    issuer,
    algorithm: 'SHA1',
    digits: String(DIGITS),
    period: String(STEP_SECONDS),
  });
  return `otpauth://totp/${encodeURIComponent(label)}?${params.toString()}`;
}
