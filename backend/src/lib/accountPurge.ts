import type { FastifyBaseLogger } from 'fastify';
import { sweepAuthThrottle } from './authThrottle.js';
import { getDb } from '../db.js';
import { daysRemaining, recordStatusChange } from './accountStatus.js';
import { accountDeletedEmail, deletionReminderEmail, emailProvider } from '../providers/email.js';

type DueRow = {
  id: string;
  name: string;
  email: string;
  username: string;
  deletion_scheduled_at: number | null;
};

const OWNED_BY_USER: { table: string; column: string }[] = [
  { table: 'posts', column: 'user_id' },
  { table: 'replies', column: 'user_id' },
  { table: 'post_likes', column: 'user_id' },
  { table: 'post_saves', column: 'user_id' },
  { table: 'post_reposts', column: 'user_id' },
  { table: 'post_shares', column: 'user_id' },
  { table: 'reply_likes', column: 'user_id' },
  { table: 'reply_saves', column: 'user_id' },
  { table: 'reply_reposts', column: 'user_id' },
  { table: 'tools', column: 'user_id' },
  { table: 'tool_likes', column: 'user_id' },
  { table: 'tool_saves', column: 'user_id' },
  { table: 'tool_comments', column: 'user_id' },
  { table: 'messages', column: 'sender_id' },
  { table: 'ad_campaigns', column: 'owner_id' },
  { table: 'user_interests', column: 'user_id' },
  { table: 'innovation_saves', column: 'user_id' },
  { table: 'devices', column: 'user_id' },
];

export async function deleteUserPermanently(userId: string, log?: FastifyBaseLogger): Promise<void> {
  const db = getDb();
  const user = (await db
    .prepare('SELECT id, name, email, username FROM users WHERE id = ?')
    .get(userId)) as DueRow | undefined;
  if (!user) return;

  const present = (await db
    .prepare(
      `SELECT table_name, column_name FROM information_schema.columns
        WHERE table_schema = 'public'`,
    )
    .all()) as { table_name: string; column_name: string }[];
  const known = new Set(present.map((r) => `${r.table_name}.${r.column_name}`));
  const targets = OWNED_BY_USER.filter(({ table, column }) => {
    const ok = known.has(`${table}.${column}`);
    if (!ok) log?.warn({ table, column }, 'purge: no such table/column in this deployment, skipping');
    return ok;
  });

  await db.transaction(async () => {
    for (const { table, column } of targets) {
      await db.prepare(`DELETE FROM ${table} WHERE ${column} = ?`).run(userId);
    }
    await db.prepare('DELETE FROM follows WHERE follower_id = ? OR followed_id = ?').run(userId, userId);
    await db.prepare('DELETE FROM follow_requests WHERE requester_id = ? OR target_id = ?').run(userId, userId);
    await db.prepare('DELETE FROM notifications WHERE user_id = ? OR actor_id = ?').run(userId, userId);
    await db.prepare('DELETE FROM user_blocks WHERE blocker_id = ? OR blocked_id = ?').run(userId, userId);
    await db.prepare('DELETE FROM user_mutes WHERE muter_id = ? OR muted_id = ?').run(userId, userId);

    const now = Date.now();
    await db
      .prepare(
        `UPDATE users
            SET status = 'deleted', deleted_at = ?, name = 'Deleted account', bio = '',
                email = ?, avatar_url = NULL, banner_url = NULL,
                phone = NULL, phone_verified = 0, is_verified = 0,
                deletion_scheduled_at = NULL, updated_at = ?
          WHERE id = ?`,
      )
      .run(now, `deleted+${userId}@deleted.lokips`, now, userId);
  })();

  await recordStatusChange(userId, 'permanently_deleted');
  if (user.email) {
    try {
      const msg = accountDeletedEmail(user.name);
      msg.to = user.email;
      await emailProvider().send(msg);
    } catch (err) {
      log?.error({ err }, 'permanent deletion email failed to send');
    }
  }
  log?.info({ userId }, 'account permanently deleted');
}

export async function processPendingDeletions(log?: FastifyBaseLogger): Promise<number> {
  const due = (await getDb()
    .prepare(
      `SELECT id, name, email, username, deletion_scheduled_at
         FROM users
        WHERE status = 'pending_deletion' AND deletion_scheduled_at IS NOT NULL
          AND deletion_scheduled_at <= ?`,
    )
    .all(Date.now())) as DueRow[];
  for (const user of due) await deleteUserPermanently(user.id, log);
  return due.length;
}

export async function sendDeletionReminders(log?: FastifyBaseLogger): Promise<number> {
  const db = getDb();
  const pending = (await db
    .prepare(
      `SELECT id, name, email, username, deletion_scheduled_at
         FROM users
        WHERE status = 'pending_deletion' AND deletion_scheduled_at IS NOT NULL`,
    )
    .all()) as DueRow[];

  let sent = 0;
  for (const user of pending) {
    const days = daysRemaining(user.deletion_scheduled_at);
    if (days == null) continue;
    const marker = days <= 1 ? 'reminder_1d' : days <= 7 ? 'reminder_7d' : null;
    if (!marker || !user.email) continue;

    const already = await db
      .prepare('SELECT 1 AS ok FROM account_status_history WHERE user_id = ? AND action = ? LIMIT 1')
      .get(user.id, marker);
    if (already) continue;

    try {
      const msg = deletionReminderEmail(user.name, user.deletion_scheduled_at!, Math.max(1, days));
      msg.to = user.email;
      await emailProvider().send(msg);
      await recordStatusChange(user.id, marker);
      sent += 1;
    } catch (err) {
      log?.error({ err, userId: user.id }, 'deletion reminder failed to send');
    }
  }
  return sent;
}

const LIFECYCLE_JOB = 'account_lifecycle';
const LIFECYCLE_LEASE_MS = 50 * 60 * 1000; // timer fires hourly; the lease expires just before the next tick
const INSTANCE_ID = `${process.env.HOSTNAME ?? 'local'}:${process.pid}`;

/**
 * Try to take the cluster-wide lease for a job. Returns true for exactly one
 * caller per lease window, whichever instance asks first; a lease left behind
 * by a crashed instance simply expires. Plain row upsert, so it is independent
 * of which pooled connection runs it (unlike pg advisory locks).
 */
export async function acquireJobLease(name: string, ttlMs: number): Promise<boolean> {
  const now = Date.now();
  const row = await getDb()
    .prepare(
      `INSERT INTO job_leases (name, owner, expires_at, acquired_at)
       VALUES (?, ?, ?, ?)
       ON CONFLICT (name) DO UPDATE
         SET owner = EXCLUDED.owner, expires_at = EXCLUDED.expires_at, acquired_at = EXCLUDED.acquired_at
         WHERE job_leases.expires_at < EXCLUDED.acquired_at
       RETURNING name`,
    )
    .get<{ name: string }>(name, INSTANCE_ID, now + ttlMs, now);
  return Boolean(row);
}

/**
 * Runs the hourly account jobs on exactly one instance. When several API
 * tasks run behind a load balancer each fires this on its own timer; the
 * first to take the lease does the work and the others skip this round.
 * Without this, deletion reminder emails could go out once per instance.
 */
export async function runAccountLifecycleJobs(log?: FastifyBaseLogger): Promise<void> {
  try {
    if (!(await acquireJobLease(LIFECYCLE_JOB, LIFECYCLE_LEASE_MS))) {
      log?.debug('account lifecycle jobs: lease held by another instance, skipping');
      return;
    }
    const purged = await processPendingDeletions(log);
    const reminded = await sendDeletionReminders(log);
    const throttles = await sweepAuthThrottle();
    if (purged || reminded || throttles) log?.info({ purged, reminded, throttles }, 'account lifecycle jobs ran');
  } catch (err) {
    log?.error({ err }, 'account lifecycle jobs failed');
  }
}
