import type { FastifyBaseLogger } from 'fastify';
import { getDb } from '../db.js';
import { logAccountStatus, permanentlyDeleteUser, GRACE_PERIOD_MS } from './accountLifecycle.js';
import { sweepAuthThrottle } from './authThrottle.js';
import { accountDeletedEmail, deletionReminderEmail, emailProvider } from '../providers/email.js';

/**
 * Scheduled half of the account lifecycle.
 *
 * `permanentlyDeleteUser` already runs lazily the next time anything touches a
 * lapsed `pending_deletion` account (see the login path in auth.routes.ts).
 * Lazy alone is not enough for two reasons: sessions are revoked the moment
 * deletion is scheduled, so "the next touch" for an account nobody comes back
 * to is *never* — the data sits there indefinitely, which is exactly what the
 * user asked us not to do — and the spec's 7-day and 1-day reminder mails have
 * no request to hang off at all.
 *
 * Both passes are idempotent, so the two paths are safe together: the lazy one
 * finds the account already purged, or this one does, whichever happens first.
 */

/** Whole-number days left before a scheduled deletion runs (never negative). */
export function daysRemaining(deletionScheduledAt: number | null | undefined): number | null {
  if (!deletionScheduledAt) return null;
  return Math.max(0, Math.ceil((deletionScheduledAt - Date.now()) / (24 * 60 * 60 * 1000)));
}

type PendingUser = {
  id: string;
  name: string;
  email: string | null;
  username: string;
  deletion_scheduled_at: number | null;
};

/** Purges every account whose grace period has elapsed. */
export async function processPendingDeletions(log?: FastifyBaseLogger): Promise<number> {
  const due = (await getDb()
    .prepare(
      `SELECT id, name, email, username, deletion_scheduled_at
         FROM users
        WHERE status = 'pending_deletion' AND deletion_scheduled_at IS NOT NULL
          AND deletion_scheduled_at <= ? AND deleted_at IS NULL`,
    )
    .all(Date.now())) as PendingUser[];

  for (const user of due) {
    try {
      await permanentlyDeleteUser(user.id);
      // Sent after the scrub, using the address captured before it — the row's
      // email column now holds the anonymised placeholder.
      if (user.email) {
        const msg = accountDeletedEmail(user.name);
        msg.to = user.email;
        await emailProvider().send(msg);
      }
      log?.info({ userId: user.id }, 'account permanently deleted');
    } catch (err) {
      // One bad account must not stop the sweep for the rest of the batch.
      log?.error({ err, userId: user.id }, 'permanent deletion failed');
    }
  }
  return due.length;
}

/**
 * Sends the 7-day and 1-day reminders, exactly once each.
 *
 * "Exactly once" is enforced by a marker row in `account_status_history` rather
 * than a column on `users`, so a redeploy mid-sweep cannot re-send, and the
 * audit trail shows what was sent and when.
 */
export async function sendDeletionReminders(log?: FastifyBaseLogger): Promise<number> {
  const db = getDb();
  const pending = (await db
    .prepare(
      `SELECT id, name, email, username, deletion_scheduled_at
         FROM users
        WHERE status = 'pending_deletion' AND deletion_scheduled_at IS NOT NULL AND deleted_at IS NULL`,
    )
    .all()) as PendingUser[];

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
      const msg = deletionReminderEmail(user.name, user.deletion_scheduled_at as number, Math.max(1, days));
      msg.to = user.email;
      await emailProvider().send(msg);
      await logAccountStatus(user.id, marker);
      sent += 1;
    } catch (err) {
      log?.error({ err, userId: user.id }, 'deletion reminder failed to send');
    }
  }
  return sent;
}

/** One pass of every scheduled job — safe to call as often as the caller likes. */
export async function runAccountLifecycleJobs(log?: FastifyBaseLogger): Promise<void> {
  try {
    const purged = await processPendingDeletions(log);
    const reminded = await sendDeletionReminders(log);
    // Lapsed brute-force counters (lib/authThrottle.ts) are swept on the same
    // tick so the table doesn't accumulate one row per attacked handle.
    const throttles = await sweepAuthThrottle();
    if (purged || reminded || throttles) {
      log?.info({ purged, reminded, throttles }, 'account lifecycle jobs ran');
    }
  } catch (err) {
    log?.error({ err }, 'account lifecycle jobs failed');
  }
}

export { GRACE_PERIOD_MS };
