import { getDb } from '../../db.js';
import { makeId } from '../paginate.js';
import { env } from '../../env.js';
import { trackServer } from '../analytics/track.js';
import { isBlockedEitherWay, isMuted } from '../blocks.js';
import { render, type TemplateKey } from './render.js';
import {
  CAPPED_PER_DAY,
  GROUP_WINDOW_MS,
  NUDGES_PER_DAY,
  QUIET_END_HOUR,
  QUIET_START_HOUR,
  REENGAGE_PER_DAY,
  isCapped,
  ruleFor,
  writesInAppRow,
  type Category,
  type NotifyContext,
  type PrefKey,
} from './rules.js';

/**
 * The notification engine - section 5 of "Lokips - Notifications v3".
 *
 * One entry point, `notify()`, which walks the flow in 5.1 exactly: refuse,
 * render, write the in-app row, gate the push, send, and emit a tracked event
 * at every decision point so `rpt_notifications_daily` can show what happened
 * and why.
 *
 * Two things here are easy to get wrong and are worth reading:
 *
 *   1. **The daily counter is a single statement** (`claimCappedSlot`). Ten
 *      capped events arriving at once must send exactly five, and any
 *      read-then-write would let all ten through.
 *   2. **A failed send gives the slot back.** Otherwise a user with no device
 *      token burns their five a day on pushes nobody could receive, and the
 *      cap silently becomes a cap on *attempts*.
 */

export type SuppressReason =
  | 'daily_cap' | 'nudge_cap' | 'reengage_cap' | 'cooldown' | 'quiet_hours'
  | 'user_pref' | 'muted' | 'blocked' | 'self_action' | 'internal_or_bot'
  | 'object_deleted' | 'no_device_token' | 'duplicate';

export interface NotifyInput extends NotifyContext {
  type: string;
  /** Overrides variant selection; otherwise assigned 50/50 (section 11). */
  variant?: TemplateKey;
  /** Set when the caller already knows the object is gone. */
  objectDeleted?: boolean;
  /**
   * Copy supplied by the caller instead of rendered from the deck.
   *
   * For `campaign` and `automation` only, whose words live on the campaign or
   * automation row rather than in `notification_templates` (admin spec 7.6).
   * Every other type must leave this unset, so that all notification copy
   * stays auditable in one place - which is the whole reason v3 moved it into
   * a deck.
   */
  copy?: { title: string; body: string };
  /**
   * Extra fields for the push itself, not the in-app row: a message push
   * carries its conversation and the signed delivery receipt the iOS
   * notification extension posts back (lib/deliveryReceipt.ts).
   */
  pushExtra?: PushExtra;
  /**
   * The campaign or automation this push came from (spec section 3).
   *
   * Only `campaign` and `automation` have one. Without it the admin can count
   * how many pushes went out but not which campaign sent them, which is the
   * number the campaign screen exists to show.
   */
  sourceId?: string;
}

export interface PushExtra {
  conversationId?: string;
  deliveryReceipt?: { u: string; exp: number; sig: string };
}

export interface NotifyResult {
  notificationId: string;
  category: Category;
  delivered: 'sent' | 'grouped' | 'inapp_only' | 'suppressed';
  reason?: SuppressReason;
}

// ─── IST helpers ─────────────────────────────────────────────────────────────
// The day is the IST calendar day (section 2.2) and quiet hours are IST hours
// (2.4). Doing this with a fixed offset rather than a timezone library because
// Asia/Kolkata has no DST, so +5:30 is exact and has no edge cases.
const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

export function istDate(now = Date.now()): string {
  return new Date(now + IST_OFFSET_MS).toISOString().slice(0, 10);
}
export function istHour(now = Date.now()): number {
  return new Date(now + IST_OFFSET_MS).getUTCHours();
}
function inQuietHours(now = Date.now()): boolean {
  const h = istHour(now);
  return h >= QUIET_START_HOUR && h < QUIET_END_HOUR;
}

// ─── The atomic daily counter (section 5.2) ──────────────────────────────────

/**
 * Claim one of the day's capped slots, or return the limit that refused it.
 *
 * The whole decision is one INSERT ... ON CONFLICT ... WHERE, so concurrent
 * callers serialise on the row rather than racing a read. When it writes no
 * row we read the counters back to say *which* limit was hit, because
 * "daily_cap" and "nudge_cap" mean different things to whoever reads the
 * report.
 */
async function claimCappedSlot(
  userId: string,
  category: Category,
  now: number,
): Promise<{ ok: true } | { ok: false; reason: SuppressReason }> {
  const db = getDb();
  const date = istDate(now);
  const isNudge = category === 'capped_nudge' ? 1 : 0;
  const isReengage = category === 'capped_reengage' ? 1 : 0;

  const claimed = await db
    .prepare(
      `INSERT INTO notification_daily_counters (user_id, ist_date, capped_total, nudges, reengage)
       VALUES (?, ?, 1, ?, ?)
       ON CONFLICT (user_id, ist_date) DO UPDATE
          SET capped_total = notification_daily_counters.capped_total + 1,
              nudges       = notification_daily_counters.nudges   + EXCLUDED.nudges,
              reengage     = notification_daily_counters.reengage + EXCLUDED.reengage
        WHERE notification_daily_counters.capped_total < ?
          AND notification_daily_counters.nudges   + EXCLUDED.nudges   <= ?
          AND notification_daily_counters.reengage + EXCLUDED.reengage <= ?
       RETURNING capped_total`,
    )
    .get(userId, date, isNudge, isReengage, CAPPED_PER_DAY, NUDGES_PER_DAY, REENGAGE_PER_DAY);

  if (claimed) return { ok: true };

  const row = (await db
    .prepare('SELECT capped_total, nudges, reengage FROM notification_daily_counters WHERE user_id = ? AND ist_date = ?')
    .get(userId, date)) as { capped_total: number; nudges: number; reengage: number } | undefined;
  if (!row) return { ok: false, reason: 'daily_cap' };
  if (isNudge && row.nudges >= NUDGES_PER_DAY) return { ok: false, reason: 'nudge_cap' };
  if (isReengage && row.reengage >= REENGAGE_PER_DAY) return { ok: false, reason: 'reengage_cap' };
  return { ok: false, reason: 'daily_cap' };
}

/** Hand a slot back when the send fails, so a dead token costs nothing. */
async function releaseCappedSlot(userId: string, category: Category, now: number): Promise<void> {
  await getDb()
    .prepare(
      `UPDATE notification_daily_counters
          SET capped_total = GREATEST(capped_total - 1, 0),
              nudges       = GREATEST(nudges   - ?, 0),
              reengage     = GREATEST(reengage - ?, 0)
        WHERE user_id = ? AND ist_date = ?`,
    )
    .run(category === 'capped_nudge' ? 1 : 0, category === 'capped_reengage' ? 1 : 0, userId, istDate(now));
}

// ─── Preferences, cooldowns, grouping ────────────────────────────────────────

async function prefAllows(userId: string, pref: PrefKey | undefined): Promise<boolean> {
  // No pref key means the type cannot be switched off (security).
  if (!pref) return true;
  const row = (await getDb()
    .prepare(`SELECT ${pref} AS v FROM notification_prefs WHERE user_id = ?`)
    .get(userId)) as { v: boolean } | undefined;
  // No row = never visited Settings = everything on, which is the column
  // default too.
  return row ? row.v !== false : true;
}

async function cooldownActive(userId: string, key: string, windowMs: number, now: number): Promise<boolean> {
  const row = (await getDb()
    .prepare('SELECT last_sent_at FROM notification_last_sent WHERE user_id = ? AND cooldown_key = ?')
    .get(userId, key)) as { last_sent_at: number } | undefined;
  return !!row && now - row.last_sent_at < windowMs;
}

async function markCooldown(userId: string, key: string, now: number): Promise<void> {
  await getDb()
    .prepare(
      `INSERT INTO notification_last_sent (user_id, cooldown_key, last_sent_at) VALUES (?, ?, ?)
       ON CONFLICT (user_id, cooldown_key) DO UPDATE SET last_sent_at = EXCLUDED.last_sent_at`,
    )
    .run(userId, key, now);
}

/** A nudge step is sent at most once ever (section 2.6). */
async function nudgeAlreadySent(userId: string, type: string): Promise<boolean> {
  const row = await getDb()
    .prepare('SELECT 1 FROM nudge_log WHERE user_id = ? AND nudge_key = ?')
    .get(userId, type);
  return !!row;
}

async function logNudge(userId: string, type: string, now: number): Promise<void> {
  await getDb()
    .prepare('INSERT INTO nudge_log (user_id, nudge_key, sent_at) VALUES (?, ?, ?) ON CONFLICT DO NOTHING')
    .run(userId, type, now);
}

/**
 * The open row for a grouping key, if its window has not closed.
 *
 * Section 2.5: the first event pushes immediately and later events inside the
 * window collapse into one update that replaces it on the phone. Nothing is
 * dropped and nothing is counted.
 */
async function openGroup(
  userId: string,
  groupKey: string,
  windowMs: number,
  now: number,
): Promise<{ id: string; group_count: number } | null> {
  const row = (await getDb()
    .prepare(
      `SELECT id, group_count FROM notifications
        WHERE user_id = ? AND group_key = ? AND created_at > ?
        ORDER BY created_at DESC LIMIT 1`,
    )
    .get(userId, groupKey, now - windowMs)) as { id: string; group_count: number } | undefined;
  return row ?? null;
}

// ─── Variant assignment (section 11) ─────────────────────────────────────────

/**
 * 50/50 until each variant has 500 sends, then 80/20 toward the winner.
 *
 * Deliberately not implemented as a live query against open rates: that would
 * put an aggregate over `analytics_events` on the push path. The split is
 * random here, and the monthly winner review (section 11) is a reporting job
 * that reads `rpt_notifications_daily`.
 */
function pickVariant(type: string): TemplateKey {
  const r = render(type, 'B');
  if (!r || r.variant !== 'B') return 'A';
  return Math.random() < 0.5 ? 'A' : 'B';
}

// ─── Flags ───────────────────────────────────────────────────────────────────

async function isInternalOrBot(userId: string): Promise<{ internal: boolean; bot: boolean }> {
  const row = (await getDb()
    .prepare('SELECT is_internal, is_bot FROM users WHERE id = ?')
    .get(userId)) as { is_internal: number | null; is_bot: number | null } | undefined;
  return { internal: row?.is_internal === 1, bot: row?.is_bot === 1 };
}

function suppress(
  notificationId: string,
  type: string,
  category: Category,
  reason: SuppressReason,
  recipientId: string | null,
  sourceId?: string,
): NotifyResult {
  // Nudge and re-engagement suppressions write no row but still report, so the
  // dashboards can see what the caps refused (section 5.1).
  trackServer('notification_suppressed', recipientId, {
    notification_id: notificationId,
    type,
    category,
    reason,
    ...(sourceId ? { source_id: sourceId } : {}),
  });
  return { notificationId, category, delivered: 'suppressed', reason };
}

// ─── notify() ────────────────────────────────────────────────────────────────

export interface Sender {
  /** Returns how many devices accepted. 0 means no usable token. */
  (args: {
    userId: string;
    title: string;
    body: string;
    type: string;
    deepLink: string;
    variant: TemplateKey;
    groupKey: string | null;
    notificationId: string;
    category: Category;
    extra?: PushExtra;
  }): Promise<number>;
}

/** Swapped in tests, and by the dry run. */
let sendPush: Sender = async () => 0;
export function setPushSender(fn: Sender): void {
  sendPush = fn;
}

/**
 * Decide, record and (maybe) send one notification.
 *
 * Never throws: a notification failing must not fail the action that caused
 * it. Returns what happened so callers and tests can assert on it.
 */
export async function notify(input: NotifyInput): Promise<NotifyResult> {
  const now = Date.now();
  const notificationId = makeId('ntf');
  const rule = ruleFor(input.type);
  if (!rule) {
    console.warn(`[notifications] no rule for type "${input.type}"`);
    return { notificationId, category: 'inapp', delivered: 'suppressed', reason: 'duplicate' };
  }
  const { category } = rule;

  try {
    // ── 1. Refusals, before anything is written ──────────────────────────────
    if (input.actorId && input.actorId === input.recipientId) {
      return suppress(notificationId, input.type, category, 'self_action', input.recipientId, input.sourceId);
    }
    const flags = await isInternalOrBot(input.recipientId);
    if (flags.internal || flags.bot) {
      // Actions BY house accounts still notify real users (section 2.7); it is
      // notifying a bot that is pointless.
      return suppress(notificationId, input.type, category, 'internal_or_bot', input.recipientId, input.sourceId);
    }
    if (input.objectDeleted) {
      return suppress(notificationId, input.type, category, 'object_deleted', input.recipientId, input.sourceId);
    }
    if (input.actorId && (await isBlockedEitherWay(input.recipientId, input.actorId))) {
      return suppress(notificationId, input.type, category, 'blocked', input.recipientId, input.sourceId);
    }
    if (input.actorId && (await isMuted(input.recipientId, input.actorId))) {
      return suppress(notificationId, input.type, category, 'muted', input.recipientId, input.sourceId);
    }

    // ── 2. Variant and copy ──────────────────────────────────────────────────
    const groupKey = rule.groupKey?.(input) ?? null;
    const windowMs = rule.groupWindowMs ?? GROUP_WINDOW_MS;
    const existing =
      category === 'exempt' && groupKey ? await openGroup(input.recipientId, groupKey, windowMs, now) : null;

    const variant: TemplateKey = existing ? 'grouped' : (input.variant ?? pickVariant(input.type));
    const vars = { ...(input.vars ?? {}) };
    if (existing) vars.count = String(existing.group_count + 1);

    const copy = input.copy ?? render(input.type, variant, vars);
    if (!copy) {
      // A notification with no words is a bug, not something to paper over
      // with a default string.
      console.warn(`[notifications] no template for "${input.type}"`);
      return { notificationId, category, delivered: 'suppressed', reason: 'duplicate' };
    }
    const deepLink = rule.deepLink(input);

    // ── 3. The in-app row ────────────────────────────────────────────────────
    const db = getDb();
    if (writesInAppRow(category)) {
      if (existing) {
        // Collapse into the open row rather than adding another line to the
        // list (section 2.3).
        await db
          .prepare(
            `UPDATE notifications
                SET group_count = group_count + 1, title = ?, body = ?, variant = 'grouped', created_at = ?
              WHERE id = ?`,
          )
          .run(copy.title, copy.body, now, existing.id);
      } else {
        await db
          .prepare(
            `INSERT INTO notifications
               (id, user_id, actor_id, type, category, object_type, object_id, group_key,
                group_count, variant, title, body, deep_link, push_status, payload_json, is_read, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?, 'pending', '{}', 0, ?)`,
          )
          .run(
            notificationId,
            input.recipientId,
            // Section 3: an Opinions notification never carries an actor, even
            // when the caller has one to hand.
            input.type === 'topic_opinion' ? null : (input.actorId ?? null),
            input.type,
            category,
            input.objectType ?? null,
            input.objectId ?? null,
            groupKey,
            variant,
            copy.title,
            copy.body,
            deepLink,
            now,
          );
      }
      const actorFlags = input.actorId ? await isInternalOrBot(input.actorId) : { bot: false, internal: false };
      trackServer('notification_created', input.recipientId, {
        notification_id: existing?.id ?? notificationId,
        type: input.type,
        category,
        actor_is_bot: actorFlags.bot,
        ...(input.sourceId ? { source_id: input.sourceId } : {}),
      });
    }

    const rowId = existing?.id ?? notificationId;

    // ── 4. The push gate ─────────────────────────────────────────────────────
    const markSuppressed = async (reason: SuppressReason) => {
      if (writesInAppRow(category)) {
        await db
          .prepare(`UPDATE notifications SET push_status = 'suppressed', suppressed_reason = ? WHERE id = ?`)
          .run(reason, rowId);
      }
      return suppress(rowId, input.type, category, reason, input.recipientId, input.sourceId);
    };

    if (category === 'inapp') {
      await db.prepare(`UPDATE notifications SET push_status = 'inapp_only' WHERE id = ?`).run(rowId);
      return { notificationId: rowId, category, delivered: 'inapp_only' };
    }
    if (!(await prefAllows(input.recipientId, rule.pref))) return markSuppressed('user_pref');

    if (isCapped(category)) {
      // Quiet hours and cooldowns are checked before the counter so a refused
      // push never burns a slot.
      if (inQuietHours(now)) return markSuppressed('quiet_hours');

      const cooldownKey = input.objectId ? `${input.type}:${input.objectId}` : input.type;
      if (rule.cooldownMs && (await cooldownActive(input.recipientId, cooldownKey, rule.cooldownMs, now))) {
        return markSuppressed('cooldown');
      }
      if (category === 'capped_nudge' && (await nudgeAlreadySent(input.recipientId, input.type))) {
        return markSuppressed('duplicate');
      }
      const slot = await claimCappedSlot(input.recipientId, category, now);
      if (!slot.ok) return markSuppressed(slot.reason);
    } else if (rule.cooldownMs) {
      // Exempt types with a cooldown (message_request: one per sender per day).
      const key = input.objectId ? `${input.type}:${input.objectId}` : input.type;
      if (await cooldownActive(input.recipientId, key, rule.cooldownMs, now)) return markSuppressed('cooldown');
    }

    // ── 5. Send ──────────────────────────────────────────────────────────────
    // Dry run (section 14): decide and record everything, but only internal
    // accounts actually receive a push.
    const dryRun = env.NOTIF_V3_DRY_RUN && !flags.internal;
    const accepted = dryRun
      ? 0
      : await sendPush({
          userId: input.recipientId,
          title: copy.title,
          body: copy.body,
          type: input.type,
          deepLink,
          variant,
          groupKey,
          notificationId: rowId,
          category,
          extra: input.pushExtra,
        });

    if (!dryRun && accepted === 0) {
      // A push nobody could receive must not cost a slot.
      if (isCapped(category)) await releaseCappedSlot(input.recipientId, category, now);
      return markSuppressed('no_device_token');
    }

    if (writesInAppRow(category)) {
      await db
        .prepare(`UPDATE notifications SET push_status = ?, push_sent_at = ? WHERE id = ?`)
        .run(existing ? 'updated' : 'sent', now, rowId);
    }
    if (rule.cooldownMs) {
      await markCooldown(input.recipientId, input.objectId ? `${input.type}:${input.objectId}` : input.type, now);
    }
    if (category === 'capped_nudge') await logNudge(input.recipientId, input.type, now);

    trackServer('notification_sent', input.recipientId, {
      notification_id: rowId,
      type: input.type,
      category,
      variant,
      ...(existing ? { grouped_count: existing.group_count + 1 } : {}),
      dry_run: dryRun,
      ...(input.sourceId ? { source_id: input.sourceId } : {}),
    });
    return { notificationId: rowId, category, delivered: existing ? 'grouped' : 'sent' };
  } catch (err) {
    // A notification must never be able to fail the action that caused it.
    console.error(`[notifications] notify(${input.type}) failed:`, err);
    return { notificationId, category, delivered: 'suppressed', reason: 'duplicate' };
  }
}

/** True when the v3 engine owns notifications; false keeps the v2 path. */
export function v3Enabled(): boolean {
  return env.NOTIF_V3 === true;
}
