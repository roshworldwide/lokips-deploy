/**
 * Admin password hashing — argon2id, section 2.3.
 *
 * `hash-wasm`, not `argon2` or `@node-rs/argon2`: both of those are native
 * modules, and this has to build identically on a Windows dev box and on the
 * EC2 host, where a failed `node-gyp` or a missing prebuilt binary shows up as
 * a crash loop at deploy time rather than a test failure. WASM has no build
 * step at all. An admin signs in a handful of times a day, so argon2 being a
 * couple of times slower in WASM costs nothing that matters.
 *
 * Deliberately NOT `bcryptjs`, which this repo already depends on for product
 * passwords: the spec asks for argon2id, and argon2id is the better answer for
 * a credential that unlocks the whole product's analytics.
 */
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { argon2id, argon2Verify } from 'hash-wasm';

/**
 * Spec section 2.3: memory 64 MB, 3 iterations, parallelism 1. `memorySize` is
 * in KiB, so 64 MB is 65536 — getting this unit wrong by 1024 is the classic
 * way to ship a 64 KB argon2, which is not meaningfully better than nothing.
 */
const PARAMS = {
  parallelism: 1,
  iterations: 3,
  memorySize: 65536,
  hashLength: 32,
} as const;

/** Spec section 2.3. Enforced here as well as in the request schema. */
export const MIN_PASSWORD_LENGTH = 12;

/**
 * A hash of a password nobody will ever supply, used to spend the same time on
 * an unknown email as on a wrong password (section 2.3: "in about the same
 * time"). Built once, lazily, because building it costs a full argon2 run.
 */
let dummyHash: string | null = null;

export async function hashPassword(password: string): Promise<string> {
  if (password.length < MIN_PASSWORD_LENGTH) {
    throw new Error(`password must be at least ${MIN_PASSWORD_LENGTH} characters`);
  }
  return argon2id({
    password,
    salt: randomBytes(16),
    ...PARAMS,
    outputType: 'encoded', // PHC string: $argon2id$v=19$m=65536,t=3,p=1$<salt>$<hash>
  });
}

export async function verifyPassword(password: string, hash: string): Promise<boolean> {
  // The encoded hash carries its own parameters, so an old hash still verifies
  // after PARAMS is tightened.
  try {
    return await argon2Verify({ password, hash });
  } catch {
    // A malformed stored hash must read as "wrong password", never as an error
    // that tells the caller something about the account.
    return false;
  }
}

/**
 * Burn the same work as a real verification, for an email that does not exist
 * or a member who has been removed.
 *
 * Without this, "unknown email" answers in ~1 ms and "wrong password" in ~50 ms,
 * and the difference is a user-enumeration oracle that no amount of identical
 * wording hides.
 */
export async function burnPasswordTime(password: string): Promise<false> {
  if (!dummyHash) dummyHash = await hashPassword('x'.repeat(MIN_PASSWORD_LENGTH + 20));
  await verifyPassword(password, dummyHash);
  return false;
}

/** Constant-time compare of two hex/ascii strings of equal expected length. */
export function safeEqual(a: string, b: string): boolean {
  const x = Buffer.from(a, 'utf8');
  const y = Buffer.from(b, 'utf8');
  // timingSafeEqual throws on a length mismatch, which would itself leak the
  // length; compare lengths first and still run the compare on equal-length
  // buffers so the common case is constant time.
  if (x.length !== y.length) return false;
  return timingSafeEqual(x, y);
}
