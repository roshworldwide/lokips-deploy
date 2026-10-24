import { describe, it, expect } from 'vitest';
import {
  base32Decode,
  base32Encode,
  codeFor,
  generateSecret,
  otpauthUrl,
  stepFor,
  verifyTotp,
} from '../src/admin/totp.js';
import { encryptSecret, decryptSecret, sha256Hex, randomToken } from '../src/admin/secrets.js';
import { hashPassword, verifyPassword, MIN_PASSWORD_LENGTH, safeEqual } from '../src/admin/password.js';
import { describeDevice, describeLocation, COOKIE, IDLE_MS, ABSOLUTE_MS } from '../src/admin/session.js';
import { iso } from '../src/admin/validate.js';
import { isPublicPath } from '../src/admin/app.js';

/**
 * The parts of admin sign-in that can be tested without a database.
 *
 * There is no local Postgres on this machine and `embedded-postgres` cannot
 * start on Windows, so the database-backed half of spec section 12 (lockout
 * counting, challenge expiry, session idle timeout) has no way to run here.
 * What CAN run is everything that decides whether a code, a password or a
 * secret is accepted — which is the half where a mistake is silent.
 *
 * The TOTP vectors below are the reason this file exists. `totp.ts` is
 * hand-written rather than a library, so "it returns six digits" proves
 * nothing; these are RFC 6238's own published vectors.
 */

describe('TOTP (RFC 6238)', () => {
  /**
   * RFC 6238 Appendix B. The secret is the ASCII string "12345678901234567890";
   * the RFC prints 8-digit codes, and a 6-digit code is its last six digits,
   * because truncation takes the value modulo 10^digits.
   */
  const SECRET = base32Encode(Buffer.from('12345678901234567890', 'ascii'));

  const VECTORS: Array<[seconds: number, eightDigits: string]> = [
    [59, '94287082'],
    [1111111109, '07081804'],
    [1111111111, '14050471'],
    [1234567890, '89005924'],
    [2000000000, '69279037'],
    // Past 2^32 seconds: this one only passes if the 64-bit counter's high
    // word is written, which is easy to get wrong and impossible to notice
    // until 2106.
    [20000000000, '65353130'],
  ];

  it('matches the published vectors', () => {
    for (const [seconds, eight] of VECTORS) {
      const step = Math.floor(seconds / 30);
      expect(codeFor(SECRET, step), `T=${seconds}`).toBe(eight.slice(-6));
    }
  });

  it('accepts a code one step either side, and nothing further', () => {
    const now = 1_700_000_000_000;
    const step = stepFor(now);
    // The current step and ±1 are inside the window (section 2.3).
    for (const d of [-1, 0, 1]) {
      const result = verifyTotp(SECRET, codeFor(SECRET, step + d), now);
      expect(result, `offset ${d}`).not.toBeNull();
      expect(result!.step).toBe(step + d);
    }
    // ±2 is not.
    for (const d of [-2, 2]) {
      expect(verifyTotp(SECRET, codeFor(SECRET, step + d), now), `offset ${d}`).toBeNull();
    }
  });

  it('reports which step matched, so the caller can block a replay', () => {
    /**
     * This is the whole replay defence. A code stays valid for up to 90
     * seconds, so an observer who sees one can use it unless the server
     * remembers the step. `verifyTotp` cannot do that itself — it is the
     * caller that compares against `totp_last_step` — so what is asserted
     * here is that the step is reported at all and is the right one.
     */
    const now = 1_700_000_000_000;
    const step = stepFor(now);
    expect(verifyTotp(SECRET, codeFor(SECRET, step), now)!.step).toBe(step);
    // The route rejects `result.step <= totp_last_step`; prove the values make
    // that comparison meaningful rather than always-false.
    expect(step).toBeGreaterThan(0);
    expect(stepFor(now + 30_000)).toBe(step + 1);
  });

  it('rejects anything that is not six digits', () => {
    const now = Date.now();
    for (const bad of ['', '12345', '1234567', 'abcdef', '12 345', '１２３４５６']) {
      expect(verifyTotp(SECRET, bad, now), JSON.stringify(bad)).toBeNull();
    }
  });

  it('round-trips base32, including the padding cases', () => {
    for (const n of [1, 2, 3, 4, 5, 10, 20, 32]) {
      const raw = Buffer.alloc(n, 7);
      expect(base32Decode(base32Encode(raw)).equals(raw), `${n} bytes`).toBe(true);
    }
  });

  it('tolerates a secret pasted back with spaces and padding', () => {
    const secret = generateSecret();
    const messy = `${secret.slice(0, 4)} ${secret.slice(4, 8)} ${secret.slice(8)}====`;
    expect(base32Decode(messy).equals(base32Decode(secret))).toBe(true);
  });

  it('generates a 160-bit secret', () => {
    // RFC 4226 recommends 160 bits for SHA-1. A shorter secret still "works",
    // which is why this is worth pinning.
    expect(base32Decode(generateSecret()).length).toBe(20);
  });

  it('writes an otpauth URL an authenticator can read', () => {
    const url = otpauthUrl('ABCDEFGH', 'bapu@example.com');
    expect(url.startsWith('otpauth://totp/')).toBe(true);
    const parsed = new URL(url);
    expect(parsed.searchParams.get('secret')).toBe('ABCDEFGH');
    // Spelled out rather than left to the app's default, so a code that stops
    // matching is never a disagreement about the algorithm.
    expect(parsed.searchParams.get('algorithm')).toBe('SHA1');
    expect(parsed.searchParams.get('digits')).toBe('6');
    expect(parsed.searchParams.get('period')).toBe('30');
    expect(decodeURIComponent(parsed.pathname)).toContain('bapu@example.com');
  });
});

describe('admin secret storage', () => {
  it('round-trips a secret', () => {
    const secret = generateSecret();
    const stored = encryptSecret(secret);
    expect(stored.startsWith('gcm1:')).toBe(true);
    expect(stored).not.toContain(secret);
    expect(decryptSecret(stored)).toBe(secret);
  });

  it('uses a fresh IV, so the same secret does not store identically twice', () => {
    // Two identical ciphertexts would tell anyone reading the table which
    // admins share a secret, and would make the IV reuse a real GCM break.
    const secret = generateSecret();
    expect(encryptSecret(secret)).not.toBe(encryptSecret(secret));
  });

  it('refuses a tampered value rather than returning garbage', () => {
    const stored = encryptSecret('JBSWY3DPEHPK3PXP');
    // Flip one base64 character in the ciphertext. GCM's auth tag must catch it.
    const flipped =
      stored.slice(0, -2) + (stored.slice(-2, -1) === 'A' ? 'B' : 'A') + stored.slice(-1);
    expect(() => decryptSecret(flipped)).toThrow();
  });

  it('refuses a plaintext value instead of passing it through', () => {
    /**
     * `lib/crypto.ts` deliberately passes unencrypted values through, for rows
     * written before banking encryption existed. There is no such legacy here,
     * so a value that is not encrypted means corruption or a wrong key — and
     * returning it would turn that into "the code never works" with nothing in
     * the logs.
     */
    expect(() => decryptSecret('JBSWY3DPEHPK3PXP')).toThrow(/not encrypted/);
    expect(() => decryptSecret('gcm1:short')).toThrow();
  });

  it('hashes and mints tokens of the expected shape', () => {
    expect(sha256Hex('x')).toHaveLength(64);
    expect(sha256Hex('x')).toBe(sha256Hex('x'));
    expect(sha256Hex('x')).not.toBe(sha256Hex('y'));
    // 32 random bytes, base64url: 43 chars, no padding, URL-safe.
    const token = randomToken();
    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(randomToken()).not.toBe(token);
  });
});

describe('admin passwords', () => {
  it('hashes with argon2id at the specified cost', async () => {
    const hash = await hashPassword('correct horse battery');
    // The encoded form carries its parameters: argon2id, 64 MB, 3 passes, 1 lane.
    // 65536 is KiB — a stray factor of 1024 here ships a 64 KB argon2, which
    // is the kind of mistake that still "passes the tests".
    expect(hash).toMatch(/^\$argon2id\$v=19\$m=65536,t=3,p=1\$/);
  });

  it('verifies the right password and refuses the wrong one', async () => {
    const hash = await hashPassword('correct horse battery');
    expect(await verifyPassword('correct horse battery', hash)).toBe(true);
    expect(await verifyPassword('correct horse batterx', hash)).toBe(false);
    expect(await verifyPassword('', hash)).toBe(false);
  });

  it('salts, so two members with the same password do not share a hash', async () => {
    const a = await hashPassword('same password here');
    const b = await hashPassword('same password here');
    expect(a).not.toBe(b);
    expect(await verifyPassword('same password here', b)).toBe(true);
  });

  it('refuses to hash a password shorter than the policy', async () => {
    await expect(hashPassword('x'.repeat(MIN_PASSWORD_LENGTH - 1))).rejects.toThrow();
    await expect(hashPassword('x'.repeat(MIN_PASSWORD_LENGTH))).resolves.toBeTypeOf('string');
  });

  it('reads a malformed stored hash as a wrong password, not an error', async () => {
    // A corrupt row must fail closed and silently, not 500 and tell the caller
    // something is unusual about this particular account.
    expect(await verifyPassword('anything', 'not-a-hash')).toBe(false);
    expect(await verifyPassword('anything', '')).toBe(false);
  });

  it('compares equal-length strings safely and unequal ones as false', () => {
    expect(safeEqual('abc', 'abc')).toBe(true);
    expect(safeEqual('abc', 'abd')).toBe(false);
    // timingSafeEqual throws on a length mismatch; this must not.
    expect(safeEqual('abc', 'abcd')).toBe(false);
    expect(safeEqual('', '')).toBe(true);
  });
});

describe('session plumbing', () => {
  it('names the cookie with the __Host- prefix', () => {
    /**
     * Not cosmetic: the prefix makes the browser refuse the cookie unless it is
     * Secure, Path=/ and has NO Domain — which is what stops a sibling
     * subdomain from fixating an admin session.
     */
    expect(COOKIE).toBe('__Host-lokips_admin');
    expect(COOKIE.startsWith('__Host-')).toBe(true);
  });

  it('expires at the two limits the spec sets', () => {
    expect(IDLE_MS).toBe(30 * 60 * 1000);
    expect(ABSOLUTE_MS).toBe(12 * 60 * 60 * 1000);
  });

  it('labels devices, with Chrome and Edge beating Safari', () => {
    // Every Chrome UA contains "Safari" and every Edge UA contains both, so a
    // naive check in the wrong order labels all three "Safari".
    const cases: Array<[string, string]> = [
      [
        'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1',
        'iPhone · Safari',
      ],
      [
        'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        'Mac · Chrome',
      ],
      [
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36 Edg/120.0.0.0',
        'Windows · Edge',
      ],
      [
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:121.0) Gecko/20100101 Firefox/121.0',
        'Windows · Firefox',
      ],
      [
        'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36',
        'Android · Chrome',
      ],
    ];
    for (const [ua, expected] of cases) {
      expect(describeDevice(ua), ua.slice(0, 40)).toBe(expected);
    }
    expect(describeDevice(undefined)).toBe('Unknown device');
    expect(describeDevice('curl/8.0')).toBe('Unknown device');
  });

  it('never claims to know a location, and never holds an IP', () => {
    // Deviation from section 2.1: there is no GeoIP database here. The part of
    // the requirement that matters — "never the IP" — is what is pinned.
    expect(describeLocation()).toBe('Unknown');
  });
});

describe('request plumbing', () => {
  it('treats only the auth and invite prefixes as public', () => {
    for (const p of [
      '/admin/auth/login',
      '/admin/auth/2fa',
      '/admin/auth/passkey/options',
      '/admin/invites/check',
    ]) {
      expect(isPublicPath(p), p).toBe(true);
    }
    // Everything else needs a session — including the ones whose names look
    // adjacent to auth.
    for (const p of [
      '/admin/me',
      '/admin/team',
      '/admin/account/sessions',
      '/admin/account/passkeys',
      '/admin/activity',
      '/admin/metrics/overview',
    ]) {
      expect(isPublicPath(p), p).toBe(false);
    }
  });

  it('serialises bigint epoch ms to ISO, including the pg string form', () => {
    // `bigint` arrives from pg as a STRING. Number() before arithmetic is the
    // repo-wide trap; here the trap is handing the string to new Date().
    expect(iso(0)).toBe('1970-01-01T00:00:00.000Z');
    expect(iso('1700000000000')).toBe(new Date(1_700_000_000_000).toISOString());
    expect(iso(1_700_000_000_000)).toBe(iso('1700000000000'));
    expect(iso(null)).toBeNull();
    expect(iso(undefined)).toBeNull();
    expect(iso('not a number')).toBeNull();
  });
});
