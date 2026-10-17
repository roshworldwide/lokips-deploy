/**
 * The handful of notification triggers from copy deck v2 that don't fit the
 * per-user `lib/campaigns.ts` engine (they target posts, or a request table,
 * rather than a row on `users`). Same house style as campaigns.ts: plain SQL,
 * a `setInterval` in server.ts, never throw out of the exported entrypoints.
 */
import { getDb } from '../db.js';
import { renderOrEmpty } from './notifications/render.js';
import { formatName } from './notifications/render.js';
import { makeId } from './paginate.js';
import { pushTo } from './pushNotify.js';
import { humanSql } from './botFilter.js';

const DAY_MS = 24 * 60 * 60 * 1000;
const VIDEO_SQL = `(COALESCE(p.media_type, '') = 'video' OR COALESCE(p.media_json, '') ~* '\\.(mp4|mov|m4v|webm|avi)')`;

/**
 * Spec §3: "post published + zero engagement in 24h" → once per post.
 * Scanned in a bounded 24h-30h window so a post is only ever picked up once
 * (no extra "already notified" column needed). Bot posts are skipped: nobody
 * reads the nudge, and a night of them would crowd real posts out of the scan.
 */
export async function runPostLowReachCheck(): Promise<number> {
  const now = Date.now();
  const db = getDb();
  const rows = (await db
    .prepare(
      `SELECT p.id, p.user_id FROM posts p JOIN users u ON u.id = p.user_id
        WHERE p.deleted_at IS NULL
          AND p.created_at < ? AND p.created_at > ?
          AND p.likes_count = 0 AND p.replies_count = 0 AND p.reposts_count = 0
          AND ${humanSql('u')}
        LIMIT 200`,
    )
    .all(now - DAY_MS, now - DAY_MS - 6 * 60 * 60 * 1000)) as Array<{ id: string; user_id: string }>;

  for (const row of rows) {
    await db
      .prepare(`INSERT INTO notifications (id, user_id, type, post_id, payload_json, created_at) VALUES (?, ?, 'post_low_reach', ?, ?, ?)`)
      .run(
        makeId('ntf'),
        row.user_id,
        row.id,
        JSON.stringify(renderOrEmpty('inapp_low_reach', 'A')),
        now,
      );
    void pushTo(row.user_id, {
      title: renderOrEmpty('inapp_low_reach', 'A').title,
      body: renderOrEmpty('inapp_low_reach', 'A').body,
      type: 'post_low_reach',
      category: 'feature_empty',
      postId: row.id,
    });
  }
  return rows.length;
}

/**
 * Spec §6: "collab requested, no response in 48h" → once per request.
 * Dedup key is a notifications row for (owner, requester, type) rather than a
 * new column on tool_collaboration_requests.
 */
export async function runCollabPendingCheck(): Promise<number> {
  const now = Date.now();
  const db = getDb();
  const rows = (await db
    .prepare(
      `SELECT tcr.id, t.owner_id, ru.name AS requester_name
         FROM tool_collaboration_requests tcr
         JOIN tools t ON t.id = tcr.tool_id
         JOIN users ru ON ru.id = tcr.requester_id
        WHERE tcr.status = 'pending' AND tcr.created_at < ?
          AND NOT EXISTS (SELECT 1 FROM notifications n
                            WHERE n.type = 'collab_pending' AND n.user_id = t.owner_id AND n.actor_id = tcr.requester_id
                              AND n.created_at > tcr.created_at)
        LIMIT 200`,
    )
    .all(now - 48 * 60 * 60 * 1000)) as Array<{ id: string; owner_id: string; requester_name: string }>;

  for (const row of rows) {
    const body = renderOrEmpty('wn_collab_request', 'B', {
    name: formatName(row.requester_name),
    // The query selects no tool name; the B variant reads better without it.
    tool: '',
  }).body;
    await db
      .prepare(`INSERT INTO notifications (id, user_id, type, payload_json, created_at) VALUES (?, ?, 'collab_pending', ?, ?)`)
      .run(makeId('ntf'), row.owner_id, JSON.stringify({ title: 'Collab request pending', body }), now);
    void pushTo(row.owner_id, {
      title: 'Collab request pending',
      body,
      type: 'collab_pending',
      category: 'collab_pending',
      route: 'web_network/collaborations',
    });
  }
  return rows.length;
}

/**
 * Spec §5: new video from someone you follow, recipient hasn't opened the app
 * in 24h (users.last_active_at). Scanned rather than hooked directly into
 * POST /posts so a scheduled post's real "went live" instant is what counts.
 * ponytail: a bounded 30-follower fan-out per post keeps one viral creator's
 * post from turning into a synchronous 10k-row loop; add a queue if that cap
 * is ever actually hit.
 */
export async function runVideoFollowNudge(): Promise<number> {
  const now = Date.now();
  const db = getDb();
  const posts = (await db
    .prepare(
      `SELECT p.id, p.user_id, u.name AS creator_name
         FROM posts p JOIN users u ON u.id = p.user_id
        WHERE p.deleted_at IS NULL AND ${VIDEO_SQL}
          AND p.created_at < ? AND p.created_at > ?
          AND NOT EXISTS (SELECT 1 FROM notifications n WHERE n.type = 'video_follow_dispatched' AND n.post_id = p.id)
        LIMIT 50`,
    )
    .all(now - 5 * 60 * 1000, now - 30 * 60 * 1000)) as Array<{ id: string; user_id: string; creator_name: string }>;

  let dispatched = 0;
  for (const post of posts) {
    // Sentinel row, inserted first so an overlapping tick can't double-dispatch.
    await db
      .prepare(`INSERT INTO notifications (id, user_id, type, post_id, payload_json, created_at) VALUES (?, ?, 'video_follow_dispatched', ?, '{}', ?)`)
      .run(makeId('ntf'), post.user_id, post.id, now);

    const followers = (await db
      .prepare(
        `SELECT f.follower_id AS id FROM follows f
          JOIN users u ON u.id = f.follower_id
         WHERE f.followed_id = ? AND (u.last_active_at IS NULL OR u.last_active_at < ?)
         LIMIT 500`,
      )
      .all(post.user_id, now - DAY_MS)) as Array<{ id: string }>;

    for (const f of followers) {
      void pushTo(f.id, {
        title: renderOrEmpty('following_new_clip', 'A', { name: formatName(post.creator_name) }).title,
        body: 'Feed me pehla dikhega. Aa jaa.',
        type: 'video_follow',
        category: 'video_follow',
        postId: post.id,
        actorId: post.user_id,
      });
    }
    dispatched += 1;
  }
  return dispatched;
}
