import type { FastifyBaseLogger } from 'fastify';
import { sweepAuthThrottle } from './authThrottle.js';
import { getDb } from '../db.js';
import { daysRemaining, recordStatusChange } from './accountStatus.js';
import { accountDeletedEmail, deletionReminderEmail, emailProvider } from '../providers/email.js';

/**
 * Permanent deletion after the grace period, plus the reminder mails that
 * precede it (client spec 2026-08-24).
 *
 * Everything here is IDEMPOTENT. The spec asks for a nightly 02:00 IST job,
 * but running on a timer inside a horizontally-scaled app means two machines
 * can wake together, so correctness cannot depend on running exactly once:
 *   - a purge re-run finds no due rows, because the first run cleared them;
 *   - a reminder re-run finds its own marker in account_status_history and
 *     skips, so nobody is mailed twice.
 * That also means the schedule can be tightened to hourly, which deletes
 * accounts promptly once their 31 days elapse instead of up to a day late.
 */

type DueRow = {
  id: string;
  name: string;
  email: string;
  username: string;
  deletion_scheduled_at: number | null;
};

/** Content tables keyed directly by the owning user. */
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

/**
 * Permanently deletes one account's content and anonymises its row.
 *
 * The row is NOT dropped: the username is rewritten to `deleted_<id>` and
 * kept, so it can never be claimed again (spec: "Username is NEVER reusable")
 * and no foreign key referencing this user is left dangling.
 */
export async function deleteUserPermanently(userId: string, log?: FastifyBaseLogger): Promise<void> {
  const db = getDb();
  const user = (await db
    .prepare('SELECT id, name, email, username FROM users WHERE id = ?')
    .get(userId)) as DueRow | undefined;
  if (!user) return;

  // Resolve which (table, column) pairs actually exist BEFORE opening the
  // transaction. Postgres poisons a transaction as soon as any statement
  // errors — "current transaction is aborted, commands ignored" — so catching
  // a bad DELETE in JS does not save the ones that follow it. Checking the
  // catalogue first means every statement inside the transaction is valid.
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
    // The row is anonymised but NOT renamed, and never dropped.
    //
    // The spec's pseudocode rewrites the handle to `deleted_<id>`, but doing
    // that RELEASES the original handle — signup's uniqueness check would then
    // happily hand it to someone else, contradicting the spec's own stronger
    // rule: "Username is NEVER reusable ... This prevents identity confusion
    // and impersonation." Keeping the handle on the tombstone row is what
    // actually enforces that: the unique index blocks re-registration, and a
    // visitor to the old @handle gets the "account not available" state
    // because the row is no longer active.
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

/** Purges every account whose grace period has elapsed. */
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

/** Sends the 7-day and 1-day reminders, exactly once each. */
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

/** One pass of both jobs — safe to call as often as the scheduler likes. */
export async function runAccountLifecycleJobs(log?: FastifyBaseLogger): Promise<void> {
  try {
    const purged = await processPendingDeletions(log);
    const reminded = await sendDeletionReminders(log);
    // Lapsed brute-force counters (lib/authThrottle.ts) are swept on the same
    // nightly tick so the table doesn't accumulate one row per attacked handle.
    const throttles = await sweepAuthThrottle();
    if (purged || reminded || throttles) log?.info({ purged, reminded, throttles }, 'account lifecycle jobs ran');
  } catch (err) {
    log?.error({ err }, 'account lifecycle jobs failed');
  }
}
