/// Push helper — fans out to both platforms. Two independent providers:
///
///   1. **APNs (iOS)** — `APNS_KEY` (inline .p8 contents) or `APNS_KEY_PATH`,
///      plus `APNS_KEY_ID`, `APNS_TEAM_ID` and `APNS_BUNDLE_ID` are all set
///      in the env. We dynamically import `@parse/node-apn`, build a Provider
import { render } from './notifications/render.js';
///      once, and send. Fly has no filesystem to point a path at, so the
///      inline `APNS_KEY` is the deployed form.
///
///   2. **FCM (Android)** — `FCM_PROJECT_ID`, `FCM_CLIENT_EMAIL` and
///      `FCM_PRIVATE_KEY_B64` are all set. See ./fcmPush.ts.
///
/// Either can be configured independently of the other — an unconfigured
/// APNs must never suppress Android delivery and vice versa. When BOTH are
/// unconfigured (the default for `npm run dev`), `pushTo(...)` returns before
/// doing any database work. This lets contributors without Apple/Firebase
/// credentials work on the rest of the app.
///
/// `@parse/node-apn` (the maintained fork — plain `apn` has been dead since
/// 2019 and drags in a high-severity jsonwebtoken) is loaded via dynamic
/// import so the backend boots even when node_modules is stale from a fresh
/// clone. Failed import → APNs unconfigured mode. It ships its own
/// index.d.ts, so no `@ts-expect-error` / `@types/*` is needed — if you swap
/// the package again, re-verify `npm run build`.

import { createHash } from 'node:crypto';
import { getDb, outsideTransaction } from '../db.js';
import { fcmReady, sendFcmPush } from './fcmPush.js';
import { makeId } from './paginate.js';
import { istHour } from './istTime.js';
import { pushAllowedBySettings } from './settings.js';

/**
 * One JSON line per push lifecycle event, always on (grep `"evt":"push.` in
 * the server logs). The in-app `notifications` row exists for every event;
 * this is the only record of whether a PUSH was gated, attempted, accepted
 * by the provider, or rejected — and why. Silence here is how "pushes stop
 * after three" went unnoticed. Never carries a raw device token: only
 * [tokenHash] (sha256 prefix), enough to correlate a device across lines.
 */
function pushEvent(evt: string, fields: Record<string, unknown>): void {
  console.log(JSON.stringify({ evt, ts: Date.now(), ...fields }));
}

function tokenHash(token: string): string {
  return createHash('sha256').update(token).digest('hex').slice(0, 12);
}

/** Correlation fields threaded through one pushTo() call. */
type PushCtx = { pushId: string; userId: string; type: string; notificationId: string | null };

export type PushCategory =
  | 'dm'
  | 'likes'
  | 'replies'
  | 'reposts'
  | 'follows'
  | 'feature_empty'
  | 'money'
  | 'reengagement'
  | 'transactional'
  // ponytail: not in the spec's frequency-cap table by name — each gets a
  // simple once/day-ish cooldown below rather than a bespoke rule.
  | 'video_follow'
  | 'profile_digest'
  | 'club_digest'
  | 'collab_pending';

type PushPayload = {
  title: string;
  body: string;
  type: string;
  postId?: string | null;
  conversationId?: string | null;
  actorId?: string | null;
  /** Where a tap should land, for notifications that point at a screen rather
   *  than at a post or a chat (campaigns — see lib/campaigns.ts). */
  route?: string | null;
  campaignId?: string | null;
  /** Campaign buttons (lib/campaigns.ts). Carried so the client can render the
   *  same choices the in-app notification row shows. */
  actions?: Array<{ id: string; label: string; route?: string; dismiss?: boolean }>;
  /** Explicit frequency-cap bucket for call sites where `type` alone is
   *  ambiguous — every campaign send currently shares `type:'campaign'` but
   *  needs different caps (money vs feature-empty vs re-engagement). Falls
   *  back to inferCategory(type) when omitted. */
  category?: PushCategory;
  /** The in-app `notifications.id` this push announces, when the caller has
   *  it — purely for log correlation (notification row ↔ push attempt). */
  notificationId?: string | null;
  /** Message pushes (iOS builds 51+): the signed receipt the notification
   *  service extension posts back as the push lands (lib/deliveryReceipt.ts).
   *  Its presence also sets `aps.mutable-content`, without which iOS never
   *  runs the extension. */
  deliveryReceipt?: { u: string; exp: number; sig: string } | null;
};

// Lazily-built provider. `any` because we don't want to ship apn's types as
// a required dev dep when the package itself is optional.
type AnyProvider = {
  send: (
    note: unknown,
    token: string,
  ) => Promise<{ failed?: Array<{ status?: string; response?: { reason?: string }; error?: Error }> }>;
  shutdown?: () => void;
};
let provider: AnyProvider | null = null;
let providerInitTried = false;
let warnedApnsDisabled = false;

/** The signing key, either inline (`APNS_KEY` — the .p8 contents, what Fly
 *  secrets hold) or a path to it. node-apn accepts either form. */
function apnsKey(): string | undefined {
  return process.env.APNS_KEY || process.env.APNS_KEY_PATH;
}

/** Cheap synchronous check — mirrors getProvider()'s own gate, without
 *  triggering the dynamic import. Lets pushTo() decide whether APNs is in
 *  play at all before doing any async work. */
function apnsConfigured(): boolean {
  return Boolean(apnsKey() && process.env.APNS_KEY_ID && process.env.APNS_TEAM_ID);
}

async function getProvider(): Promise<AnyProvider | null> {
  if (providerInitTried) return provider;
  providerInitTried = true;

  if (!apnsConfigured()) {
    if (!warnedApnsDisabled) {
      warnedApnsDisabled = true;
      console.warn('[pushNotify] APNS_* env vars missing — iOS push disabled. iOS clients can still register tokens.');
    }
    return null;
  }

  try {
    // Dynamic import keeps a missing/stale node_modules from killing boot.
    // The `any` is the price; apn's types would otherwise propagate everywhere.
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const apn: any = await import('@parse/node-apn');
    provider = new apn.Provider({
      token: {
        key: apnsKey() as string,
        keyId: process.env.APNS_KEY_ID as string,
        teamId: process.env.APNS_TEAM_ID as string,
      },
      // APNS_PRODUCTION is the explicit switch (a TestFlight/dev build's
      // tokens are sandbox-only even when the server runs in production);
      // NODE_ENV is only the fallback when it isn't set.
      production: process.env.APNS_PRODUCTION
        ? process.env.APNS_PRODUCTION === 'true'
        : process.env.NODE_ENV === 'production',
    }) as AnyProvider;
    console.log('[pushNotify] APNs provider initialized.');
    return provider;
  } catch (err) {
    if (!warnedApnsDisabled) {
      warnedApnsDisabled = true;
      console.warn(
        '[pushNotify] Failed to load `apn` package — iOS push disabled.',
        '\n   Install with: cd backend && npm install @parse/node-apn',
        '\n   Cause:', err instanceof Error ? err.message : String(err),
      );
    }
    return null;
  }
}

/** Returns how many tokens Apple accepted. */
async function sendApns(
  tokens: string[],
  payload: PushPayload,
  unread: number,
  dead: string[],
  ctx: PushCtx,
): Promise<number> {
  const prov = await getProvider();
  if (!prov) return 0;
  let accepted = 0;

  // Dynamic import twice would be wasteful; rely on Node's module cache.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const apn: any = await import('@parse/node-apn');

  const topic = process.env.APNS_BUNDLE_ID || 'com.lokips.ios';

  await Promise.allSettled(
    tokens.map(async (apns_token) => {
      const note = new apn.Notification();
      note.alert = { title: payload.title, body: payload.body };
      note.topic = topic;
      note.badge = unread;
      note.payload = {
        type: payload.type,
        postId: payload.postId ?? null,
        conversationId: payload.conversationId ?? null,
        actorId: payload.actorId ?? null,
        route: payload.route ?? null,
        campaignId: payload.campaignId ?? null,
        actions: payload.actions ?? null,
        ...(payload.deliveryReceipt ? { deliveryReceipt: payload.deliveryReceipt } : {}),
      };
      if (payload.deliveryReceipt) note.mutableContent = 1;
      // iOS action buttons come from a category the app registers at launch,
      // so the labels above cannot become system buttons — the category gives
      // a static Open / Not interested pair, and the full set renders in-app
      // off the payload.
      if (payload.actions?.length) note.category = 'CAMPAIGN';
      note.sound = 'default';
      note.pushType = 'alert';

      const device = tokenHash(apns_token);
      try {
        const result = await prov.send(note, apns_token);
        const failure = result?.failed?.[0];
        if (failure) {
          // Apple's own reason (BadDeviceToken, TopicDisallowed, ExpiredToken,
          // ...) is the only thing that tells a dead token apart from a bad
          // config, so it is always logged -- silence in production is why
          // the last round of this was invisible.
          const reason = failure.response?.reason ?? failure.error?.message ?? 'no reason given';
          console.warn('[pushNotify] APNs rejected token:', failure.status ?? '?', reason);
          pushEvent('push.provider_response', {
            ...ctx, provider: 'apns', device, ok: false, status: failure.status ?? null, error: reason,
          });
          // 410 Gone = token invalidated by Apple. Prune.
          if (failure.status === '410') dead.push(apns_token);
        } else {
          accepted += 1;
          pushEvent('push.provider_response', { ...ctx, provider: 'apns', device, ok: true });
        }
      } catch (err) {
        const error = err instanceof Error ? err.message : String(err);
        console.warn('[pushNotify] APNs send failed:', error);
        pushEvent('push.provider_response', { ...ctx, provider: 'apns', device, ok: false, error });
      }
    }),
  );
  return accepted;
}

/** Returns how many tokens FCM accepted. */
async function sendFcm(tokens: string[], payload: PushPayload, dead: string[], ctx: PushCtx): Promise<number> {
  let accepted = 0;
  await Promise.allSettled(
    tokens.map(async (token) => {
      const result = await sendFcmPush(token, payload);
      const device = tokenHash(token);
      if (result.ok) {
        accepted += 1;
        pushEvent('push.provider_response', { ...ctx, provider: 'fcm', device, ok: true, messageId: result.messageId });
      } else {
        pushEvent('push.provider_response', {
          ...ctx, provider: 'fcm', device, ok: false, status: result.status ?? null,
          error: result.reason, detail: result.detail ?? null, pruned: result.prune,
        });
        if (result.prune) dead.push(token);
      }
    }),
  );
  return accepted;
}

async function pruneTokens(tokens: string[], ctx: PushCtx): Promise<void> {
  if (tokens.length === 0) return;
  try {
    await getDb().prepare('DELETE FROM devices WHERE apns_token = ANY(?::text[])').run(tokens);
    pushEvent('push.tokens_pruned', { ...ctx, devices: tokens.map(tokenHash) });
  } catch (err) {
    console.warn('[pushNotify] token prune failed:', err instanceof Error ? err.message : err);
  }
}

/** `attempted` = tokens handed to a configured provider; `accepted` = the
 *  provider took the message (FCM 200 / APNs no-failure). 0/0 means the user
 *  has no device on a platform this server can push to. */
type Delivery = { attempted: number; accepted: number };

async function sendToAllDevices(userId: string, payload: PushPayload, ctx: PushCtx): Promise<Delivery> {
  const db = getDb();
  const rows = (await db
    .prepare('SELECT apns_token, platform FROM devices WHERE user_id = ?')
    .all(userId)) as Array<{ apns_token: string; platform: string }>;
  if (rows.length === 0) return { attempted: 0, accepted: 0 };

  const androidTokens = rows.filter((r) => r.platform === 'android').map((r) => r.apns_token);
  const iosTokens = rows.filter((r) => r.platform === 'ios').map((r) => r.apns_token);

  const dead: string[] = [];
  const sends: Promise<number>[] = [];
  let attempted = 0;

  if (androidTokens.length > 0 && fcmReady()) {
    attempted += androidTokens.length;
    sends.push(sendFcm(androidTokens, payload, dead, ctx));
  }
  if (iosTokens.length > 0 && apnsConfigured()) {
    attempted += iosTokens.length;
    const unread = (
      (await db
        .prepare('SELECT COUNT(*) AS c FROM notifications WHERE user_id = ? AND is_read = 0')
        .get(userId)) as { c: number }
    ).c;
    sends.push(sendApns(iosTokens, payload, unread, dead, ctx));
  }
  pushEvent('push.attempted', {
    ...ctx, android: androidTokens.length, ios: iosTokens.length, attempted, fcm: fcmReady(), apns: apnsConfigured(),
  });

  const results = await Promise.allSettled(sends);
  const accepted = results.reduce((n, r) => n + (r.status === 'fulfilled' ? r.value : 0), 0);
  await pruneTokens(dead, ctx);
  return { attempted, accepted };
}

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

/** `type` → frequency-cap bucket for the many call sites that never pass an
 *  explicit `category`. Campaign sends always pass one explicitly (see
 *  lib/campaigns.ts) since they all share `type:'campaign'`. */
function inferCategory(type: string): PushCategory {
  switch (type) {
    case 'message':
    case 'dm_request':
      return 'dm';
    case 'like':
    case 'tool_like':
      return 'likes';
    case 'reply':
    case 'tool_version':
    case 'drop_mention':
      return 'replies';
    case 'repost':
      return 'reposts';
    case 'follow':
    case 'follow_request':
    case 'follow_accepted':
    // Same shape as follow_request/follow_accepted: one person asking to
    // work with you / saying yes. Left unmapped, these fell through to
    // `feature_empty` (1/day shared with every campaign, 72h cooldown per
    // type) — a collab request pushed once every three days.
    case 'collaboration_request':
    case 'collaboration_invite':
    case 'collaboration_accepted':
      return 'follows';
    case 'password_reset_completed':
    case 'subscription_started':
    case 'tool_promoted':
      return 'transactional';
    default:
      // ponytail: unknown/unmapped types fall back to the tightest cap rather
      // than an unlimited one — silent under-notifying beats silent spam.
      return 'feature_empty';
  }
}

type Cap = { maxPerDay?: number; maxPerWeek?: number; cooldownMs?: number };

/** Section "Frequency caps" of the v2 copy deck. `dm` and `transactional` are
 *  handled as full bypasses below and never consult this table. */
const CAPS: Record<Exclude<PushCategory, 'dm' | 'transactional'>, Cap> = {
  likes: { maxPerDay: 3, cooldownMs: 2 * HOUR_MS },
  replies: { maxPerDay: 3, cooldownMs: 2 * HOUR_MS },
  reposts: { maxPerDay: 3, cooldownMs: 2 * HOUR_MS },
  follows: { maxPerDay: 2, cooldownMs: 4 * HOUR_MS },
  feature_empty: { maxPerDay: 1, maxPerWeek: 2, cooldownMs: 72 * HOUR_MS },
  money: { maxPerDay: 2, maxPerWeek: 4, cooldownMs: 24 * HOUR_MS },
  reengagement: { maxPerDay: 1, maxPerWeek: 2, cooldownMs: 72 * HOUR_MS },
  video_follow: { maxPerDay: 1, cooldownMs: 24 * HOUR_MS },
  profile_digest: { maxPerDay: 1, cooldownMs: 24 * HOUR_MS },
  club_digest: { maxPerDay: 1, cooldownMs: 20 * HOUR_MS },
  collab_pending: { cooldownMs: 48 * HOUR_MS },
};

/** Notification `type`s that count toward the "3+ unopened in a row" nudge —
 *  the categories a person is actually expected to open, not transactional
 *  confirmations or campaign copy they may have already acted on elsewhere. */
const UNOPENED_CHECK_TYPES = ['message', 'like', 'reply', 'repost', 'follow'];

/**
 * The delivery-layer gate: quiet hours, per-category caps/cooldowns, the
 * app-mute/internal-account switches, and the 5/day capped-push limit. Returns
 * false to mean "do not call the push providers at all" — the in-app
 * `notifications` row (written by every call site before it calls pushTo) is
 * unconditional and unaffected either way.
 *
 * ponytail: day/week windows are rolling (`now - N*DAY_MS`), not IST calendar
 * days — simpler than tracking a calendar boundary and close enough for a
 * spam guard; switch to istHour-based day boundaries if exact "resets at
 * midnight IST" semantics are ever required.
 */
/** The category, or the name of the rule that blocked the push (for the log). */
type Gate = { category: PushCategory; blocked: string | null };

/** Non-DM daily hard cap (spec). Counted over `push_log` rows that were
 *  actually accepted by a provider — see pushTo(). */
/**
 * Notifications v3, section 2.2. Five capped pushes per IST day, of which
 * nudges may take at most 2 and re-engagement at most 1 - so reminders can
 * never crowd out activity about the user's own content and people.
 *
 * Config values rather than literals because the spec says so, and because
 * these are the numbers most likely to be tuned after the first week of real
 * data.
 */
const CAPPED_PER_DAY = 5;
export const NUDGES_PER_DAY = 2;
export const REENGAGE_PER_DAY = 1;

/**
 * Quiet hours moved from 22:00-08:00 to 00:00-08:00 (section 2.4). Drops and
 * Opinions are busiest between 9 PM and midnight, so the old window silenced
 * the app exactly when it was most alive.
 */
const QUIET_START_HOUR = 0;
const QUIET_END_HOUR = 8;

async function gate(userId: string, payload: PushPayload, now: number): Promise<Gate> {
  const category = payload.category ?? inferCategory(payload.type);
  const db = getDb();
  const blocked = (reason: string): Gate => ({ category, blocked: reason });

  const user = (await db.prepare('SELECT is_internal, push_muted, is_bot FROM users WHERE id = ?').get(userId)) as
    | { is_internal: number | boolean; push_muted: number | boolean; is_bot?: number | boolean }
    | undefined;
  if (!user) return blocked('no_user');
  if (user.is_internal) return blocked('internal_account');
  // Bots have no devices; the in-app row still lands like anyone else's.
  if (user.is_bot) return blocked('bot_account');
  if (user.push_muted) return blocked('push_muted');

  if (category === 'transactional') return { category, blocked: null }; // bypasses everything else

  if (category !== 'dm') {
    const hour = istHour(now);
    // Exempt and transactional pushes ignore quiet hours entirely (2.4).
    if (hour >= QUIET_START_HOUR && hour < QUIET_END_HOUR) return blocked('quiet_hours');

    // The notification-tuning nudge is bookkeeping about pushes, not one of the
    // day's pushes: counting it here silently turned the daily cap into
    // 3/day for anyone who hadn't opened the app yet.
    const hardCapRow = (await db
      .prepare(
        `SELECT COUNT(*)::int AS c FROM push_log
          WHERE user_id = ? AND category NOT IN ('dm', 'unopened_nudge') AND created_at > ?`,
      )
      .get(userId, now - DAY_MS)) as { c: number };
    if (hardCapRow.c >= CAPPED_PER_DAY) return blocked('daily_cap');

    const cap = CAPS[category];
    if (cap.cooldownMs) {
      const last = (await db
        .prepare(`SELECT 1 FROM push_log WHERE user_id = ? AND type = ? AND created_at > ? LIMIT 1`)
        .get(userId, payload.type, now - cap.cooldownMs)) as unknown;
      if (last) return blocked(`cooldown_${cap.cooldownMs / HOUR_MS}h`);
    }
    if (cap.maxPerDay !== undefined) {
      const c = (await db
        .prepare(`SELECT COUNT(*)::int AS c FROM push_log WHERE user_id = ? AND category = ? AND created_at > ?`)
        .get(userId, category, now - DAY_MS)) as { c: number };
      if (c.c >= cap.maxPerDay) return blocked(`max_${cap.maxPerDay}_per_day`);
    }
    if (cap.maxPerWeek !== undefined) {
      const c = (await db
        .prepare(`SELECT COUNT(*)::int AS c FROM push_log WHERE user_id = ? AND category = ? AND created_at > ?`)
        .get(userId, category, now - 7 * DAY_MS)) as { c: number };
      if (c.c >= cap.maxPerWeek) return blocked(`max_${cap.maxPerWeek}_per_week`);
    }
  }

  return { category, blocked: null };
}

/** "3+ unopened in a row" (spec §11) — a one-time-per-cooldown nudge, checked
 *  after any successful send. Cheap and best-effort: failures here must never
 *  affect the push that triggered the check. */
async function maybeNudgeAboutMuting(userId: string, now: number): Promise<void> {
  try {
    const db = getDb();
    const already = await db
      .prepare(`SELECT 1 FROM push_log WHERE user_id = ? AND category = 'unopened_nudge' AND created_at > ?`)
      .get(userId, now - 30 * DAY_MS);
    if (already) return;

    // "Unopened in a row" presumes pushes went out. Most engagement rows are
    // never pushed (batched/capped), so three unread rows alone proved
    // nothing — the nudge fired right after a user's FIRST push. Require
    // three pushes in these categories in the last week as well.
    const sent = (await db
      .prepare(
        `SELECT COUNT(*)::int AS c FROM push_log
          WHERE user_id = ? AND category IN ('dm', 'likes', 'replies', 'reposts', 'follows') AND created_at > ?`,
      )
      .get(userId, now - 7 * DAY_MS)) as { c: number };
    if (sent.c < 3) return;

    const rows = (await db
      .prepare(
        `SELECT is_read FROM notifications
          WHERE user_id = ? AND type = ANY(?::text[])
          ORDER BY created_at DESC LIMIT 3`,
      )
      .all(userId, UNOPENED_CHECK_TYPES)) as Array<{ is_read: number | boolean }>;
    if (rows.length < 3 || rows.some((r) => r.is_read)) return;

    // Notifications v3 (section 6.6): this is `inapp_notifications_tune`, and
    // in-app types are NEVER pushed. Pushing a notification to say someone is
    // ignoring notifications was always the wrong instrument; under v3 it
    // becomes a row in the in-app list that they see when they next look.
    //
    // The v2 push (English title with an emoji, Hinglish body) is deleted
    // outright rather than kept as a fallback, per the spec's first task.
    // Writing the in-app row belongs to the v3 engine; until that lands this
    // check records the signal and sends nothing.
    const tune = render('inapp_notifications_tune', 'A');
    if (!tune) return;
    await db
      .prepare(`INSERT INTO push_log (id, user_id, type, category, created_at) VALUES (?, ?, ?, ?, ?)`)
      .run(makeId('pshl'), userId, 'notif_nudge', 'unopened_nudge', now);
  } catch (err) {
    console.warn('[pushNotify] nudge check failed:', err instanceof Error ? err.message : err);
  }
}

/// Fire-and-forget push to every registered device for `userId`, on whichever
/// platform(s) that device is on. Errors are swallowed (logged in DEBUG) —
/// the in-app `notifications` row is the canonical record, and the badge
/// will catch up via polling even if a push provider drops one.
///
/// Runs detached from any open db.transaction() (see outsideTransaction in
/// ../db.ts): a caller like messages.routes.ts starts this with a bare
/// `void pushTo(...)` from inside a transaction body. Without detaching, its
/// queries would be issued on that transaction's client — including, after
/// the transaction commits and the client is released back to the pool, the
/// token-prune DELETE, landing on a connection that may already be leased to
/// an unrelated request.
///
/// Never rejects: every internal error is caught here, so a bare
/// `void pushTo(...)` can never become an unhandled rejection (which is
/// merely logged by server.ts's process-level handler in the running
/// server, but fails `vitest run` outright).
export async function pushTo(userId: string, payload: PushPayload): Promise<void> {
  // Independent gates: an unconfigured APNs can never suppress Android
  // delivery, and vice versa. Only when BOTH are unconfigured do we skip
  // all database work.
  if (!fcmReady() && !apnsConfigured()) return;

  const ctx: PushCtx = {
    pushId: makeId('pshl'),
    userId,
    type: payload.type,
    notificationId: payload.notificationId ?? null,
  };
  try {
    await outsideTransaction(async () => {
      const now = Date.now();
      const { category, blocked } = await gate(userId, payload, now);
      if (blocked) {
        pushEvent('push.gated', { ...ctx, category, reason: blocked });
        return;
      }
      // Settings v2: a pause, or this kind of push switched off. Security and
      // account pushes (transactional) always go.
      if (category !== 'transactional' && !(await pushAllowedBySettings(userId, payload.type, now, payload.actorId))) {
        pushEvent('push.gated', { ...ctx, category, reason: 'user_settings' });
        return;
      }

      const d = await sendToAllDevices(userId, payload, ctx);
      if (d.accepted === 0) {
        // Nothing reached a provider, so nothing is recorded: push_log is
        // "one row per push actually sent" (migration 040) and every cap,
        // cooldown and the engagement batcher count its rows. Logging a
        // failed or device-less attempt here burned the day's budget on
        // pushes no phone ever saw.
        pushEvent('push.failed', { ...ctx, category, reason: d.attempted === 0 ? 'no_devices' : 'provider_rejected' });
        return;
      }

      await getDb()
        .prepare(`INSERT INTO push_log (id, user_id, type, category, created_at) VALUES (?, ?, ?, ?, ?)`)
        .run(ctx.pushId, userId, payload.type, category, now);
      pushEvent('push.sent', { ...ctx, category, accepted: d.accepted, attempted: d.attempted });

      if (category !== 'transactional') void maybeNudgeAboutMuting(userId, now);
    });
  } catch (err) {
    const error = err instanceof Error ? err.message : String(err);
    console.warn('[pushNotify] pushTo failed:', error);
    pushEvent('push.error', { ...ctx, error });
  }
}
