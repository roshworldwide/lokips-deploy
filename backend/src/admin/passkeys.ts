/**
 * Passkeys (WebAuthn) — section 2.4.
 *
 * `@simplewebauthn/server`, as the spec names. A passkey counts as **both**
 * factors here, which is not a shortcut: it is phishing-resistant (the browser
 * binds the assertion to the origin, so a lookalike domain cannot relay it) and
 * `userVerification: 'required'` means the device checked the person. A password
 * plus a TOTP code is weaker than that against the attack that actually happens.
 *
 * Discoverable credentials (resident keys) are required so "Use a passkey"
 * works without typing an email — with `allowCredentials` empty, the browser
 * offers whatever it holds for this rpID.
 */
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
import { makeId } from '../lib/paginate.js';

const RP_NAME = 'Lokips Admin';
/** Section 2.4: the challenge is stored for 2 minutes. */
export const CHALLENGE_TTL_MS = 2 * 60 * 1000;

export interface StoredPasskey {
  id: string;
  credential_id: string;
  public_key: string;
  sign_count: string | number;
  transports: string[] | null;
  name: string;
  created_at: string | number;
  last_used_at: string | number | null;
}

/**
 * `rpID` and the expected origin come from one place each, and `env.ts` refuses
 * to boot if they disagree. A mismatch is unrecoverable: credentials registered
 * against the wrong rpID cannot be migrated, only deleted and re-enrolled.
 */
const rpID = () => env.WEBAUTHN_RP_ID;
const origin = () => env.ADMIN_WEB_ORIGIN;

async function saveChallenge(
  challenge: string,
  kind: 'login' | 'register',
  adminUserId: string | null,
  now = Date.now(),
): Promise<string> {
  const id = makeId('awc');
  await getDb()
    .prepare(
      `INSERT INTO admin_webauthn_challenges (id, challenge, kind, admin_user_id, expires_at)
       VALUES (?, ?, ?, ?, ?)`,
    )
    .run(id, challenge, kind, adminUserId, now + CHALLENGE_TTL_MS);
  return id;
}

/**
 * Take a challenge, single use.
 *
 * The `used_at IS NULL` test and the stamp happen in one statement so two
 * concurrent verifications cannot both consume the same challenge — a replay
 * window that a read-then-write would leave open.
 */
async function consumeChallenge(
  id: string,
  kind: 'login' | 'register',
  now = Date.now(),
): Promise<{ challenge: string; admin_user_id: string | null } | null> {
  const row = await getDb()
    .prepare(
      `UPDATE admin_webauthn_challenges
          SET used_at = ?
        WHERE id = ? AND kind = ? AND used_at IS NULL AND expires_at > ?
        RETURNING challenge, admin_user_id`,
    )
    .get<{ challenge: string; admin_user_id: string | null }>(now, id, kind, now);
  return row ?? null;
}

export async function loginOptions(): Promise<{ challengeId: string; options: unknown }> {
  const options = await generateAuthenticationOptions({
    rpID: rpID(),
    userVerification: 'required',
    // Empty on purpose: discoverable credentials, so no email is needed.
    allowCredentials: [],
  });
  const challengeId = await saveChallenge(options.challenge, 'login', null);
  return { challengeId, options };
}

export interface PasskeyLoginResult {
  adminUserId: string;
}

/**
 * Verify a passkey assertion and return whose it is.
 *
 * Returns null for every failure — unknown credential, bad signature, expired
 * challenge — because the caller must answer with one message either way
 * (section 2.4). Telling a caller that a credential id is unknown would confirm
 * which passkeys exist.
 */
export async function verifyLogin(
  challengeId: string,
  response: AuthenticationResponseJSON,
  now = Date.now(),
): Promise<PasskeyLoginResult | null> {
  const stored = await consumeChallenge(challengeId, 'login', now);
  if (!stored) return null;

  const db = getDb();
  const row = await db
    .prepare(
      `SELECT p.id, p.admin_user_id, p.credential_id, p.public_key, p.sign_count, p.transports
         FROM admin_passkeys p
         JOIN admin_users u ON u.id = p.admin_user_id
        WHERE p.credential_id = ? AND u.removed_at IS NULL`,
    )
    .get<{
      id: string;
      admin_user_id: string;
      credential_id: string;
      public_key: string;
      sign_count: string | number;
      transports: string[] | null;
    }>(response.id);
  if (!row) return null;

  let verification;
  try {
    verification = await verifyAuthenticationResponse({
      response,
      expectedChallenge: stored.challenge,
      expectedOrigin: origin(),
      expectedRPID: rpID(),
      requireUserVerification: true,
      credential: {
        id: row.credential_id,
        publicKey: new Uint8Array(Buffer.from(row.public_key, 'base64url')),
        counter: Number(row.sign_count),
        transports: (row.transports ?? undefined) as never,
      },
    });
  } catch {
    return null;
  }
  if (!verification.verified) return null;

  /**
   * The counter must only ever go up. A lower one means the assertion was
   * cloned or replayed — `verifyAuthenticationResponse` already rejects that
   * when the stored counter is non-zero, and storing the new value is what
   * keeps that check meaningful next time. (Many platform authenticators always
   * report 0, which is why 0 is not treated as suspicious.)
   */
  await db
    .prepare('UPDATE admin_passkeys SET sign_count = ?, last_used_at = ? WHERE id = ?')
    .run(verification.authenticationInfo.newCounter, now, row.id);

  return { adminUserId: row.admin_user_id };
}

export async function registerOptions(
  adminUserId: string,
  email: string,
  name: string,
): Promise<{ challengeId: string; options: unknown }> {
  const existing = await getDb()
    .prepare('SELECT credential_id, transports FROM admin_passkeys WHERE admin_user_id = ?')
    .all<{ credential_id: string; transports: string[] | null }>(adminUserId);

  const options = await generateRegistrationOptions({
    rpName: RP_NAME,
    rpID: rpID(),
    // The id is opaque to the authenticator but must be stable per account, so
    // re-registering replaces rather than duplicates.
    userID: new Uint8Array(Buffer.from(adminUserId, 'utf8')),
    userName: email,
    userDisplayName: name,
    attestationType: 'none',
    authenticatorSelection: {
      residentKey: 'required',
      userVerification: 'required',
    },
    // Stops the same device being enrolled twice and silently shadowing itself.
    excludeCredentials: existing.map((c) => ({
      id: c.credential_id,
      transports: (c.transports ?? undefined) as never,
    })),
  });

  const challengeId = await saveChallenge(options.challenge, 'register', adminUserId);
  return { challengeId, options };
}

export interface NewPasskey {
  id: string;
  name: string;
  createdAt: string;
  lastUsedAt: string | null;
}

export async function verifyRegistration(
  challengeId: string,
  adminUserId: string,
  response: RegistrationResponseJSON,
  name: string,
  now = Date.now(),
): Promise<NewPasskey | null> {
  const stored = await consumeChallenge(challengeId, 'register', now);
  // The challenge must belong to the member who is asking, or one admin could
  // attach a passkey to another's account.
  if (!stored || stored.admin_user_id !== adminUserId) return null;

  let verification;
  try {
    verification = await verifyRegistrationResponse({
      response,
      expectedChallenge: stored.challenge,
      expectedOrigin: origin(),
      expectedRPID: rpID(),
      requireUserVerification: true,
    });
  } catch {
    return null;
  }
  if (!verification.verified || !verification.registrationInfo) return null;

  const { credential } = verification.registrationInfo;
  const id = makeId('apk');
  await getDb()
    .prepare(
      `INSERT INTO admin_passkeys
         (id, admin_user_id, credential_id, public_key, sign_count, transports, name, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      id,
      adminUserId,
      credential.id,
      Buffer.from(credential.publicKey).toString('base64url'),
      credential.counter,
      credential.transports ?? null,
      name,
      now,
    );

  return { id, name, createdAt: new Date(now).toISOString(), lastUsedAt: null };
}
