/**
 * Batched push for the four "someone did a thing to your post/profile" event
 * types (spec §3: likes, replies, reposts, follows). The in-app `notifications`
 * row is always written unconditionally by the caller before this runs — this
 * module only decides whether/when a PUSH goes out.
 *
 * Rule (copy deck v2): the first event of a given type for a recipient, on a
 * given day, pushes immediately with per-event copy. Every later event that
 * day — whether it lands inside the same 10-minute window or after the day's
 * push cap is already spent — is folded into a `push_batches` row (keyed by
 * user+type+target) and picked up by the 2-minute flush cron below, which
 * sends ONE push per (user, type, target) with `{count}` copy once the window
 * has been open 10 minutes.
 *
 * ponytail: "first push of the day" is read straight off push_log (has this
 * category logged in the last 24h?) rather than a calendar-day counter — a
 * user active right at a day boundary can get slightly more or fewer than the
 * exact spec count. Good enough for a spam guard.
 */
import { getDb } from '../db.js';
import { renderOrEmpty } from './notifications/render.js';
import { formatCount } from './notifications/render.js';
import { makeId } from './paginate.js';
import { pushTo, type PushCategory } from './pushNotify.js';

export type EngagementType = 'like' | 'reply' | 'repost' | 'follow';

const CATEGORY: Record<EngagementType, PushCategory> = {
  like: 'likes',
  reply: 'replies',
  repost: 'reposts',
  follow: 'follows',
};

const DAY_MS = 24 * 60 * 60 * 1000;
export const BATCH_WINDOW_MS = 10 * 60 * 1000;

type Copy = { title: string; body: string; route?: string; actorId?: string | null; notificationId?: string | null };

/** `targetId` is the post id for like/reply/repost, or a constant ('follow')
 *  for follows — there is no per-post grouping for a new-follower event. */
export async function notifyEngagement(
  userId: string,
  type: EngagementType,
  targetId: string,
  copy: Copy,
): Promise<void> {
  const db = getDb();
  const now = Date.now();
  const category = CATEGORY[type];

  const existing = (await db
    .prepare(`SELECT id FROM push_batches WHERE user_id = ? AND type = ? AND target_id = ? AND flushed_at IS NULL`)
    .get(userId, type, targetId)) as { id: string } | undefined;
  if (existing) {
    await db.prepare(`UPDATE push_batches SET count = count + 1 WHERE id = ?`).run(existing.id);
    return;
  }

  const sentToday = await db
    .prepare(`SELECT 1 FROM push_log WHERE user_id = ? AND category = ? AND created_at > ? LIMIT 1`)
    .get(userId, category, now - DAY_MS);
  if (!sentToday) {
    void pushTo(userId, {
      title: copy.title,
      body: copy.body,
      type,
      category,
      route: copy.route,
      actorId: copy.actorId,
      postId: type === 'follow' ? undefined : targetId,
      notificationId: copy.notificationId,
    });
    return;
  }

  await db
    .prepare(
      `INSERT INTO push_batches (id, user_id, type, target_id, count, window_start, created_at)
       VALUES (?, ?, ?, ?, 1, ?, ?)`,
    )
    .run(makeId('pshb'), userId, type, targetId, now, now);
}

/** Copy for the flushed batch push, per event type. `{count}` substitution
 *  only — no A/B variant for batch copy (campaigns.ts's pickVariant is for
 *  the day-N nudges; this is a simpler, higher-volume path). */
function batchCopy(type: EngagementType, count: number): { title: string; body: string } {
  switch (type) {
    case 'like':
      // Grouped exempt push (section 2.5): one update for the whole window.
    return renderOrEmpty('post_like', 'grouped', { count: formatCount(count) });
    case 'reply':
      return { title: 'More replies waiting', body: `${count} naye replies. Notifications tab khol le.` };
    case 'repost':
      return renderOrEmpty('post_repost', 'grouped', { count: formatCount(count) });
    case 'follow':
      return renderOrEmpty('new_follower', 'grouped', { count: formatCount(count) });
  }
}

/** Cron: flush every open batch window that's been sitting ≥10 minutes.
 *  `setInterval` every 2 minutes from server.ts, house style. */
export async function flushPushBatches(): Promise<number> {
  const db = getDb();
  const now = Date.now();
  const rows = (await db
    .prepare(
      `SELECT id, user_id, type, target_id, count FROM push_batches
        WHERE flushed_at IS NULL AND window_start <= ? LIMIT 500`,
    )
    .all(now - BATCH_WINDOW_MS)) as Array<{ id: string; user_id: string; type: EngagementType; target_id: string; count: number }>;

  for (const row of rows) {
    const { title, body } = batchCopy(row.type, row.count);
    void pushTo(row.user_id, {
      title,
      body,
      type: `${row.type}_batch`,
      category: CATEGORY[row.type],
      postId: row.type === 'follow' ? undefined : row.target_id,
    });
    await db.prepare(`UPDATE push_batches SET flushed_at = ? WHERE id = ?`).run(now, row.id);
  }
  return rows.length;
}
