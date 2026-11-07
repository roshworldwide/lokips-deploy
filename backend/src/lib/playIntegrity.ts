import { createSign } from 'node:crypto';
import { env } from '../env.js';

/**
 * Play Integrity verdicts for `POST /refer/device`.
 *
 * The Android app only *forwards* a Play Integrity token — a forwarded token
 * nobody checks is decoration, and this is the only thing standing between the
 * joining campaign and a phone farm (`android/docs/refer-backend-todo.md`,
 * decision 2). So this module decodes it with Google and decides.
 *
 * **Three verdicts, and the middle one is the important one:**
 *
 *   `passed`      Google says: real device, Play-recognised build of OUR
 *                 package, and the request hash matches the nonce we were
 *                 handed. This account's referrals count.
 *   `failed`      Google answered and said no. The referral does not count.
 *   `unverified`  We could not ask — no service account configured, Google
 *                 unreachable, a malformed reply, anything unexpected.
 *
 * `unverified` **counts** toward a referral (see `lib/refer.ts`). That is a
 * deliberate choice and worth defending: gating on a signal we cannot obtain
 * would mean that with `PLAY_INTEGRITY_SA_JSON` unset — which is how this
 * deploys today — not one person on earth could ever claim the joining gift,
 * and nothing would say why. Every failure path here therefore degrades to
 * `unverified`, so a bug in this file can only ever under-enforce. It can
 * never lock a real user out of a prize they earned.
 *
 * Turn enforcement on by setting `PLAY_INTEGRITY_SA_JSON` (the service
 * account's JSON key, verbatim) and `PLAY_INTEGRITY_PACKAGE`. Nothing else
 * changes: the same accounts start recording `passed`/`failed` instead.
 *
 * No new dependency — a service-account JWT is a sign() and two fetches.
 */
export type IntegrityVerdict = 'passed' | 'failed' | 'unverified';

const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const SCOPE = 'https://www.googleapis.com/auth/playintegrity';
const TIMEOUT_MS = 6_000;

/** Configured at all? Exported so the route can log "not enforcing" exactly once. */
export function integrityConfigured(): boolean {
  return !!env.PLAY_INTEGRITY_SA_JSON && !!env.PLAY_INTEGRITY_PACKAGE;
}

const b64url = (b: Buffer | string): string =>
  Buffer.from(b).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

type ServiceAccount = { client_email: string; private_key: string };

function serviceAccount(): ServiceAccount | null {
  try {
    const sa = JSON.parse(env.PLAY_INTEGRITY_SA_JSON ?? '') as Partial<ServiceAccount>;
    if (!sa.client_email || !sa.private_key) return null;
    // A key pasted into an env var usually arrives with its newlines escaped.
    return { client_email: sa.client_email, private_key: sa.private_key.replace(/\\n/g, '\n') };
  } catch {
    return null;
  }
}

/**
 * Access token for the Play Integrity scope. Cached until shortly before it
 * expires — one sign + round trip per hour, not per sign-in.
 */
let cached: { token: string; expiresAt: number } | null = null;

async function accessToken(): Promise<string | null> {
  const now = Date.now();
  if (cached && cached.expiresAt > now + 60_000) return cached.token;

  const sa = serviceAccount();
  if (!sa) return null;

  const iat = Math.floor(now / 1000);
  const claims = { iss: sa.client_email, scope: SCOPE, aud: TOKEN_URL, iat, exp: iat + 3600 };
  const signingInput = `${b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }))}.${b64url(JSON.stringify(claims))}`;

  let assertion: string;
  try {
    const signer = createSign('RSA-SHA256');
    signer.update(signingInput);
    assertion = `${signingInput}.${b64url(signer.sign(sa.private_key))}`;
  } catch {
    return null; // Unusable private key. Same as not configured.
  }

  const res = await fetch(TOKEN_URL, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion,
    }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!res.ok) return null;
  const body = (await res.json()) as { access_token?: string; expires_in?: number };
  if (!body.access_token) return null;
  cached = { token: body.access_token, expiresAt: now + (body.expires_in ?? 3600) * 1000 };
  return cached.token;
}

type DecodedToken = {
  tokenPayloadExternal?: {
    requestDetails?: { requestPackageName?: string; requestHash?: string };
    appIntegrity?: { appRecognitionVerdict?: string; packageName?: string };
    deviceIntegrity?: { deviceRecognitionVerdict?: string[] };
  };
};

/**
 * Decode [token] and decide. [expectedHash] is the nonce the app said it sent
 * (`androidIdHash`); when it is null the request-hash check is skipped — a
 * token can still prove the device and the app, which is most of the value.
 *
 * Never throws. Anything unexpected is `unverified`.
 */
export async function verifyIntegrityToken(
  token: string | null | undefined,
  expectedHash: string | null,
): Promise<IntegrityVerdict> {
  if (!token || !integrityConfigured()) return 'unverified';
  try {
    const bearer = await accessToken();
    if (!bearer) return 'unverified';

    const pkg = encodeURIComponent(env.PLAY_INTEGRITY_PACKAGE ?? '');
    const res = await fetch(`https://playintegrity.googleapis.com/v1/${pkg}:decodeIntegrityToken`, {
      method: 'POST',
      headers: { authorization: `Bearer ${bearer}`, 'content-type': 'application/json' },
      body: JSON.stringify({ integrity_token: token }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    // 400 is Google rejecting the token itself — that is a real "no". Any
    // other non-2xx is our problem (quota, auth, outage), not the device's.
    if (res.status === 400) return 'failed';
    if (!res.ok) return 'unverified';

    const payload = ((await res.json()) as DecodedToken).tokenPayloadExternal;
    if (!payload) return 'unverified';
    return integrityVerdictOf(payload, env.PLAY_INTEGRITY_PACKAGE ?? '', expectedHash);
  } catch {
    return 'unverified';
  }
}

/**
 * The decision itself, split out from the I/O so it is testable without a
 * Google account (`test/refer.test.ts`).
 *
 * All four conditions must hold, and each is here for its own reason: the
 * device verdict rules out an emulator, `PLAY_RECOGNIZED` rules out a
 * modified APK, the package name rules out someone else's app sending us
 * their own valid tokens, and the request hash rules out replaying a token
 * captured from another handset.
 */
export function integrityVerdictOf(
  payload: NonNullable<DecodedToken['tokenPayloadExternal']>,
  expectedPackage: string,
  expectedHash: string | null,
): IntegrityVerdict {
  const device = payload.deviceIntegrity?.deviceRecognitionVerdict ?? [];
  const app = payload.appIntegrity;
  const pkg = app?.packageName ?? payload.requestDetails?.requestPackageName;
  const hash = payload.requestDetails?.requestHash ?? null;

  const ok =
    device.includes('MEETS_DEVICE_INTEGRITY') &&
    app?.appRecognitionVerdict === 'PLAY_RECOGNIZED' &&
    pkg === expectedPackage &&
    (expectedHash === null || hash === expectedHash);
  return ok ? 'passed' : 'failed';
}
