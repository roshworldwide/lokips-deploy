/**
 * `drop_expired` and `drop_event_ended` (event tracking v3, section 7.4).
 *
 * A drop lives 24 hours and an event its chosen hours, but nothing is deleted when time is up -
 * reads just filter on `expires_at` - so there is no moment to hook. This sweep, run every ten
 * minutes, claims whatever has ended since it last ran and emits the events. Claiming is one
 * `UPDATE ... RETURNING`, so two processes sweeping together cannot emit the same event twice.
 *
 * A video that was cut into 59-second windows is several `drops` rows with one `media_url`; it is
 * one drop to the person who posted it, so it is one `drop_expired`, on its first window's id.
 */
import { getDb } from '../db.js';
import { trackServer } from './analytics/track.js';

const BATCH = 500;

export async function sweepDropLifecycle(now = Date.now()): Promise<void> {
  try {
    await sweepDrops(now);
    await sweepEvents(now);
  } catch (err) {
    console.error('[drops] lifecycle sweep failed', err);
  }
}

async function sweepDrops(now: number): Promise<void> {
  const db = getDb();
  const rows = (await db
    .prepare(
      `UPDATE drops SET expiry_tracked = true
        WHERE id IN (SELECT id FROM drops WHERE expires_at < ? AND NOT expiry_tracked ORDER BY expires_at LIMIT ${BATCH})
        RETURNING id, user_id, media_url, start_sec`,
    )
    .all(now)) as { id: string; user_id: string; media_url: string; start_sec: number }[];
  if (rows.length === 0) return;

  const groups = new Map<string, { userId: string; first: { id: string; start: number }; ids: string[] }>();
  for (const r of rows) {
    const key = `${r.user_id}|${r.media_url}`;
    const g = groups.get(key);
    if (!g) groups.set(key, { userId: r.user_id, first: { id: r.id, start: r.start_sec }, ids: [r.id] });
    else {
      g.ids.push(r.id);
      if (r.start_sec < g.first.start) g.first = { id: r.id, start: r.start_sec };
    }
  }
  for (const g of groups.values()) {
    const counts = (await db
      .prepare(
        `SELECT (SELECT COUNT(DISTINCT user_id) FROM drop_views WHERE drop_id = ANY (?::text[])) AS views,
                (SELECT COUNT(DISTINCT user_id) FROM drop_likes WHERE drop_id = ANY (?::text[])) AS likes`,
      )
      .get(g.ids, g.ids)) as { views: number | string; likes: number | string };
    trackServer('drop_expired', g.userId, {
      drop_id: g.first.id,
      view_count: Number(counts.views),
      like_count: Number(counts.likes),
    });
  }
}

async function sweepEvents(now: number): Promise<void> {
  const db = getDb();
  const events = (await db
    .prepare(
      `UPDATE drop_events SET end_tracked = true
        WHERE id IN (SELECT id FROM drop_events WHERE expires_at < ? AND NOT end_tracked ORDER BY expires_at LIMIT 200)
        RETURNING id, user_id, hours`,
    )
    .all(now)) as { id: string; user_id: string; hours: number }[];
  for (const e of events) {
    const c = (await db
      .prepare(
        `SELECT COUNT(DISTINCT user_id || '|' || media_url) AS drops, COUNT(DISTINCT user_id) AS contributors,
                (SELECT COUNT(*) FROM drop_views v JOIN drops d ON d.id = v.drop_id WHERE d.event_id = ?) AS views
           FROM drops WHERE event_id = ?`,
      )
      .get(e.id, e.id)) as { drops: number | string; contributors: number | string; views: number | string };
    trackServer('drop_event_ended', e.user_id, {
      drop_event_id: e.id,
      hours: e.hours,
      drop_count: Number(c.drops),
      contributor_count: Number(c.contributors),
      view_count: Number(c.views),
    });
  }
}
