/**
 * Settings v2 — the account-scoped settings the iOS Settings screen (builds
 * 51+) reads and writes through `/me/settings`. The contract comes from the
 * client (`Features/Settings`, `lokips-settings-schema.json`):
 *
 *   - `values` holds a concrete value for every account key — never `null`
 *     for a toggle or a choice (null would replace the client's default and
 *     read as OFF). Only the time keys are null when unset.
 *   - Booleans are JSON true/false; times are ISO-8601 strings.
 *   - `supported` decides which rows the app draws. A key or feature is
 *     listed ONLY when the server really applies it — a toggle that saved but
 *     changed nothing would be a lie on screen. `UNSUPPORTED` below says why
 *     each of the others is held back.
 *
 * Keys that already have a column keep living in it, so the old Settings
 * screen (`PATCH /users/me`), the web and Android keep agreeing with this one:
 *
 *   privacy.private_account       users.is_private
 *   privacy.search_engines        users.search_visible (and off while private)
 *   messages.who                  users.allow_messages = 0 → "no_one",
 *                                 otherwise users.who_can_message
 *   notifications.push.lokips     users.campaign_push (the campaign opt-out)
 *   notifications.push.likes …    notification_prefs (the v3 engine's prefs)
 *
 * Everything else is `user_settings.values_json`.
 */
import { getDb } from '../db.js';
import { AppError } from './errors.js';
import { env } from '../env.js';
import { identitiesEnabled } from './identities.js';

// ─── Definitions ─────────────────────────────────────────────────────────────

type Def =
  | { kind: 'bool'; def: boolean }
  | { kind: 'choice'; def: string; values: readonly string[] }
  | { kind: 'time' } // ISO string or null
  | { kind: 'manual_until' } // ISO string, "forever" or null
  | { kind: 'days'; def: number[] }
  | { kind: 'hhmm'; def: string }
  | { kind: 'now_time' }; // the client writes "now"; the server stores its own time

const bool = (def: boolean): Def => ({ kind: 'bool', def });
const choice = (def: string, values: readonly string[]): Def => ({ kind: 'choice', def, values });

/** Every account key in the client's schema (52), with its type and default. */
export const DEFS: Record<string, Def> = {
  'security.login_alerts': bool(true),
  'privacy.private_account': bool(false),
  'privacy.activity_status': bool(true),
  'privacy.find_by_email': bool(false),
  'privacy.find_by_phone': bool(false),
  'privacy.search_engines': bool(true),
  'privacy.location_in_posts': bool(false),
  'drops.audience': choice('followers', ['everyone', 'followers', 'close_friends']),
  'drops.replies': choice('everyone', ['everyone', 'following', 'off']),
  'drops.allow_reshare': bool(true),
  'drops.show_ring': bool(true),
  'messages.who': choice('everyone', ['everyone', 'following', 'followers', 'no_one']),
  'messages.media_from_non_followers': bool(false),
  'messages.read_receipts': bool(true),
  'messages.typing_indicator': bool(true),
  'mentions.who': choice('everyone', ['everyone', 'following', 'no_one']),
  'posts.replies': choice('everyone', ['everyone', 'following', 'mentioned']),
  'posts.hide_my_counts': bool(false),
  'ai.train_on_public_posts': bool(false),
  'ai.personalised_feed': bool(true),
  'ai.contacts_sync': bool(false),
  'notifications.amount': choice('standard', ['fewer', 'standard', 'all']),
  'notifications.pause': choice('off', ['off', '1h', '8h', 'tomorrow']),
  'notifications.push.likes': bool(true),
  'notifications.push.replies': bool(true),
  'notifications.push.mentions': bool(true),
  'notifications.push.drop_replies': bool(true),
  'notifications.push.follows': bool(true),
  'notifications.push.follow_requests': bool(true),
  'notifications.push.messages': bool(true),
  'notifications.push.message_requests': bool(true),
  'notifications.push.reactions': bool(true),
  'notifications.push.events': bool(true),
  'notifications.push.lokips': bool(false),
  'notifications.email.weekly': bool(false),
  'notifications.email.news': bool(false),
  'study.schedule_on': bool(false),
  'study.allow_close_friends': bool(true),
  'content.default_feed': choice('for_you', ['for_you', 'following']),
  'content.sensitive': bool(false),
  'content.hide_counts': bool(false),
  'a11y.captions': bool(true),
  'a11y.transcripts': bool(true),
  'a11y.alt_text_reminder': bool(false),
  // extraKeys
  'notifications.paused_until': { kind: 'time' },
  'study.manual_until': { kind: 'manual_until' },
  'study.skip_until': { kind: 'time' },
  'study.days': { kind: 'days', def: [1, 2, 3, 4, 5] },
  'study.from': { kind: 'hhmm', def: '09:00' },
  'study.to': { kind: 'hhmm', def: '17:00' },
  'checkup.completed_at': { kind: 'now_time' },
  'checkup.card_dismissed': bool(false),
};

/**
 * Keys and features the server applies, so the app may draw their rows.
 * Feature names (no key of their own) unlock pages and info rows.
 */
const SUPPORTED_KEYS = [
  'security.login_alerts', // emails on a login from a new device (auth routes)
  'privacy.private_account',
  'privacy.search_engines',
  'drops.audience', // drops visibility
  'drops.replies', // POST /drops/:id/replies
  'drops.allow_reshare', // canReshare
  'drops.show_ring', // dropsRing on the profile
  'messages.who', // lib/messaging.ts
  'messages.media_from_non_followers', // media during a message request
  'messages.read_receipts', // POST /conversations/:id/read
  'messages.typing_indicator', // POST /conversations/:id/activity
  'mentions.who', // drop mentions, and post/reply mention notifications
  'ai.train_on_public_posts', // a consent record; nothing trains on posts
  'notifications.pause', // pushTo
  'notifications.paused_until',
  'notifications.push.likes',
  'notifications.push.replies',
  'notifications.push.mentions',
  'notifications.push.drop_replies',
  'notifications.push.follows',
  'notifications.push.follow_requests',
  'notifications.push.messages',
  'notifications.push.message_requests',
  'notifications.push.reactions',
  'notifications.push.events',
  'notifications.push.lokips', // users.campaign_push
  'a11y.captions', // read by the app's video players
  'checkup.completed_at',
  'checkup.card_dismissed',
  'study.schedule_on', // pushAllowedBySettings holds pushes while study mode is on
  'study.allow_close_friends',
  'study.manual_until',
  'study.skip_until',
  'study.days',
  'study.from',
  'study.to',
] as const;

const SUPPORTED_FEATURES = [
  'study',
  'account_status',
  'checkup',
  'data_export',
  'email_change',
  'follow_requests',
  'plan',
  'report_problem',
  'reports',
  'sessions',
  'two_step',
  'verification',
  'view_as',
  'lists.close_friends',
  'lists.drops_hidden',
  'lists.muted',
  'notifications.push',
  'notifications.email',
  'muted_words.v2',
  'interests.catalog',
] as const;

/**
 * Held back on purpose — each would draw a row that changes nothing yet:
 *   privacy.activity_status, privacy.find_by_*        no presence / contact matching
 *   privacy.location_in_posts, privacy.remove_past_locations   posts carry no location
 *   posts.hide_my_counts, content.*, a11y.transcripts, a11y.alt_text_reminder,
 *   ai.personalised_feed, notifications.amount, notifications.email.*,
 *   ai.contacts_sync / contacts, ai.reset_not_interested   no such data
 *   lists.restricted                                  no "restrict" behaviour defined
 *   identities                                        until GOOGLE_CLIENT_IDS / APPLE_CLIENT_IDS is set
 *   passkeys                                          until PASSKEYS_ENABLED (needs the app's
 *                                                     webcredentials entitlement + AASA)
 *   grievance                                         until GRIEVANCE_OFFICER_* is configured
 */
export function supportedList(): string[] {
  const out: string[] = [...SUPPORTED_KEYS, ...SUPPORTED_FEATURES];
  if (passkeysEnabled()) out.push('passkeys');
  if (identitiesEnabled()) out.push('identities');
  if (grievanceOfficer()) out.push('grievance');
  return out;
}

const SUPPORTED_SET = new Set<string>(SUPPORTED_KEYS);

export function passkeysEnabled(): boolean {
  return env.PASSKEYS_ENABLED;
}

export function grievanceOfficer(): Record<string, unknown> | null {
  if (!env.GRIEVANCE_OFFICER_NAME || !env.GRIEVANCE_OFFICER_EMAIL) return null;
  return {
    name: env.GRIEVANCE_OFFICER_NAME,
    designation: env.GRIEVANCE_OFFICER_DESIGNATION ?? 'Grievance Officer',
    email: env.GRIEVANCE_OFFICER_EMAIL,
    ...(env.GRIEVANCE_OFFICER_ADDRESS ? { address: env.GRIEVANCE_OFFICER_ADDRESS } : {}),
    // IT Rules 2021, rule 3(2): acknowledge within 24 hours, resolve within 15 days.
    acknowledgeHours: 24,
    resolveDays: 15,
  };
}

// ─── Errors in the shape SettingsAPI reads ───────────────────────────────────

/**
 * The settings client reads the reason from `error` first (SettingsAPI.swift).
 * Fastify's default serializer puts the HTTP status text there, so a plain
 * AppError(401, 'reauth_required') would arrive as `error: "Unauthorized"` and
 * sign the person out. Routes for that client answer through
 * `settingsErrorBody`, which puts the code in `error` as well as `code`.
 */
export class SettingsError extends AppError {
  readonly key?: string;
  constructor(status: number, code: string, message: string, key?: string) {
    super(status, code, message);
    this.key = key;
  }
}

export const invalidValue = (key: string, message = 'That value is not allowed.') =>
  new SettingsError(400, 'invalid_value', message, key);
export const notAllowed = (message = 'Not allowed.') => new SettingsError(400, 'not_allowed', message);

export function settingsErrorBody(err: AppError): Record<string, unknown> {
  // A schema failure from lib/validate.ts is a value the client sent wrong.
  const code = err.code === 'BadRequest' ? 'invalid_value' : err.code;
  return {
    statusCode: err.statusCode,
    error: code,
    code,
    message: err.message,
    ...(err instanceof SettingsError && err.key ? { key: err.key } : {}),
    ...(err.details !== undefined ? { details: err.details } : {}),
  };
}

// ─── Reading ─────────────────────────────────────────────────────────────────

type UserCols = {
  is_private: number;
  allow_messages: number;
  who_can_message: string | null;
  search_visible: number | null;
  campaign_push: number | null;
};

type PrefCols = {
  likes: boolean;
  replies: boolean;
  mentions: boolean;
  messages: boolean;
  followers: boolean;
  drops: boolean;
};

/** notification_prefs column ← push key. */
const PREF_COLUMN: Record<string, keyof PrefCols> = {
  'notifications.push.likes': 'likes',
  'notifications.push.replies': 'replies',
  'notifications.push.mentions': 'mentions',
  'notifications.push.messages': 'messages',
  'notifications.push.follows': 'followers',
  'notifications.push.drop_replies': 'drops',
};

async function storedRow(userId: string): Promise<{ values: Record<string, unknown>; timeZone: string | null }> {
  const row = (await getDb()
    .prepare('SELECT values_json, time_zone FROM user_settings WHERE user_id = ?')
    .get(userId)) as { values_json: string; time_zone: string | null } | undefined;
  let values: Record<string, unknown> = {};
  if (row) {
    try {
      const v = JSON.parse(row.values_json);
      if (v && typeof v === 'object' && !Array.isArray(v)) values = v as Record<string, unknown>;
    } catch {
      /* a malformed row reads as defaults */
    }
  }
  return { values, timeZone: row?.time_zone ?? null };
}

export type SettingsValues = Record<string, unknown>;

/** Every account key with its effective value (column, stored or default). */
export async function readValues(userId: string, now = Date.now()): Promise<{ values: SettingsValues; timeZone: string | null }> {
  const db = getDb();
  const { values: stored, timeZone } = await storedRow(userId);
  const u = (await db
    .prepare('SELECT is_private, allow_messages, who_can_message, search_visible, campaign_push FROM users WHERE id = ?')
    .get(userId)) as UserCols | undefined;
  const prefs = (await db
    .prepare('SELECT likes, replies, mentions, messages, followers, drops FROM notification_prefs WHERE user_id = ?')
    .get(userId)) as PrefCols | undefined;

  const out: SettingsValues = {};
  for (const [key, def] of Object.entries(DEFS)) {
    const has = Object.prototype.hasOwnProperty.call(stored, key);
    switch (def.kind) {
      case 'bool':
      case 'choice':
      case 'hhmm':
        out[key] = has ? stored[key] : def.def;
        break;
      case 'days':
        out[key] = has ? stored[key] : [...def.def];
        break;
      case 'time':
      case 'manual_until':
      case 'now_time':
        out[key] = has ? stored[key] : null;
        break;
    }
  }

  if (u) {
    const isPrivate = u.is_private === 1;
    out['privacy.private_account'] = isPrivate;
    // Off while private, whatever is stored (the app draws it off too).
    out['privacy.search_engines'] = !isPrivate && u.search_visible !== 0;
    out['messages.who'] = u.allow_messages === 0 ? 'no_one' : (u.who_can_message ?? 'everyone');
    out['notifications.push.lokips'] = u.campaign_push !== 0;
    // "Everyone" is not offered to a private account; it reads as Followers.
    if (isPrivate && out['drops.audience'] === 'everyone') out['drops.audience'] = 'followers';
  }
  for (const [key, col] of Object.entries(PREF_COLUMN)) {
    if (prefs) out[key] = prefs[col] !== false;
  }

  // A pause that has run out reads as off.
  const until = typeof out['notifications.paused_until'] === 'string' ? Date.parse(out['notifications.paused_until'] as string) : NaN;
  if (!(until > now)) {
    out['notifications.pause'] = 'off';
    out['notifications.paused_until'] = null;
  }
  return { values: out, timeZone };
}

export async function getSetting<T = unknown>(userId: string, key: string): Promise<T> {
  const { values } = await readValues(userId);
  return values[key] as T;
}

/** Several users' value of one json-stored key (default when unset). */
export async function settingForUsers(userIds: string[], key: string): Promise<Map<string, unknown>> {
  const out = new Map<string, unknown>();
  const ids = [...new Set(userIds)];
  if (ids.length === 0) return out;
  const def = DEFS[key];
  const fallback = def && 'def' in def ? def.def : null;
  for (const id of ids) out.set(id, fallback);
  const rows = (await getDb()
    .prepare(`SELECT user_id, values_json FROM user_settings WHERE user_id IN (${ids.map(() => '?').join(',')})`)
    .all(...ids)) as { user_id: string; values_json: string }[];
  for (const r of rows) {
    try {
      const v = JSON.parse(r.values_json) as Record<string, unknown>;
      if (Object.prototype.hasOwnProperty.call(v, key)) out.set(r.user_id, v[key]);
    } catch {
      /* defaults */
    }
  }
  return out;
}

// ─── Writing ─────────────────────────────────────────────────────────────────

const ISO_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,3})?)?(Z|[+-]\d{2}:\d{2})$/;
const HHMM_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

function isoOrNull(key: string, v: unknown): string | null {
  if (v === null) return null;
  if (typeof v === 'string' && ISO_RE.test(v) && !Number.isNaN(Date.parse(v))) return new Date(Date.parse(v)).toISOString();
  throw invalidValue(key);
}

export function validTimeZone(tz: unknown): tz is string {
  if (typeof tz !== 'string' || tz.length === 0 || tz.length > 64) return false;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

/** The wall-clock parts of `instant` in `tz`. */
function zonedParts(instant: number, tz: string) {
  const f = new Intl.DateTimeFormat('en-US', {
    timeZone: tz,
    hourCycle: 'h23',
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    hour: 'numeric',
    minute: 'numeric',
    second: 'numeric',
    weekday: 'short',
  });
  const p: Record<string, string> = {};
  for (const part of f.formatToParts(new Date(instant))) p[part.type] = part.value;
  return {
    year: Number(p.year),
    month: Number(p.month),
    day: Number(p.day),
    hour: Number(p.hour),
    minute: Number(p.minute),
    second: Number(p.second),
    weekday: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].indexOf(p.weekday) + 1,
  };
}

/** UTC instant of a wall-clock time in `tz` (two passes cover DST edges). */
function zonedToUtc(year: number, month: number, day: number, hour: number, minute: number, tz: string): number {
  let guess = Date.UTC(year, month - 1, day, hour, minute);
  for (let i = 0; i < 2; i++) {
    const p = zonedParts(guess, tz);
    const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
    guess += Date.UTC(year, month - 1, day, hour, minute) - asUtc;
  }
  return guess;
}

/** "Until 8:00 tomorrow" in the person's time zone (UTC when unknown). */
export function tomorrowAtEight(now: number, tz: string | null): number {
  const zone = tz && validTimeZone(tz) ? tz : 'UTC';
  const today = zonedParts(now, zone);
  const next = new Date(Date.UTC(today.year, today.month - 1, today.day + 1));
  return zonedToUtc(next.getUTCFullYear(), next.getUTCMonth() + 1, next.getUTCDate(), 8, 0, zone);
}

/**
 * Apply a partial `changes` map. Throws SettingsError (400 invalid_value with
 * the key, or not_allowed) before anything is written.
 */
export async function applyChanges(
  userId: string,
  changes: Record<string, unknown>,
  timeZone: string | undefined,
  now = Date.now(),
): Promise<void> {
  if (timeZone !== undefined && !validTimeZone(timeZone)) throw invalidValue('timeZone', 'Unknown time zone.');
  const db = getDb();
  const { values: stored, timeZone: storedTz } = await storedRow(userId);
  const tz = timeZone ?? storedTz;
  const json: Record<string, unknown> = { ...stored };
  const userSets: Record<string, unknown> = {};
  const prefSets: Partial<Record<keyof PrefCols, boolean>> = {};

  for (const [key, raw] of Object.entries(changes)) {
    const def = DEFS[key];
    if (!def) throw invalidValue(key, 'Unknown setting.');
    if (!SUPPORTED_SET.has(key)) throw notAllowed('This setting is not available.');
    let value: unknown;
    switch (def.kind) {
      case 'bool':
        if (typeof raw !== 'boolean') throw invalidValue(key);
        value = raw;
        break;
      case 'choice':
        if (typeof raw !== 'string' || !def.values.includes(raw)) throw invalidValue(key);
        value = raw;
        break;
      case 'time':
        value = isoOrNull(key, raw);
        break;
      case 'manual_until':
        value = raw === 'forever' ? 'forever' : isoOrNull(key, raw);
        break;
      case 'days': {
        if (!Array.isArray(raw) || raw.length === 0) throw invalidValue(key);
        const days = [...new Set(raw)];
        if (!days.every((d) => Number.isInteger(d) && d >= 1 && d <= 7)) throw invalidValue(key);
        value = (days as number[]).sort((a, b) => a - b);
        break;
      }
      case 'hhmm':
        if (typeof raw !== 'string' || !HHMM_RE.test(raw)) throw invalidValue(key);
        value = raw;
        break;
      case 'now_time':
        // The app says "now"; the server's own clock is the record.
        if (raw === null) value = null;
        else if (raw === 'now' || (typeof raw === 'string' && ISO_RE.test(raw))) value = new Date(now).toISOString();
        else throw invalidValue(key);
        break;
    }

    switch (key) {
      case 'privacy.private_account':
        userSets.is_private = value ? 1 : 0;
        break;
      case 'privacy.search_engines':
        userSets.search_visible = value ? 1 : 0;
        break;
      case 'messages.who':
        if (value === 'no_one') userSets.allow_messages = 0;
        else {
          userSets.allow_messages = 1;
          userSets.who_can_message = value;
        }
        break;
      case 'notifications.push.lokips':
        userSets.campaign_push = value ? 1 : 0;
        break;
      case 'notifications.pause': {
        json[key] = value;
        const until =
          value === '1h' ? now + 3_600_000 : value === '8h' ? now + 8 * 3_600_000 : value === 'tomorrow' ? tomorrowAtEight(now, tz) : null;
        json['notifications.paused_until'] = until === null ? null : new Date(until).toISOString();
        break;
      }
      default:
        if (PREF_COLUMN[key]) prefSets[PREF_COLUMN[key]] = value as boolean;
        else json[key] = value;
    }
  }

  await db.transaction(async () => {
    const userCols = Object.keys(userSets);
    if (userCols.length > 0) {
      const extra = 'search_visible' in userSets ? ', search_visible_changed_at = ?' : '';
      const params: unknown[] = [...userCols.map((c) => userSets[c]), now];
      if (extra) params.push(now);
      await db
        .prepare(`UPDATE users SET ${userCols.map((c) => `${c} = ?`).join(', ')}, updated_at = ?${extra} WHERE id = ?`)
        .run(...params, userId);
    }
    const prefCols = Object.keys(prefSets) as (keyof PrefCols)[];
    if (prefCols.length > 0) {
      await db
        .prepare(
          `INSERT INTO notification_prefs (user_id, ${prefCols.join(', ')}, updated_at)
           VALUES (?, ${prefCols.map(() => '?').join(', ')}, ?)
           ON CONFLICT (user_id) DO UPDATE SET ${prefCols.map((c) => `${c} = EXCLUDED.${c}`).join(', ')}, updated_at = EXCLUDED.updated_at`,
        )
        .run(userId, ...prefCols.map((c) => prefSets[c]), now);
    }
    await db
      .prepare(
        `INSERT INTO user_settings (user_id, values_json, time_zone, updated_at) VALUES (?, ?, ?, ?)
         ON CONFLICT (user_id) DO UPDATE SET values_json = EXCLUDED.values_json,
           time_zone = EXCLUDED.time_zone, updated_at = EXCLUDED.updated_at`,
      )
      .run(userId, JSON.stringify(json), tz, now);
  })();
}

/** Write one json-stored key directly (server-side effects, e.g. contacts removed). */
export async function setStoredValue(userId: string, key: string, value: unknown): Promise<void> {
  const { values, timeZone } = await storedRow(userId);
  values[key] = value;
  await getDb()
    .prepare(
      `INSERT INTO user_settings (user_id, values_json, time_zone, updated_at) VALUES (?, ?, ?, ?)
       ON CONFLICT (user_id) DO UPDATE SET values_json = EXCLUDED.values_json, updated_at = EXCLUDED.updated_at`,
    )
    .run(userId, JSON.stringify(values), timeZone, Date.now());
}

// ─── Push gate ───────────────────────────────────────────────────────────────

/** The push toggle that silences a push `type`, if any. Transactional types have none. */
export function pushSettingFor(type: string): string | null {
  if (/^(tx_|password_|subscription_|payout)/.test(type)) return null;
  if (/like/.test(type)) return 'notifications.push.likes';
  if (type === 'drop_reply' || type === 'drop_replies') return 'notifications.push.drop_replies';
  if (/reply/.test(type)) return 'notifications.push.replies';
  if (/mention/.test(type)) return 'notifications.push.mentions';
  if (type === 'follow_request') return 'notifications.push.follow_requests';
  if (/follow/.test(type)) return 'notifications.push.follows';
  if (type === 'message_request') return 'notifications.push.message_requests';
  if (/message/.test(type)) return 'notifications.push.messages';
  if (/reaction/.test(type)) return 'notifications.push.reactions';
  if (/^drop_event/.test(type)) return 'notifications.push.events';
  if (type === 'campaign' || type === 'automation' || /^reengage_/.test(type)) return 'notifications.push.lokips';
  return null;
}

/**
 * Whether the person's settings let this push through: not while
 * notifications are paused (security and account pushes always go), and not
 * when its toggle is off. Never throws — a settings read failing must not
 * stop a push.
 */
export async function pushAllowedBySettings(userId: string, type: string, now = Date.now(), actorId?: string | null): Promise<boolean> {
  try {
    const key = pushSettingFor(type);
    const transactional = /^(tx_|password_|subscription_|payout)/.test(type);
    if (transactional) return true;
    const { values, timeZone } = await readValues(userId, now);
    if (values['notifications.pause'] !== 'off') return false;
    if (key && values[key] === false) return false;
    if (studyActive(values, timeZone, now)) {
      // Study mode holds everything but security (above) and, if allowed, a close friend's message.
      const closeFriend =
        values['study.allow_close_friends'] !== false &&
        /message/.test(type) &&
        !!actorId &&
        !!(await getDb()
          .prepare(`SELECT 1 AS x FROM user_lists WHERE user_id = ? AND list = 'close_friends' AND member_id = ?`)
          .get(userId, actorId));
      if (!closeFriend) return false;
    }
    return true;
  } catch {
    return true;
  }
}

/** Is study mode on right now: a Start now, or the schedule's hours in the person's time zone. */
export function studyActive(values: SettingsValues, timeZone: string | null, now = Date.now()): boolean {
  const manual = values['study.manual_until'];
  if (manual === 'forever') return true;
  if (typeof manual === 'string' && Date.parse(manual) > now) return true;
  const skip = values['study.skip_until'];
  if (typeof skip === 'string' && Date.parse(skip) > now) return false;
  if (values['study.schedule_on'] !== true) return false;
  const days = Array.isArray(values['study.days']) ? (values['study.days'] as number[]) : [1, 2, 3, 4, 5];
  const from = minutes(values['study.from'], 9 * 60);
  const to = minutes(values['study.to'], 17 * 60);
  const { day, minute } = localClock(now, timeZone);
  if (from === to) return false;
  if (from < to) return days.includes(day) && minute >= from && minute < to;
  // Overnight (To earlier than From): the evening belongs to the day it starts, the small hours to the next.
  const yesterday = day === 1 ? 7 : day - 1;
  return (days.includes(day) && minute >= from) || (days.includes(yesterday) && minute < to);
}

function minutes(v: unknown, fallback: number): number {
  const m = typeof v === 'string' ? /^(\d{2}):(\d{2})$/.exec(v) : null;
  return m ? Number(m[1]) * 60 + Number(m[2]) : fallback;
}

/** ISO weekday (1 Monday to 7) and minutes since midnight in [timeZone] (UTC if unknown). */
function localClock(now: number, timeZone: string | null): { day: number; minute: number } {
  let parts: Intl.DateTimeFormatPart[];
  try {
    parts = new Intl.DateTimeFormat('en-US', { timeZone: timeZone ?? 'UTC', weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(now);
  } catch {
    parts = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(now);
  }
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '';
  const day = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].indexOf(get('weekday')) + 1;
  return { day, minute: Number(get('hour')) * 60 + Number(get('minute')) };
}
