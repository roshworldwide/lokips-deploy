import { getDb } from '../../db.js';
import { notify, istHour, v3Enabled } from './engine.js';

/**
 * Scheduled jobs - sections 6.3, 6.4 and 7 of "Lokips - Notifications v3".
 *
 * Three properties every job here holds to:
 *
 *   1. **Safe to run twice.** Section 7 requires it. Nudges are guarded by
 *      `nudge_log` (once ever, enforced in the engine) and everything else by
 *      a cooldown, so a double tick sends nothing extra.
 *   2. **They only select candidates.** The decision to send - caps, quiet
 *      hours, preferences, blocks - belongs to `notify()`. A job that
 *      second-guessed it would be a second rule table.
 *   3. **They send inside an evening window.** Section 6.3: 19:00-21:00 IST
 *      for most, 19:30-21:30 for Drops and Opinions. Outside it the job is a
 *      no-op, which is also why running it hourly is cheap.
 *
 * Drops jobs (`following_dropped`, `drop_event_activity`, `drop_event_ending`,
 * `drop_event_end`) are absent: Drops has no tables in this backend, so they
 * would select from nothing.
 */

const DAY_MS = 24 * 60 * 60 * 1000;
/** How many users one tick will touch, so a job can never run away. */
const BATCH = 200;

/** Section 6.3's evening window, in IST hours. */
function inEveningWindow(opinionsOrDrops = false): boolean {
  const h = istHour();
  return opinionsOrDrops ? h >= 19 && h < 22 : h >= 19 && h < 21;
}

/**
 * Candidates for a nudge, as a day-bucket query.
 *
 * `extra` adds the "has not done the thing" condition. The nudge series stops
 * as soon as the user does it (section 2.6), which falls out of that condition
 * rather than needing a cancellation pass.
 */
async function candidates(sql: string, params: unknown[]): Promise<string[]> {
  const rows = (await getDb().prepare(sql).all(...params)) as { id: string }[];
  return rows.map((r) => r.id);
}

/** Everyone eligible for any nudge: real, active, not dormant. */
const ACTIVE_USER = `
  u.deleted_at IS NULL
  AND COALESCE(u.status, 'active') = 'active'
  AND COALESCE(u.is_bot, 0) = 0
  AND COALESCE(u.is_internal, 0) = 0`;

/**
 * A user with no session for 3 days gets re-engagement only, never other
 * nudges (section 2.6). `last_active_at` is the signal this backend already
 * maintains.
 */
const NOT_DORMANT = `AND u.last_active_at IS NOT NULL AND u.last_active_at > {now} - ${3 * DAY_MS}`;

function q(sql: string, now: number): string {
  return sql.replace(/\{now\}/g, String(now));
}

/** Signed up N days ago (one day's bucket), used by the "first X" nudges. */
function signedUpDaysAgo(days: number, now: number): string {
  return `u.created_at <= ${now - days * DAY_MS} AND u.created_at > ${now - (days + 1) * DAY_MS}`;
}

// ─── 6.3 nudges (hourly) ─────────────────────────────────────────────────────

export async function runNudgeJobs(): Promise<void> {
  if (!v3Enabled()) return;
  const now = Date.now();

  if (inEveningWindow()) {
    // First post: 2, 5 and 8 days after signup with no post. Stops at day 8.
    for (const [days, type] of [[2, 'nudge_first_post_d2'], [5, 'nudge_first_post_d5'], [8, 'nudge_first_post_d8']] as const) {
      const ids = await candidates(
        q(`SELECT u.id FROM users u
            WHERE ${ACTIVE_USER} ${NOT_DORMANT}
              AND ${signedUpDaysAgo(days, now)}
              AND NOT EXISTS (SELECT 1 FROM posts p WHERE p.user_id = u.id AND p.deleted_at IS NULL)
            LIMIT ${BATCH}`, now),
        [],
      );
      for (const id of ids) await notify({ type, recipientId: id });
    }

    // Comeback: has posted before, and N days since the last one.
    for (const [days, type] of [[5, 'nudge_comeback_post_d5'], [10, 'nudge_comeback_post_d10'], [15, 'nudge_comeback_post_d15']] as const) {
      const ids = await candidates(
        q(`SELECT u.id FROM users u
            WHERE ${ACTIVE_USER} ${NOT_DORMANT}
              AND EXISTS (SELECT 1 FROM posts p WHERE p.user_id = u.id AND p.deleted_at IS NULL)
              AND NOT EXISTS (
                SELECT 1 FROM posts p
                 WHERE p.user_id = u.id AND p.deleted_at IS NULL
                   AND p.created_at > {now} - ${days * DAY_MS})
              AND EXISTS (
                SELECT 1 FROM posts p
                 WHERE p.user_id = u.id AND p.deleted_at IS NULL
                   AND p.created_at > {now} - ${(days + 1) * DAY_MS})
            LIMIT ${BATCH}`, now),
        [],
      );
      for (const id of ids) await notify({ type, recipientId: id });
    }

    // Unread messages for 24 h. Cooldown (72 h) lives on the rule.
    const unread = await candidates(
      q(`SELECT DISTINCT u.id FROM users u
          JOIN conversation_participants cp ON cp.user_id = u.id AND cp.unread_count > 0
          JOIN messages m ON m.conversation_id = cp.conversation_id AND m.sender_id <> u.id
          WHERE ${ACTIVE_USER} ${NOT_DORMANT}
            AND m.created_at < {now} - ${DAY_MS}
          LIMIT ${BATCH}`, now),
      [],
    );
    for (const id of unread) {
      const row = (await getDb()
        .prepare('SELECT COALESCE(SUM(unread_count), 0)::int AS n FROM conversation_participants WHERE user_id = ?')
        .get(id)) as { n: number };
      await notify({ type: 'nudge_unread_messages', recipientId: id, vars: { count: String(row.n) } });
    }
  }

  // Opinions nudges run slightly later (section 6.3).
  if (inEveningWindow(true)) {
    const noOpinion = `NOT EXISTS (SELECT 1 FROM opinions o WHERE o.user_id = u.id)`;
    const d3 = await candidates(
      q(`SELECT u.id FROM users u
          WHERE ${ACTIVE_USER} ${NOT_DORMANT} AND ${signedUpDaysAgo(3, now)} AND ${noOpinion}
          LIMIT ${BATCH}`, now),
      [],
    );
    for (const id of d3) await notify({ type: 'nudge_first_opinion_d3', recipientId: id });

    // d6 names the busiest topic of the last 24 h, and is skipped entirely if
    // none has at least 10 opinions - a nudge pointing at a quiet topic is
    // worse than no nudge.
    const hot = (await getDb()
      .prepare(
        `SELECT t.slug, COUNT(o.id)::int AS n
           FROM ltopics t JOIN opinions o ON o.topic_id = t.id
          WHERE o.created_at > ? GROUP BY t.id, t.slug
          HAVING COUNT(o.id) >= 10 ORDER BY n DESC LIMIT 1`,
      )
      .get(now - DAY_MS)) as { slug: string; n: number } | undefined;
    if (hot) {
      const d6 = await candidates(
        q(`SELECT u.id FROM users u
            WHERE ${ACTIVE_USER} ${NOT_DORMANT} AND ${signedUpDaysAgo(6, now)} AND ${noOpinion}
            LIMIT ${BATCH}`, now),
        [],
      );
      for (const id of d6) {
        await notify({
          type: 'nudge_first_opinion_d6',
          recipientId: id,
          vars: { topic: hot.slug.startsWith('L.') ? hot.slug : `L.${hot.slug}`, count: String(hot.n) },
        });
      }
    }
  }
}

// ─── 6.4 re-engagement (daily 19:30 IST) ─────────────────────────────────────

export async function runReengagementJobs(): Promise<void> {
  if (!v3Enabled()) return;
  const now = Date.now();
  if (istHour() !== 19) return;

  for (const [days, type] of [[3, 'reengage_d3'], [7, 'reengage_d7'], [21, 'reengage_d21'], [60, 'reengage_d60']] as const) {
    const ids = await candidates(
      q(`SELECT u.id FROM users u
          WHERE ${ACTIVE_USER}
            AND u.last_active_at IS NOT NULL
            AND u.last_active_at <= {now} - ${days * DAY_MS}
            AND u.last_active_at >  {now} - ${(days + 1) * DAY_MS}
          LIMIT ${BATCH}`, now),
      [],
    );
    for (const id of ids) await notify({ type, recipientId: id });
  }
}

// ─── 6.2 profile views digest (daily 20:00 IST) ──────────────────────────────

export async function runProfileViewsDigest(): Promise<void> {
  if (!v3Enabled()) return;
  if (istHour() !== 20) return;
  const since = Date.now() - DAY_MS;

  // At least 5 views from other people that day (section 6.2).
  const rows = (await getDb()
    .prepare(
      `SELECT pv.viewed_id AS id, COUNT(*)::int AS n
         FROM profile_views pv
        WHERE pv.ts > ? AND (pv.viewer_id IS NULL OR pv.viewer_id <> pv.viewed_id)
        GROUP BY pv.viewed_id HAVING COUNT(*) >= 5 LIMIT ${BATCH}`,
    )
    .all(since)
    .catch(() => [])) as { id: string; n: number }[];

  for (const r of rows) {
    await notify({ type: 'profile_views_digest', recipientId: r.id, vars: { count: String(r.n) } });
  }
}

// ─── 7 cleanup (daily 03:00 IST) ─────────────────────────────────────────────

export async function runNotificationCleanup(): Promise<void> {
  if (istHour() !== 3) return;
  const db = getDb();
  const now = Date.now();
  // In-app rows older than 90 days, counters older than 7 (section 7).
  await db.prepare('DELETE FROM notifications WHERE created_at < ?').run(now - 90 * DAY_MS);
  await db
    .prepare(`DELETE FROM notification_daily_counters WHERE ist_date < (CURRENT_DATE - INTERVAL '7 days')`)
    .run();
  // Cooldown rows outlive their longest window (24 h) by a wide margin.
  await db.prepare('DELETE FROM notification_last_sent WHERE last_sent_at < ?').run(now - 7 * DAY_MS);
}
