import { getDb } from '../db.js';

type PushPayload = {
  title: string;
  body: string;
  type: string;
  postId?: string | null;
  conversationId?: string | null;
  actorId?: string | null;
};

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
    console.warn(`[pushNotify] no registered devices for ${userId} (${payload.type})`);
    return;
  }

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
    note.sound = 'lokips_notification.caf';
    note.pushType = 'alert';

    try {
      const result = await prov.send(note, apns_token);
      if (result?.failed?.length) {
        const f = result.failed[0];
        const reason = f?.response?.reason ?? 'unknown';
        console.error(
          `[pushNotify] APNs rejected ${payload.type} for ${userId}: ${f?.status ?? '?'} ${reason}`,
        );
        if (f?.status === '410' || reason === 'Unregistered') {
          await getDb().prepare('DELETE FROM devices WHERE apns_token = ?').run(apns_token);
        }
      } else {
        console.log(`[pushNotify] sent ${payload.type} to ${userId}`);
      }
    } catch (err) {
      console.error('[pushNotify] send threw:', err instanceof Error ? err.message : err);
    }
  }
}
