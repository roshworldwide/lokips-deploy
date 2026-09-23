/// FCM HTTP v1 push helper (Android). Zero new dependencies — an OAuth2
/// access token is minted from a service-account key using node:crypto, then
/// POSTed straight to the v1 REST endpoint via global fetch. Two operating
/// modes, mirroring lib/pushNotify.ts's APNs helper:
///
///   1. **Configured** — FCM_PROJECT_ID, FCM_CLIENT_EMAIL and
///      FCM_PRIVATE_KEY_B64 are all set. sendFcmPush(...) actually sends.
///
///   2. **Unconfigured** — any one is missing. fcmReady() is false and
///      pushTo() in pushNotify.ts skips the Android branch entirely with
///      zero database work, exactly like the existing APNs gate.
///
/// The legacy FCM server-key API was shut down 2024-06-20; HTTP v1 (OAuth2
/// service-account auth) is the only surviving send path, hence the manual
/// JWT signing below rather than a simpler API-key header. No `apn`-style
/// dynamic import or `@ts-expect-error` is used here on purpose: only
/// `node:crypto` (real types, always present) is imported, so this module
/// can never trip the TS2578 "unused @ts-expect-error" build break that a
/// typed optional dependency would.

import { createSign } from 'node:crypto';
import { env } from '../env.js';

export type FcmPushPayload = {
  title: string;
  body: string;
  type: string;
  postId?: string | null;
  conversationId?: string | null;
  actorId?: string | null;
  /** Deep-link target for notifications that point at a screen rather than at
   *  a post or a chat (campaigns — see lib/campaigns.ts). */
  route?: string | null;
  campaignId?: string | null;
  /** Campaign buttons (lib/campaigns.ts), sent as JSON — FCM data values are
   *  strings, so the client parses this one. */
  actions?: Array<{ id: string; label: string; route?: string; dismiss?: boolean }>;
};

/** `messageId` is FCM's `name` (projects/…/messages/…) — the id to quote when
 *  asking Firebase what happened to a message. On failure `status` is the
 *  HTTP status and `detail` FCM's own error message, both for the log only. */
export type FcmSendResult =
  | { ok: true; messageId: string | null }
  | { ok: false; prune: boolean; reason: string; status?: number; detail?: string };

type ServiceAccount = {
  projectId: string;
  clientEmail: string;
  privateKey: string;
};

let warnedDisabled = false;

function serviceAccount(): ServiceAccount | null {
  const { FCM_PROJECT_ID, FCM_CLIENT_EMAIL, FCM_PRIVATE_KEY_B64 } = env;
  if (!FCM_PROJECT_ID || !FCM_CLIENT_EMAIL || !FCM_PRIVATE_KEY_B64) {
    if (!warnedDisabled) {
      warnedDisabled = true;
      console.warn(
        '[fcmPush] FCM_* env vars missing — Android push notifications disabled. Android clients can still register tokens.',
      );
    }
    return null;
  }
  return {
    projectId: FCM_PROJECT_ID,
    clientEmail: FCM_CLIENT_EMAIL,
    // The service-account JSON's `private_key` field, base64-encoded so it
    // survives as a single-line hosting secret (same constraint documented
    // for APNS_KEY_PATH in DEPLOY_FLY.md — a Fly secret holds a value, not a
    // file).
    privateKey: Buffer.from(FCM_PRIVATE_KEY_B64, 'base64').toString('utf8'),
  };
}

/** Whether FCM is configured. Lets pushTo() skip the Android branch (and the
 *  device-token query it would otherwise run) with zero work when it isn't. */
export function fcmReady(): boolean {
  return serviceAccount() !== null;
}

function base64url(input: Buffer | string): string {
  const buf = typeof input === 'string' ? Buffer.from(input) : input;
  return buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

// Cached OAuth2 access token. Tokens live 3600s; refresh with 5 minutes of
// headroom so a slow request never straddles expiry.
let cached: { token: string; exp: number } | null = null;

async function accessToken(): Promise<string | null> {
  const sa = serviceAccount();
  if (!sa) return null;

  const now = Math.floor(Date.now() / 1000);
  if (cached && cached.exp > now + 300) return cached.token;

  const claim = {
    iss: sa.clientEmail,
    scope: 'https://www.googleapis.com/auth/firebase.messaging',
    aud: 'https://oauth2.googleapis.com/token',
    iat: now,
    exp: now + 3600,
  };
  const header = { alg: 'RS256', typ: 'JWT' };
  const signingInput = `${base64url(JSON.stringify(header))}.${base64url(JSON.stringify(claim))}`;
  const signature = createSign('RSA-SHA256').update(signingInput).sign(sa.privateKey);
  const assertion = `${signingInput}.${base64url(signature)}`;

  let res: Response;
  try {
    res = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
        assertion,
      }),
      signal: AbortSignal.timeout(10_000),
    });
  } catch (err) {
    // Always logged: a failed exchange silently fails EVERY Android push.
    console.warn('[fcmPush] token exchange request failed:', err instanceof Error ? err.message : err);
    return null;
  }
  if (!res.ok) {
    console.warn('[fcmPush] token exchange failed:', res.status, await res.text().catch(() => ''));
    return null;
  }
  const body = (await res.json()) as { access_token: string; expires_in: number };
  cached = { token: body.access_token, exp: now + body.expires_in };
  return cached.token;
}

/**
 * Send one data-only, high-priority message to one FCM registration token.
 * Data-only (no `notification` block) so the client's own
 * LokipsFirebaseMessagingService.onMessageReceived always runs — including
 * while backgrounded — which is what lets the app-owned notification channel
 * (and its custom sound) and the deep-link payload reach the user. Adding an
 * `android.notification` block here would flip backgrounded delivery back to
 * SDK-rendering and silently disable the deep link.
 *
 * Never throws — every failure path returns a result instead, so a caller
 * fanning this out over `Promise.allSettled` never sees a rejection.
 */
export async function sendFcmPush(token: string, payload: FcmPushPayload): Promise<FcmSendResult> {
  const sa = serviceAccount();
  if (!sa) return { ok: false, prune: false, reason: 'unconfigured' };

  const accessTok = await accessToken();
  if (!accessTok) return { ok: false, prune: false, reason: 'auth_failed' };

  // Every value must be a string — a stray null/undefined is one of the ways
  // FCM returns INVALID_ARGUMENT for the *message*, which must never be
  // confused with a dead *token* (see the prune classification below).
  const data: Record<string, string> = { title: payload.title, body: payload.body, type: payload.type };
  if (payload.postId) data.postId = payload.postId;
  if (payload.conversationId) data.conversationId = payload.conversationId;
  if (payload.actorId) data.actorId = payload.actorId;
  if (payload.route) data.route = payload.route;
  if (payload.campaignId) data.campaignId = payload.campaignId;
  if (payload.actions?.length) data.actions = JSON.stringify(payload.actions);

  try {
    const res = await fetch(`https://fcm.googleapis.com/v1/projects/${sa.projectId}/messages:send`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessTok}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        message: {
          token,
          data,
          android: { priority: 'high', ttl: '3600s' },
        },
      }),
      signal: AbortSignal.timeout(10_000),
    });
    if (res.ok) {
      const okBody = (await res.json().catch(() => null)) as { name?: string } | null;
      return { ok: true, messageId: okBody?.name ?? null };
    }

    const errBody = (await res.json().catch(() => null)) as {
      error?: { details?: Array<{ errorCode?: string }>; message?: string };
    } | null;
    const errorCode = errBody?.error?.details?.find((d) => d.errorCode)?.errorCode;
    const message = errBody?.error?.message ?? '';
    const fail = (reason: string, prune: boolean): FcmSendResult => ({
      ok: false,
      prune,
      reason,
      status: res.status,
      detail: message || undefined,
    });

    if (errorCode === 'UNREGISTERED') {
      // Uninstall, rotation, or a restore onto a new device. Safe to prune —
      // the FCM equivalent of the APNs 410 prune below.
      return fail('unregistered', true);
    }
    if (errorCode === 'SENDER_ID_MISMATCH') {
      // FCM_PROJECT_ID doesn't match the project the token was minted
      // against — a config mistake, not a dead token. Pruning here would
      // wipe the whole devices table on a single bad deploy.
      console.error('[fcmPush] SENDER_ID_MISMATCH — check FCM_PROJECT_ID against google-services.json');
      return fail('sender_id_mismatch', false);
    }
    if (errorCode === 'INVALID_ARGUMENT') {
      // Returned just as readily for a malformed MESSAGE as for a malformed
      // token. Prune only when the response body actually names the token
      // field; otherwise this is a server-side payload bug and must not
      // delete anything.
      const namesToken = /message\.token|registration token/i.test(message);
      return fail('invalid_argument', namesToken);
    }
    if (res.status === 401) {
      cached = null; // force a fresh token on the next send
      return fail('unauthenticated', false);
    }
    // 403 (other than SENDER_ID_MISMATCH), 429, 5xx — transient or config.
    // Never prune.
    return fail(errorCode ?? String(res.status), false);
  } catch (err) {
    // Surfaced by pushNotify's push.provider_response line; no console here.
    return { ok: false, prune: false, reason: 'network_error', detail: err instanceof Error ? err.message : String(err) };
  }
}
