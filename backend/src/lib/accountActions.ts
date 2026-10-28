import { getDb } from '../db.js';
import { verifyPassword } from '../auth/hash.js';
import { Unauthorized } from './errors.js';
import { revokeAllSessions } from './sessions.js';
import { GRACE_PERIOD_DAYS, GRACE_PERIOD_MS, logAccountStatus } from './accountLifecycle.js';
import { daysRemaining } from './accountPurge.js';
import { assertNotLocked, clearAttempts, LOGIN_RULE, spendAttempt, throttleKey } from './authThrottle.js';
import {
  accountDeactivatedEmail,
  accountReactivatedEmail,
  deletionScheduledEmail,
  emailProvider,
  type EmailMessage,
} from '../providers/email.js';

/**
 * The account-lifecycle state transitions, extracted from the route layer
 * because two route families expose them: `/users/me/*` and `/account/*`. The
 * clients shipped against different paths, and having one of them re-implement
 * these steps is how the two drift into disagreeing about, say, whether ad
 * campaigns pause. There is one implementation; the routes are thin.
 */

export type LifecycleInput = { reason: string; reasonOtherText?: string };
type Logger = { log: { error: (o: unknown, m: string) => void } };

export type UserLifecycleRow = {
  id: string;
  name: string;
  email: string | null;
  password_hash: string | null;
  status?: string | null;
  deactivated_at?: number | null;
  deletion_scheduled_at?: number | null;
};

export async function loadLifecycleUser(userId: string): Promise<UserLifecycleRow> {
  const row = (await getDb()
    .prepare(
      `SELECT id, name, email, password_hash, status, deactivated_at, deletion_scheduled_at
         FROM users WHERE id = ?`,
    )
    .get(userId)) as UserLifecycleRow | undefined;
  if (!row) throw Unauthorized('user not found');
  return row;
}

/**
 * Password confirmation for a destructive account action. Both deactivate and
 * delete require it even though the caller already holds a session: a stolen
 * token should not be able to take someone's account away from them
 * (checklist 5.2).
 *
 * Accounts with no local password (OAuth-only) cannot be asked for one, so they
 * are re-authenticated by their existing session alone.
 */
export async function confirmPassword(userId: string, password: string): Promise<void> {
  const row = (await getDb().prepare('SELECT password_hash FROM users WHERE id = ?').get(userId)) as
    | { password_hash: string | null }
    | undefined;
  if (!row) throw Unauthorized('user not found');
  if (!row.password_hash) return;
  // Same budget as login and change-password, counted before checking, so an
  // open session isn't an unmetered password oracle.
  const key = throttleKey('pwconfirm', userId);
  await assertNotLocked(key);
  await spendAttempt(key, LOGIN_RULE);
  if (!(await verifyPassword(password, row.password_hash))) throw Unauthorized('incorrect password');
  await clearAttempts(key);
}

/** Everything the clients need to render the reactivation modal. */
export function statusPayload(row: UserLifecycleRow) {
  return {
    status: (row.status ?? 'active') as 'active' | 'deactivated' | 'pending_deletion',
    deactivatedAt: row.deactivated_at ?? null,
    deletionScheduledAt: row.deletion_scheduled_at ?? null,
    daysRemaining: daysRemaining(row.deletion_scheduled_at),
  };
}

/** Account-lifecycle mail. Never let a delivery failure roll back the action. */
async function sendQuietly(req: Logger, msg: EmailMessage & { to: string }, to: string | null | undefined): Promise<void> {
  if (!to) return;
  msg.to = to;
  try {
    await emailProvider().send(msg);
  } catch (err) {
    req.log.error({ err }, 'account lifecycle email failed to send');
  }
}

/** Ad spend stops the moment an account goes dark; history is left intact. */
async function pauseCampaigns(userId: string): Promise<void> {
  await getDb()
    .prepare("UPDATE ad_campaigns SET status = 'paused' WHERE owner_id = ? AND status = 'active'")
    .run(userId);
}

/**
 * Reversible hide: profile/posts/tools disappear, credentials and content are
 * preserved. Signing back in restores it — login deliberately still accepts
 * deactivated and pending_deletion accounts; only `deleted_at` blocks it.
 * Sessions are revoked here, which is what produces the "you're signed out"
 * step the confirmation screen promises.
 */
export async function deactivateAccount(req: Logger, userId: string, body: LifecycleInput): Promise<void> {
  const db = getDb();
  const now = Date.now();
  await db.transaction(async () => {
    await db
      .prepare(
        `UPDATE users SET status = 'deactivated', deactivated_at = ?, deletion_scheduled_at = NULL,
           deactivation_reason = ?, reason_other_text = ?, updated_at = ? WHERE id = ?`,
      )
      .run(now, body.reason, body.reasonOtherText ?? null, now, userId);
    await pauseCampaigns(userId);
  })();
  await logAccountStatus(userId, 'deactivated', body.reason, body.reasonOtherText);
  await revokeAllSessions(userId);
  const row = await loadLifecycleUser(userId);
  await sendQuietly(req, accountDeactivatedEmail(row.name), row.email);
}

/**
 * Behaves as deactivated for the grace period, then becomes irreversible. The
 * purge runs from the hourly job in `accountPurge.ts`, or lazily on the next
 * login attempt past the deadline, whichever happens first.
 */
export async function scheduleDeletion(req: Logger, userId: string, body: LifecycleInput): Promise<number> {
  const db = getDb();
  const now = Date.now();
  const deletionScheduledAt = now + GRACE_PERIOD_MS;
  await db.transaction(async () => {
    await db
      .prepare(
        `UPDATE users SET status = 'pending_deletion', deactivated_at = ?, deletion_scheduled_at = ?,
           deletion_reason = ?, reason_other_text = ?, updated_at = ? WHERE id = ?`,
      )
      .run(now, deletionScheduledAt, body.reason, body.reasonOtherText ?? null, now, userId);
    await pauseCampaigns(userId);
  })();
  await logAccountStatus(userId, 'deletion_scheduled', body.reason, body.reasonOtherText);
  await revokeAllSessions(userId);
  const row = await loadLifecycleUser(userId);
  await sendQuietly(req, deletionScheduledEmail(row.name, deletionScheduledAt, GRACE_PERIOD_DAYS), row.email);
  return deletionScheduledAt;
}

/**
 * Restores the SAME 'active' state from either hidden state — the grace period
 * is a deadline layered on top of "deactivated", not a separate state to unwind
 * differently. Two callers exist only so the client's two confirmation screens
 * each call something that reads correctly.
 *
 * Ad campaigns stay paused on purpose: the user resumes them deliberately
 * rather than having spend restart behind their back.
 */
export async function restoreAccount(
  req: Logger,
  userId: string,
  historyAction: 'reactivated' | 'deletion_cancelled',
): Promise<void> {
  await getDb()
    .prepare(
      `UPDATE users SET status = 'active', deactivated_at = NULL, deletion_scheduled_at = NULL,
         deactivation_reason = NULL, deletion_reason = NULL, reason_other_text = NULL, updated_at = ?
       WHERE id = ?`,
    )
    .run(Date.now(), userId);
  await logAccountStatus(userId, historyAction);
  const row = await loadLifecycleUser(userId);
  await sendQuietly(req, accountReactivatedEmail(row.name), row.email);
}
