/**
 * Passkeys (WebAuthn) for app accounts — iOS builds 51+.
 *
 * Modelled on the admin portal's src/admin/passkeys.ts, with two differences
 * the iOS client forces:
 *   - It never sends a challenge id back, so a challenge is looked up from
 *     the `challenge` inside the signed `clientDataJSON` (single use, short
 *     TTL, and for registration bound to the account that asked).
 *   - Relying party `lokips.com` (APP_WEBAUTHN_RP_ID), origin
 *     `https://lokips.com` (what iOS puts in clientDataJSON for a native app).
 *
 * Offered to people only when PASSKEYS_ENABLED is on — that needs the app's
 * `webcredentials:lokips.com` entitlement and the apple-app-site-association
 * file listing the app; without both, iOS refuses before reaching here.
 */
import { randomBytes } from 'node:crypto';
import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
  type AuthenticationResponseJSON,
  type RegistrationResponseJSON,
} from '@simplewebauthn/server';
import { getDb } from '../db.js';
import { env } from '../env.js';
import { makeId } from './paginate.js';

export const CHALLENGE_TTL_MS = 5 * 60 * 1000;
const rpID = () => env.APP_WEBAUTHN_RP_ID;
/** The web/iOS origin plus one `android:apk-key-hash:` origin per configured signing-cert hash. */
const origin = (): string[] => [
  ...env.APP_WEBAUTHN_ORIGIN.split(',').map((o) => o.trim()).filter(Boolean),
  ...env.APP_ANDROID_APK_KEY_HASHES.split(',').map((h) => h.trim()).filter(Boolean).map((h) => `android:apk-key-hash:${h}`),
];

/** The `challenge` the authenticator signed over, from clientDataJSON. */
function signedChallenge(clientDataJSON: unknown): string | null {
  if (typeof clientDataJSON !== 'string' || clientDataJSON.length > 4096) return null;
  try {
    const data = JSON.parse(Buffer.from(clientDataJSON, 'base64url').toString('utf8')) as { challenge?: unknown };
    return typeof data.challenge === 'string' ? data.challenge : null;
  } catch {
    return null;
  }
}

async function saveChallenge(challenge: string, kind: 'register' | 'login', userId: string | null, now = Date.now()) {
  const db = getDb();
  await db.prepare('DELETE FROM webauthn_challenges WHERE expires_at < ?').run(now);
  await db
    .prepare('INSERT INTO webauthn_challenges (challenge, user_id, kind, created_at, expires_at) VALUES (?, ?, ?, ?, ?)')
    .run(challenge, userId, kind, now, now + CHALLENGE_TTL_MS);
}

/** Single use: deleting it is how it's spent. */
async function consumeChallenge(challenge: string, kind: 'register' | 'login', now = Date.now()) {
  return (await getDb()
    .prepare('DELETE FROM webauthn_challenges WHERE challenge = ? AND kind = ? AND expires_at > ? RETURNING user_id')
    .get(challenge, kind, now)) as { user_id: string | null } | undefined;
}

/** A stable, opaque WebAuthn user handle per account (iOS keys one passkey per handle). */
async function userHandle(userId: string): Promise<string> {
  const db = getDb();
  const row = (await db.prepare('SELECT webauthn_user_id FROM users WHERE id = ?').get(userId)) as
    | { webauthn_user_id: string | null }
    | undefined;
  if (row?.webauthn_user_id) return row.webauthn_user_id;
  const handle = randomBytes(16).toString('base64url');
  await db.prepare('UPDATE users SET webauthn_user_id = ? WHERE id = ? AND webauthn_user_id IS NULL').run(handle, userId);
  const again = (await db.prepare('SELECT webauthn_user_id FROM users WHERE id = ?').get(userId)) as { webauthn_user_id: string };
  return again.webauthn_user_id;
}

export async function registrationOptions(user: { id: string; username: string; name: string }) {
  const handle = await userHandle(user.id);
  const existing = (await getDb()
    .prepare('SELECT credential_id FROM passkeys WHERE user_id = ?')
    .all(user.id)) as { credential_id: string }[];
  const options = await generateRegistrationOptions({
    rpName: 'Lokips',
    rpID: rpID(),
    userID: new Uint8Array(Buffer.from(handle, 'base64url')),
    userName: user.username,
    userDisplayName: user.name || user.username,
    attestationType: 'none',
    authenticatorSelection: { residentKey: 'required', userVerification: 'required' },
    excludeCredentials: existing.map((c) => ({ id: c.credential_id })),
  });
  await saveChallenge(options.challenge, 'register', user.id);
  return options;
}

export interface PasskeyJson {
  id: string;
  name: string | null;
  createdAt: string;
  lastUsedAt: string | null;
}

export async function verifyRegistration(
  userId: string,
  response: RegistrationResponseJSON,
  name: string,
  now = Date.now(),
): Promise<PasskeyJson | null> {
  const challenge = signedChallenge(response?.response?.clientDataJSON);
  if (!challenge) return null;
  const stored = await consumeChallenge(challenge, 'register', now);
  // Bound to the account that asked, or one person could add a passkey to another's.
  if (!stored || stored.user_id !== userId) return null;
  let verification;
  try {
    verification = await verifyRegistrationResponse({
      response,
      expectedChallenge: challenge,
      expectedOrigin: origin(),
      expectedRPID: rpID(),
      // A passkey replaces password AND code, so the device must have
      // checked the person (Face ID / passcode), not just a tap.
      requireUserVerification: true,
    });
  } catch {
    return null;
  }
  if (!verification.verified || !verification.registrationInfo) return null;
  const { credential } = verification.registrationInfo;
  const db = getDb();
  // Re-registering the same credential replaces the row instead of failing.
  await db.prepare('DELETE FROM passkeys WHERE credential_id = ? AND user_id = ?').run(credential.id, userId);
  const id = makeId('pk');
  await db
    .prepare(
      `INSERT INTO passkeys (id, user_id, credential_id, public_key, counter, name, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(id, userId, credential.id, Buffer.from(credential.publicKey).toString('base64url'), credential.counter, name, now);
  return { id, name, createdAt: new Date(now).toISOString(), lastUsedAt: null };
}

export async function loginOptions() {
  const options = await generateAuthenticationOptions({
    rpID: rpID(),
    userVerification: 'required',
    // Discoverable credentials: the person picks one, no username needed.
    allowCredentials: [],
  });
  await saveChallenge(options.challenge, 'login', null);
  return options;
}

/** The account a passkey assertion signs in, or null. */
export async function verifyLogin(response: AuthenticationResponseJSON, now = Date.now()): Promise<string | null> {
  const challenge = signedChallenge(response?.response?.clientDataJSON);
  if (!challenge) return null;
  if (!(await consumeChallenge(challenge, 'login', now))) return null;
  const db = getDb();
  const row = (await db
    .prepare(
      `SELECT p.id, p.user_id, p.credential_id, p.public_key, p.counter
         FROM passkeys p JOIN users u ON u.id = p.user_id
        WHERE p.credential_id = ? AND u.deleted_at IS NULL`,
    )
    .get(response.id)) as { id: string; user_id: string; credential_id: string; public_key: string; counter: number } | undefined;
  if (!row) return null;
  let verification;
  try {
    verification = await verifyAuthenticationResponse({
      response,
      expectedChallenge: challenge,
      expectedOrigin: origin(),
      expectedRPID: rpID(),
      // A passkey replaces password AND code, so the device must have
      // checked the person (Face ID / passcode), not just a tap.
      requireUserVerification: true,
      credential: {
        id: row.credential_id,
        publicKey: new Uint8Array(Buffer.from(row.public_key, 'base64url')),
        counter: Number(row.counter),
      },
    });
  } catch {
    return null;
  }
  if (!verification.verified) return null;
  await db
    .prepare('UPDATE passkeys SET counter = ?, last_used_at = ? WHERE id = ?')
    .run(verification.authenticationInfo.newCounter, now, row.id);
  return row.user_id;
}

export async function listPasskeys(userId: string): Promise<PasskeyJson[]> {
  const rows = (await getDb()
    .prepare('SELECT id, name, created_at, last_used_at FROM passkeys WHERE user_id = ? ORDER BY created_at')
    .all(userId)) as { id: string; name: string | null; created_at: number; last_used_at: number | null }[];
  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    createdAt: new Date(Number(r.created_at)).toISOString(),
    lastUsedAt: r.last_used_at == null ? null : new Date(Number(r.last_used_at)).toISOString(),
  }));
}
