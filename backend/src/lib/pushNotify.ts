/// APNs push helper. Two operating modes:
///
///   1. **Configured** — `APNS_KEY` (or `APNS_KEY_PATH`), `APNS_KEY_ID`, `APNS_TEAM_ID` and
///      `APNS_BUNDLE_ID` are all set in the env. We dynamically import the
///      `apn` package, build a Provider once, and `pushTo(...)` actually
///      sends notifications.
///
///   2. **Unconfigured** — at least one env var is missing. We log a single
///      "push disabled" warning at startup and `pushTo(...)` is a no-op.
///      This is the default for `npm run dev`; everything still works, just
///      without push delivery. Lets contributors who don't have an Apple
///      Developer account work on the rest of the app.
///
/// The package `apn` is loaded via dynamic import so the backend boots even
/// when it isn't installed (e.g., fresh clone where `npm install` hasn't run
/// yet). Failed import → unconfigured mode.

import { getDb } from '../db.js';

type PushPayload = {
  title: string;
  body: string;
  type: string;
  postId?: string | null;
  conversationId?: string | null;
  actorId?: string | null;
};

// Lazily-built provider. `any` because we don't want to ship apn's types as
// a required dev dep when the package itself is optional.
type AnyProvider = {
  send: (note: unknown, token: string) => Promise<{
    sent?: Array<unknown>;
    failed?: Array<{ status?: string; device?: string; response?: { reason?: string } }>;
  }>;
  shutdown?: () => void;
};
let provider: AnyProvider | null = null;
let providerInitTried = false;
let warnedDisabled = false;

async function getProvider(): Promise<AnyProvider | null> {
  if (providerInitTried) return provider;
  providerInitTried = true;

  // node-apn's `key` takes either a path or the PEM itself. Fly has no file
  // to point a path at, so APNS_KEY carries the .p8 contents as a secret and
  // APNS_KEY_PATH stays supported for local development.
  const keyPath = process.env.APNS_KEY || process.env.APNS_KEY_PATH;
  const keyId = process.env.APNS_KEY_ID;
  const teamId = process.env.APNS_TEAM_ID;

  if (!keyPath || !keyId || !teamId) {
    if (!warnedDisabled) {
      warnedDisabled = true;
      console.warn('[pushNotify] APNS_* env vars missing — push notifications disabled. iOS clients can still register tokens.');
    }
    return null;
  }

  try {
    // Dynamic import so a bad/absent install degrades to "push disabled"
    // rather than taking the whole server down at boot.
    const apn = await import('@parse/node-apn');
    provider = new apn.Provider({
      token: { key: keyPath, keyId, teamId },
      production: process.env.APNS_PRODUCTION
        ? process.env.APNS_PRODUCTION === 'true'
        : process.env.NODE_ENV === 'production',
    }) as AnyProvider;
    console.log('[pushNotify] APNs provider initialized.');
    return provider;
  } catch (err) {
    if (!warnedDisabled) {
      warnedDisabled = true;
      console.warn(
        '[pushNotify] Failed to load `apn` package — push notifications disabled.',
        '\n   Install with: cd backend && npm install @parse/node-apn',
        '\n   Cause:', err instanceof Error ? err.message : String(err),
      );
    }
    return null;
  }
}

/// Fire-and-forget push to every registered device for `userId`. Errors are
/// swallowed (logged in DEBUG) — the in-app `notifications` row is the
/// canonical record, and the badge will catch up via polling even if APNs
/// drops a push.
export async function pushTo(userId: string, payload: PushPayload): Promise<void> {
  const prov = await getProvider();
  if (!prov) {
    console.warn(`[pushNotify] skipped ${payload.type} for ${userId}: APNs not configured`);
    return;
  }

  const tokens = (await getDb()
    .prepare('SELECT apns_token FROM devices WHERE user_id = ? AND platform = ?')
    .all(userId, 'ios')) as Array<{ apns_token: string }>;
  if (tokens.length === 0) {
    // The single most common reason a push "doesn't work": the recipient has
    // never opened a build that registered a token, or declined the prompt.
    // Indistinguishable from a delivery failure until it is said out loud.
    console.warn(`[pushNotify] no registered devices for ${userId} (${payload.type})`);
    return;
  }

  // Dynamic import twice would be wasteful; rely on Node's module cache.
  const apn = await import('@parse/node-apn');

  const unread = (
    (await getDb()
      .prepare('SELECT COUNT(*) AS c FROM notifications WHERE user_id = ? AND is_read = 0')
      .get(userId)) as { c: number }
  ).c;

  const topic = process.env.APNS_BUNDLE_ID || 'com.lokips.ios';

  for (const { apns_token } of tokens) {
    const note = new apn.Notification();
    note.alert = { title: payload.title, body: payload.body };
    note.topic = topic;
    note.badge = unread;
    note.payload = {
      type: payload.type,
      postId: payload.postId ?? null,
      conversationId: payload.conversationId ?? null,
      actorId: payload.actorId ?? null,
    };
    // Bundled at LokipsiOS/Resources/Sounds/lokips_notification.caf. iOS falls
    // back to the default tone on any build that predates it, so this is safe
    // to send to every device — an unknown name is not an error.
    note.sound = 'lokips_notification.caf';
    note.pushType = 'alert';

    try {
      const result = await prov.send(note, apns_token);
      if (result?.failed?.length) {
        const f = result.failed[0];
        const reason = f?.response?.reason ?? 'unknown';
        // Apple's reason is the whole diagnosis — BadDeviceToken means the
        // token is for the other APNs environment, TopicDisallowed means the
        // bundle id is wrong. Swallowing it made every failure look identical.
        console.error(
          `[pushNotify] APNs rejected ${payload.type} for ${userId}: ${f?.status ?? '?'} ${reason}`,
        );
        if (f?.status === '410' || reason === 'Unregistered') {
          // 410 Gone / Unregistered = token invalidated by Apple. Prune.
          await getDb().prepare('DELETE FROM devices WHERE apns_token = ?').run(apns_token);
        }
      } else {
        console.log(`[pushNotify] sent ${payload.type} to ${userId}`);
      }
    } catch (err) {
      // Was warn-only outside production, i.e. never where it mattered.
      console.error('[pushNotify] send threw:', err instanceof Error ? err.message : err);
    }
  }
}
