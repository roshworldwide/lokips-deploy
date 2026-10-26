import { getDb } from '../db.js';
import { revokeAllSessions } from './sessions.js';
import { deleteObject, deletePrivateObject, isPrivateRef } from './storage.js';
import { makeId } from './paginate.js';

/** Grace period between "delete my account" and the irreversible purge. */
export const GRACE_PERIOD_DAYS = 31;
export const GRACE_PERIOD_MS = GRACE_PERIOD_DAYS * 24 * 60 * 60 * 1000;

export type AccountStatusAction =
  | 'deactivated'
  | 'reactivated'
  | 'deletion_scheduled'
  | 'deletion_cancelled'
  | 'permanently_deleted'
  // Markers written by the nightly job so a reminder is never sent twice
  // (see lib/accountPurge.ts).
  | 'reminder_7d'
  | 'reminder_1d';

export async function logAccountStatus(
  userId: string,
  action: AccountStatusAction,
  reason?: string | null,
  reasonOtherText?: string | null,
): Promise<void> {
  await getDb()
    .prepare(
      `INSERT INTO account_status_history (id, user_id, action, reason, reason_other_text, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
    )
    .run(makeId('ash'), userId, action, reason ?? null, reasonOtherText ?? null, Date.now());
}

/**
 * Content tables keyed directly by the owning user. Deleting an account means
 * deleting what it published — an anonymised `users` row with all its posts
 * still standing is not what "delete my account" promises, and it is what the
 * deletion confirmation email tells the user has happened.
 */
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
  { table: 'opinion_votes', column: 'user_id' },
  { table: 'opinion_saves', column: 'user_id' },
  { table: 'ltopic_saves', column: 'user_id' },
  { table: 'opinion_view_log', column: 'user_id' },
  { table: 'opinions', column: 'user_id' },
  { table: 'ltopics', column: 'user_id' },
  { table: 'drop_replies', column: 'user_id' },
  { table: 'drop_likes', column: 'user_id' },
  { table: 'drop_views', column: 'user_id' },
  { table: 'drops', column: 'user_id' },
  { table: 'drop_events', column: 'user_id' },
  // Settings v2 / messages v2 (migrations 064–066). The users row is kept, so
  // their ON DELETE CASCADE never fires: each is listed here. The stored files
  // behind message_media and data_exports are deleted after the scrub.
  { table: 'user_settings', column: 'user_id' },
  { table: 'user_two_step', column: 'user_id' },
  { table: 'login_challenges', column: 'user_id' },
  { table: 'passkeys', column: 'user_id' },
  { table: 'webauthn_challenges', column: 'user_id' },
  { table: 'email_changes', column: 'user_id' },
  { table: 'data_exports', column: 'user_id' },
  { table: 'muted_words', column: 'user_id' },
  { table: 'user_jobs', column: 'user_id' },
  { table: 'message_media', column: 'user_id' },
  { table: 'message_reactions', column: 'user_id' },
  { table: 'message_poll_votes', column: 'user_id' },
];

/**
 * Permanently scrub a user's PII and content, and free their email — the
 * irreversible half of `DELETE /users/me`.
 *
 * Called from two places, and idempotent so they can race safely:
 *   - the nightly sweep in `lib/accountPurge.ts`, once the grace period lapses;
 *   - lazily from the login path (`auth.routes.ts`) when a `pending_deletion`
 *     account whose deadline already passed is touched before the sweep gets
 *     to it.
 *
 * The row itself is never dropped: `deleted_at` is stamped and the handle is
 * rewritten, so no foreign key referencing this user is left dangling.
 */
export async function permanentlyDeleteUser(userId: string): Promise<void> {
  const db = getDb();
  const now = Date.now();

  // Resolve which (table, column) pairs actually exist BEFORE opening the
  // transaction. Postgres poisons a transaction as soon as any statement
  // errors — "current transaction is aborted, commands ignored" — so catching
  // a bad DELETE in JS does not save the ones that follow it. Checking the
  // catalogue first means every statement inside the transaction is valid.
  const present = (await db
    .prepare(`SELECT table_name, column_name FROM information_schema.columns WHERE table_schema = 'public'`)
    .all()) as { table_name: string; column_name: string }[];
  const known = new Set(present.map((r) => `${r.table_name}.${r.column_name}`));
  const targets = OWNED_BY_USER.filter(({ table, column }) => known.has(`${table}.${column}`));

  // Files to remove once the rows are gone: message attachments and data
  // downloads (a full copy of the account). Read now, deleted after commit.
  const files: string[] = [];
  for (const table of ['message_media', 'data_exports']) {
    if (!known.has(`${table}.storage_ref`)) continue;
    const rows = (await db
      .prepare(`SELECT storage_ref FROM ${table} WHERE user_id = ? AND storage_ref IS NOT NULL`)
      .all(userId)) as { storage_ref: string }[];
    files.push(...rows.map((r) => r.storage_ref));
  }

  await db.transaction(async () => {
    for (const { table, column } of targets) {
      await db.prepare(`DELETE FROM ${table} WHERE ${column} = ?`).run(userId);
    }
    for (const [table, a, b] of [
      ['follows', 'follower_id', 'followed_id'],
      ['follow_requests', 'requester_id', 'target_id'],
      ['notifications', 'user_id', 'actor_id'],
      ['user_blocks', 'blocker_id', 'blocked_id'],
      ['user_mutes', 'muter_id', 'muted_id'],
      ['user_lists', 'user_id', 'member_id'],
    ] as const) {
      if (!known.has(`${table}.${a}`)) continue;
      await db.prepare(`DELETE FROM ${table} WHERE ${a} = ? OR ${b} = ?`).run(userId, userId);
    }
    await db
      .prepare(
        `UPDATE users
           SET deleted_at = ?, status = 'active', deactivated_at = NULL, deletion_scheduled_at = NULL,
               deactivation_reason = NULL, deletion_reason = NULL, reason_other_text = NULL,
               name = 'Deleted account', bio = '',
               email = ?, username = ?, avatar_url = NULL, banner_url = NULL,
               phone = NULL, phone_verified = 0, is_verified = 0, updated_at = ?
         WHERE id = ?`,
      )
      .run(now, `deleted+${userId}@deleted.lokips`, `deleted_${userId}`, now, userId);
  })();

  await revokeAllSessions(userId);
  await logAccountStatus(userId, 'permanently_deleted');
  for (const ref of files) {
    await (isPrivateRef(ref) ? deletePrivateObject(ref) : deleteObject(ref)).catch(() => {});
  }
}
