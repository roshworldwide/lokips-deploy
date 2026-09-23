import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { currentUserId, requireUser } from '../auth/middleware.js';
import { parseBody } from '../lib/validate.js';
import { BadRequest, Conflict } from '../lib/errors.js';
import {
  confirmPassword,
  deactivateAccount,
  loadLifecycleUser,
  restoreAccount,
  scheduleDeletion,
  statusPayload,
} from '../lib/accountActions.js';

/**
 * Account lifecycle under `/account` — the paths the shipped clients call.
 *
 * `/users/me/deactivate` and friends expose the same transitions for callers
 * written against that shape. Both are thin wrappers over `lib/accountActions`,
 * so there is exactly one implementation of each transition and no way for the
 * two surfaces to disagree.
 */

const ReasonBody = z
  .object({
    password: z.string().min(1).max(200),
    reason: z.string().trim().min(1).max(100),
    reasonOtherText: z.string().trim().max(2000).optional(),
  })
  .strict();

const routes: FastifyPluginAsync = async (app) => {
  /** GET /account/status — current lifecycle state of the signed-in account. */
  app.get('/status', { preHandler: requireUser }, async (req) => {
    return statusPayload(await loadLifecycleUser(currentUserId(req)));
  });

  /** POST /account/deactivate — reversible hide. Sessions are revoked. */
  app.post('/deactivate', { preHandler: requireUser }, async (req) => {
    const userId = currentUserId(req);
    const body = parseBody(req, ReasonBody);
    const row = await loadLifecycleUser(userId);
    if (row.status === 'deactivated') throw Conflict('account is already deactivated');
    await confirmPassword(userId, body.password);
    await deactivateAccount(req, userId, body);
    return { success: true, message: 'Account deactivated' };
  });

  /** POST /account/delete — schedules permanent deletion after the grace period. */
  app.post('/delete', { preHandler: requireUser }, async (req) => {
    const userId = currentUserId(req);
    const body = parseBody(req, ReasonBody);
    const row = await loadLifecycleUser(userId);
    if (row.status === 'pending_deletion') throw Conflict('deletion is already scheduled');
    await confirmPassword(userId, body.password);
    const deletionScheduledAt = await scheduleDeletion(req, userId, body);
    return { success: true, deletionScheduledAt, message: 'Account scheduled for deletion' };
  });

  /**
   * POST /account/reactivate — restores a deactivated account.
   * POST /account/cancel-deletion — cancels a scheduled deletion.
   * Both land on the same restore, so the client can call whichever matches
   * the state it is showing.
   */
  for (const path of ['/reactivate', '/cancel-deletion'] as const) {
    app.post(path, { preHandler: requireUser }, async (req) => {
      const userId = currentUserId(req);
      const row = await loadLifecycleUser(userId);
      if (row.status === 'active') return { success: true, message: 'Account is already active' };
      if (row.status !== 'deactivated' && row.status !== 'pending_deletion') {
        throw BadRequest('account has been permanently deleted');
      }
      const wasPendingDeletion = row.status === 'pending_deletion';
      await restoreAccount(req, userId, wasPendingDeletion ? 'deletion_cancelled' : 'reactivated');
      return {
        success: true,
        message: wasPendingDeletion ? 'Deletion cancelled. Account restored.' : 'Account reactivated',
      };
    });
  }
};

export default routes;
