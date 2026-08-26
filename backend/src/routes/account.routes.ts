import type { FastifyPluginAsync, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { getDb } from '../db.js';
import { currentUserId, requireUser } from '../auth/middleware.js';
import { verifyPassword } from '../auth/hash.js';
import { parseBody } from '../lib/validate.js';
import { BadRequest, Conflict, Unauthorized } from '../lib/errors.js';
import { revokeAllSessions } from '../lib/sessions.js';
import {
  DELETION_GRACE_DAYS,
  DELETION_GRACE_MS,
  daysRemaining,
  recordStatusChange,
  type AccountStatus,
} from '../lib/accountStatus.js';
import type { EmailMessage } from '../providers/email.js';
import {
  accountDeactivatedEmail,
  accountReactivatedEmail,
  deletionScheduledEmail,
  emailProvider,
} from '../providers/email.js';

/**
 * Account lifecycle — deactivate, schedule deletion, reactivate, cancel
 * (client spec 2026-08-24).
 *
 * Deactivation is reversible and hides everything; scheduled deletion behaves
 * identically for a 31-day grace period and only then becomes irreversible.
 * Both require the password, because both are destructive from the user's
 * point of view and a stolen session should not be able to perform them.
 */

const ReasonBody = z
  .object({
    password: z.string().min(1).max(200),
    reason: z.string().trim().min(1).max(100),
    reasonOtherText: z.string().trim().max(2000).optional(),
  })
  .strict();

type UserStatusRow = {
  id: string;
  name: string;
  email: string;
  password_hash: string;
  status: string | null;
  deactivated_at: number | null;
  deletion_scheduled_at: number | null;
};

async function loadUser(userId: string): Promise<UserStatusRow> {
  const row = (await getDb()
    .prepare(
      `SELECT id, name, email, password_hash, status, deactivated_at, deletion_scheduled_at
         FROM users WHERE id = ?`,
    )
    .get(userId)) as UserStatusRow | undefined;
  if (!row) throw Unauthorized('user not found');
  return row;
}

/**
 * Password confirmation. Accounts with no local password (OAuth-only) cannot
 * be asked for one, so they are re-authenticated by their existing session
 * alone — the spec's Case 7.
 */
async function confirmPassword(row: UserStatusRow, password: string): Promise<void> {
  if (!row.password_hash) return;
  const ok = await verifyPassword(password, row.password_hash);
  if (!ok) throw Unauthorized('incorrect password');
}

async function sendQuietly(req: FastifyRequest, msg: EmailMessage & { to: string }, to: string) {
  if (!to) return;
  msg.to = to;
  try {
    await emailProvider().send(msg);
  } catch (err) {
    // Never let a mail failure block an account action the user just confirmed.
    req.log.error({ err }, 'account lifecycle email failed to send');
  }
}

/** Everything the clients need to render the reactivation modal. */
function statusPayload(row: UserStatusRow) {
  const status = (row.status ?? 'active') as AccountStatus;
  return {
    status,
    deactivatedAt: row.deactivated_at ?? null,
    deletionScheduledAt: row.deletion_scheduled_at ?? null,
    daysRemaining: daysRemaining(row.deletion_scheduled_at),
  };
}

const routes: FastifyPluginAsync = async (app) => {
  /** GET /account/status — current lifecycle state of the signed-in account. */
  app.get('/status', { preHandler: requireUser }, async (req) => {
    return statusPayload(await loadUser(currentUserId(req)));
  });

  /** POST /account/deactivate — reversible hide. Sessions are revoked. */
  app.post('/deactivate', { preHandler: requireUser }, async (req) => {
    const userId = currentUserId(req);
    const body = parseBody(req, ReasonBody);
    const row = await loadUser(userId);
    if (row.status === 'deleted') throw Conflict('account is already deleted');
    if (row.status === 'deactivated') throw Conflict('account is already deactivated');
    await confirmPassword(row, body.password);

    const now = Date.now();
    const db = getDb();
    await db.transaction(async () => {
      await db
        .prepare(
          `UPDATE users
             SET status = 'deactivated', deactivated_at = ?, deactivation_reason = ?,
                 reason_other_text = ?, updated_at = ?
           WHERE id = ?`,
        )
        .run(now, body.reason, body.reasonOtherText ?? null, now, userId);
      // Ad campaigns pause immediately; spend history is untouched so billing
      // and audit still reconcile (spec rule 10).
      await db
        .prepare("UPDATE ad_campaigns SET status = 'paused' WHERE owner_id = ? AND status = 'active'")
        .run(userId);
    })();
    await recordStatusChange(userId, 'deactivated', body.reason, body.reasonOtherText);
    await revokeAllSessions(userId);
    await sendQuietly(req, accountDeactivatedEmail(row.name), row.email);
    return { success: true, message: 'Account deactivated' };
  });

  /** POST /account/delete — schedules permanent deletion after the grace period. */
  app.post('/delete', { preHandler: requireUser }, async (req) => {
    const userId = currentUserId(req);
    const body = parseBody(req, ReasonBody);
    const row = await loadUser(userId);
    if (row.status === 'deleted') throw Conflict('account is already deleted');
    if (row.status === 'pending_deletion') throw Conflict('deletion is already scheduled');
    await confirmPassword(row, body.password);

    const now = Date.now();
    const scheduledAt = now + DELETION_GRACE_MS;
    const db = getDb();
    await db.transaction(async () => {
      await db
        .prepare(
          `UPDATE users
             SET status = 'pending_deletion', deactivated_at = ?, deletion_scheduled_at = ?,
                 deletion_reason = ?, reason_other_text = ?, updated_at = ?
           WHERE id = ?`,
        )
        .run(now, scheduledAt, body.reason, body.reasonOtherText ?? null, now, userId);
      await db
        .prepare("UPDATE ad_campaigns SET status = 'paused' WHERE owner_id = ? AND status = 'active'")
        .run(userId);
    })();
    await recordStatusChange(userId, 'deletion_scheduled', body.reason, body.reasonOtherText);
    await revokeAllSessions(userId);
    await sendQuietly(req, deletionScheduledEmail(row.name, scheduledAt, DELETION_GRACE_DAYS), row.email);
    return {
      success: true,
      deletionScheduledAt: scheduledAt,
      message: 'Account scheduled for deletion',
    };
  });

  /**
   * POST /account/reactivate — restores a deactivated account.
   * POST /account/cancel-deletion — cancels a scheduled deletion.
   * Both land on the same restore, so the client can call whichever matches
   * the state it is showing.
   */
  for (const path of ['/reactivate', '/cancel-deletion']) {
    app.post(path, { preHandler: requireUser }, async (req) => {
      const userId = currentUserId(req);
      const row = await loadUser(userId);
      if (row.status === 'deleted') throw BadRequest('account has been permanently deleted');
      const wasPendingDeletion = row.status === 'pending_deletion';
      if (row.status === 'active') {
        return { success: true, message: 'Account is already active' };
      }
      const now = Date.now();
      await getDb()
        .prepare(
          `UPDATE users
             SET status = 'active', deactivated_at = NULL, deletion_scheduled_at = NULL,
                 updated_at = ?
           WHERE id = ?`,
        )
        .run(now, userId);
      await recordStatusChange(userId, wasPendingDeletion ? 'deletion_cancelled' : 'reactivated');
      await sendQuietly(req, accountReactivatedEmail(row.name), row.email);
      // Ad campaigns stay paused on purpose (spec rule 10) — the user resumes
      // them deliberately rather than having spend restart behind their back.
      return {
        success: true,
        message: wasPendingDeletion ? 'Deletion cancelled. Account restored.' : 'Account reactivated',
      };
    });
  }
};

export default routes;
