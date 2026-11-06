import { getDb } from '../db.js';
import { makeId } from './paginate.js';
import { eventBus, type TrackedEvent } from './analytics/track.js';
import { notify } from './notifications/engine.js';
import {
  TRIGGERS,
  conditionsPass,
  delayMs,
  triggerByKey,
  triggersForEvent,
  type Condition,
} from '../admin/automations.js';
import { membersOf } from '../admin/segments.js';

/**
 * The automation matcher, worker and campaign sender — sections 7.6 and 8.3.
 *
 * All three run **in the main backend**, next to `trackServer()`, the event
 * bus and the push sender. The admin API only reads and writes configuration;
 * it has no event stream and no way to send a push, which is the separation
 * section 8.3 asks for and what lets the portal run as a restricted database
 * role.
 *
 * Configuration is re-read from the shared tables every 60 seconds, so turning
 * an automation on in the portal takes effect within a minute without a
 * deploy.
 */

const DAY_MS = 24 * 60 * 60 * 1000;
const CACHE_MS = 60_000;

interface AutomationRow {
  id: string;
  trigger_event: string;
  conditions: Condition[];
  delay_value: number;
  delay_unit: 'minutes' | 'hours' | 'days';
  cancel_if_event: string | null;
  title: string;
  body: string;
  deep_link: string;
  frequency: 'once' | 'every_7_days' | 'every_30_days';
  goal_event: string | null;
  goal_within_hours: number | null;
}

let cache: { at: number; rows: AutomationRow[] } | null = null;

/** Enabled, finished automations. Cached for 60 seconds (section 8.3). */
async function enabledAutomations(now = Date.now()): Promise<AutomationRow[]> {
  if (cache && now - cache.at < CACHE_MS) return cache.rows;
  const rows = await getDb()
    .prepare(
      `SELECT id, trigger_event, conditions, delay_value, delay_unit, cancel_if_event,
              title, body, deep_link, frequency, goal_event, goal_within_hours
         FROM automations
        WHERE enabled = 1 AND trigger_event <> '' AND title <> '' AND body <> ''`,
    )
    .all<Omit<AutomationRow, 'conditions'> & { conditions: unknown }>();
  const parsed = rows.map((r) => ({
    ...r,
    conditions: (typeof r.conditions === 'string'
      ? JSON.parse(r.conditions)
      : (r.conditions ?? [])) as Condition[],
  }));
  cache = { at: now, rows: parsed };
  return parsed;
}

/** Test seam, and used after a config change in the same process. */
export function clearAutomationCache(): void {
  cache = null;
}

/** Quiet hours, read from `notification_rules` (section 7.3). */
async function quietWindow(): Promise<{ start: number; end: number }> {
  const row = await getDb()
    .prepare('SELECT quiet_start, quiet_end FROM notification_rules WHERE id = 1')
    .get<{ quiet_start: number; quiet_end: number }>();
  return { start: row?.quiet_start ?? 0, end: row?.quiet_end ?? 480 };
}

const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

/**
 * Push a due time out of quiet hours, plus up to 20 minutes of jitter
 * (section 8.4 step 4).
 *
 * The jitter matters: without it every run held overnight fires at exactly
 * 08:00, and a few thousand people get a push in the same second.
 *
 * `jitter` is injected rather than taken from `Math.random()` so the behaviour
 * is testable and a run is reproducible.
 */
export function dueAfterQuietHours(
  at: number,
  quiet: { start: number; end: number },
  jitter = Math.random(),
): number {
  const ist = new Date(at + IST_OFFSET_MS);
  const minutes = ist.getUTCHours() * 60 + ist.getUTCMinutes();
  const wraps = quiet.start > quiet.end;
  const inQuiet = wraps
    ? minutes >= quiet.start || minutes < quiet.end
    : minutes >= quiet.start && minutes < quiet.end;
  if (!inQuiet) return at;

  const toEnd = (quiet.end - minutes + 1440) % 1440;
  return at + toEnd * 60_000 + Math.floor(jitter * 20) * 60_000;
}

/**
 * Has this user already had this automation recently enough to skip?
 * Section 8.3 step 2: ever for `once`, within 7 or 30 days otherwise.
 */
async function withinFrequency(a: AutomationRow, userId: string, now: number): Promise<boolean> {
  const since =
    a.frequency === 'once' ? 0 : now - (a.frequency === 'every_7_days' ? 7 : 30) * DAY_MS;
  const row = await getDb()
    .prepare(
      `SELECT 1 AS ok FROM automation_runs
        WHERE automation_id = ? AND user_id = ? AND triggered_at >= ? LIMIT 1`,
    )
    .get<{ ok: number }>(a.id, userId, since);
  return Boolean(row);
}

/**
 * Step 1 of section 8.3: an event arrives, and any enabled automation watching
 * it gets a run scheduled.
 *
 * Never throws — it is called from the event bus, and a trigger that failed
 * must not take down the write path that emitted the event.
 */
export async function matchEvent(e: TrackedEvent, now = Date.now()): Promise<void> {
  if (!e.user_id) return;
  // Section 8.3: skip house and staff accounts. Client events arrive before
  // the flush stamps these flags, so re-check the account rather than trusting
  // the event.
  const flags = await getDb()
    .prepare('SELECT COALESCE(is_bot, 0) AS bot, COALESCE(is_internal, 0) AS internal FROM users WHERE id = ?')
    .get<{ bot: number; internal: number }>(e.user_id);
  if (!flags || flags.bot === 1 || flags.internal === 1) return;

  const watching = triggersForEvent(e.event_name);
  if (watching.length === 0) return;

  const automations = await enabledAutomations(now);
  const quiet = await quietWindow();

  for (const trigger of watching) {
    // A narrower trigger (`first_post`, `dropped_in_event`) only fires when
    // the event's props match.
    if (trigger.match && !trigger.match(e.props)) continue;

    for (const a of automations) {
      if (a.trigger_event !== trigger.key) continue;
      if (await withinFrequency(a, e.user_id, now)) continue;
      // Step 3: conditions are checked now, and again before sending.
      if (!(await conditionsPass(a.conditions, e.user_id, now))) continue;

      const due = dueAfterQuietHours(now + delayMs(a.delay_value, a.delay_unit), quiet);
      await getDb()
        .prepare(
          `INSERT INTO automation_runs
             (id, automation_id, user_id, trigger_event_id, triggered_at, due_at, status)
           VALUES (?, ?, ?, ?, ?, ?, 'waiting')
           -- One run per triggering event: a retried or replayed event must
           -- not schedule the same push twice (section 8.1).
           ON CONFLICT (automation_id, trigger_event_id) DO NOTHING`,
        )
        .run(makeId('arun'), a.id, e.user_id, e.event_id, now, due);
    }
  }
}

/** Did the cancel event happen for this user during the wait? (step 5) */
async function wasCancelled(
  a: AutomationRow,
  userId: string,
  from: number,
  to: number,
): Promise<boolean> {
  if (!a.cancel_if_event) return false;
  const def = triggerByKey(a.cancel_if_event);
  if (!def) return false;

  const rows = await getDb()
    .prepare(
      `SELECT props FROM analytics_events
        WHERE event_name = ? AND user_id = ? AND occurred_at > ? AND occurred_at <= ?
        LIMIT 50`,
    )
    .all<{ props: Record<string, unknown> | string }>(def.event, userId, from, to);

  return rows.some((r) => {
    const props = typeof r.props === 'string' ? JSON.parse(r.props) : (r.props ?? {});
    return def.match ? def.match(props) : true;
  });
}

/**
 * The worker, every minute (section 8.3 step 5).
 *
 * `FOR UPDATE SKIP LOCKED` so several backend instances can run this at once
 * without two of them sending the same run.
 */
export async function runAutomationWorker(now = Date.now(), limit = 200): Promise<number> {
  const db = getDb();
  const due = await db
    .prepare(
      `SELECT r.id, r.automation_id, r.user_id, r.triggered_at
         FROM automation_runs r
        WHERE r.status = 'waiting' AND r.due_at <= ?
        ORDER BY r.due_at
        LIMIT ?
        FOR UPDATE SKIP LOCKED`,
    )
    .all<{ id: string; automation_id: string; user_id: string; triggered_at: string | number }>(
      now,
      limit,
    );
  if (due.length === 0) return 0;

  const automations = await enabledAutomations(now);
  const byId = new Map(automations.map((a) => [a.id, a]));
  let sent = 0;

  for (const run of due) {
    const a = byId.get(run.automation_id);
    if (!a) {
      // Switched off or deleted during the wait. Not an error, and not a send.
      await db
        .prepare(`UPDATE automation_runs SET status = 'skipped' WHERE id = ?`)
        .run(run.id);
      continue;
    }

    const triggeredAt = Number(run.triggered_at);
    if (await wasCancelled(a, run.user_id, triggeredAt, now)) {
      await db.prepare(`UPDATE automation_runs SET status = 'cancelled' WHERE id = ?`).run(run.id);
      continue;
    }
    // Re-checked just before sending: this is what stops an "Add a profile
    // photo" nudge reaching someone who added one during the wait.
    if (!(await conditionsPass(a.conditions, run.user_id, now))) {
      await db.prepare(`UPDATE automation_runs SET status = 'skipped' WHERE id = ?`).run(run.id);
      continue;
    }

    const result = await notify({
      type: 'automation',
      recipientId: run.user_id,
      sourceId: a.id,
      copy: { title: a.title, body: a.body },
      ids: { deepLink: `lokips://${a.deep_link}` },
    });

    if (result.delivered === 'suppressed') {
      // Section 8.3 step 6: held back with the engine's own reason, and NOT
      // retried — same as nudges. Retrying would mean the cap is advisory.
      await db
        .prepare(`UPDATE automation_runs SET status = 'held_back', hold_reason = ? WHERE id = ?`)
        .run(result.reason ?? 'unknown', run.id);
      continue;
    }

    await db
      .prepare(`UPDATE automation_runs SET status = 'sent', notification_id = ? WHERE id = ?`)
      .run(result.notificationId, run.id);
    sent++;
  }

  return sent;
}

/**
 * Step 8: the goal event, within `goal_within_hours` of the send.
 *
 * Attributed to the user's latest *sent* run of that automation, because that
 * is the one the goal could plausibly have been caused by.
 */
export async function recordAutomationGoals(e: TrackedEvent, now = Date.now()): Promise<void> {
  if (!e.user_id) return;
  const db = getDb();
  const automations = await enabledAutomations(now);

  for (const a of automations) {
    if (!a.goal_event || !a.goal_within_hours) continue;
    const def = triggerByKey(a.goal_event);
    if (!def || def.event !== e.event_name) continue;
    if (def.match && !def.match(e.props)) continue;

    await db
      .prepare(
        `UPDATE automation_runs
            SET goal_reached_at = ?
          WHERE id = (
            SELECT id FROM automation_runs
             WHERE automation_id = ? AND user_id = ? AND status = 'sent'
               AND goal_reached_at IS NULL
               AND triggered_at >= ?
             ORDER BY triggered_at DESC
             LIMIT 1
          )`,
      )
      .run(now, a.id, e.user_id, now - a.goal_within_hours * 3_600_000);
  }
}

/**
 * The campaign sender, every minute (section 7.6).
 *
 * Recipients are handed to the engine in batches spread over about ten
 * minutes rather than all at once: a campaign to every user is tens of
 * thousands of pushes, and APNs and FCM both throttle a burst.
 */
export async function runCampaignSender(now = Date.now(), batch = 500): Promise<number> {
  const db = getDb();

  // 1. Scheduled campaigns that are due become `sending`, and their recipient
  //    list is built once, from the segment as it stands at send time.
  const dueRows = await db
    .prepare(
      `SELECT id, segment_id FROM campaigns
        WHERE status = 'scheduled' AND send_at IS NOT NULL AND send_at <= ?`,
    )
    .all<{ id: string; segment_id: string | null }>(now);

  for (const c of dueRows) {
    if (!c.segment_id) continue;
    const members = await membersOf(c.segment_id, now);
    await db.transaction(async () => {
      for (const userId of members) {
        await db
          .prepare(
            `INSERT INTO campaign_recipients (campaign_id, user_id, status)
             VALUES (?, ?, 'queued')
             ON CONFLICT (campaign_id, user_id) DO NOTHING`,
          )
          .run(c.id, userId);
      }
      await db
        .prepare(`UPDATE campaigns SET status = 'sending', audience = ? WHERE id = ?`)
        .run(members.length, c.id);
    })();
  }

  // 2. Hand a batch of queued recipients to the engine.
  const sending = await db
    .prepare(
      `SELECT id, title, body, deep_link FROM campaigns WHERE status = 'sending' ORDER BY send_at`,
    )
    .all<{ id: string; title: string; body: string; deep_link: string | null }>();

  let sent = 0;
  for (const c of sending) {
    const queued = await db
      .prepare(
        `SELECT user_id FROM campaign_recipients
          WHERE campaign_id = ? AND status = 'queued' LIMIT ?`,
      )
      .all<{ user_id: string }>(c.id, batch);

    for (const r of queued) {
      const result = await notify({
        type: 'campaign',
        recipientId: r.user_id,
        sourceId: c.id,
        copy: { title: c.title, body: c.body },
        ids: { deepLink: `lokips://${c.deep_link ?? 'home'}` },
      });
      const suppressed = result.delivered === 'suppressed';
      await db
        .prepare(
          `UPDATE campaign_recipients
              SET status = ?, reason = ?, notification_id = ?
            WHERE campaign_id = ? AND user_id = ?`,
        )
        .run(
          suppressed ? 'suppressed' : 'sent',
          suppressed ? (result.reason ?? 'unknown') : null,
          suppressed ? null : result.notificationId,
          c.id,
          r.user_id,
        );
      if (!suppressed) sent++;
    }

    // 3. Done when nothing is queued. Checked after the batch, so a campaign
    //    whose every recipient was suppressed still finishes rather than
    //    sitting in `sending` forever.
    const left = await db
      .prepare(
        `SELECT COUNT(*) AS n FROM campaign_recipients
          WHERE campaign_id = ? AND status = 'queued'`,
      )
      .get<{ n: string | number }>(c.id);
    if (Number(left?.n ?? 0) === 0) {
      await db
        .prepare(`UPDATE campaigns SET status = 'sent', sent_at = ? WHERE id = ?`)
        .run(now, c.id);
    }
  }

  return sent;
}

/** Wiring, called once at boot alongside `installNotifications()`. */
export function installAutomations(): void {
  const seen = new Set<string>();
  // One listener per distinct event name the triggers and goals care about.
  // `TRIGGERS` is imported statically: this package is ESM ("type": "module"),
  // so a `require()` here would throw "require is not defined" at boot — and
  // tsc would not say a word about it.
  for (const t of TRIGGERS) {
    if (seen.has(t.event)) continue;
    seen.add(t.event);
    eventBus.on(t.event, (e: TrackedEvent) => {
      void matchEvent(e).catch((err) =>
        console.error(`[automations] match ${t.event} failed:`, err),
      );
      void recordAutomationGoals(e).catch((err) =>
        console.error(`[automations] goal ${t.event} failed:`, err),
      );
    });
  }
}
