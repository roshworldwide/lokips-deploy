/**
 * The activity log and the security log — section 9.
 *
 * Two tables, and the split is the point. `admin_activity` is what the portal
 * shows: the handful of deliberate changes a team should be able to review
 * — a template edited, a campaign scheduled, an automation turned on, the rules
 * changed, someone invited or removed. `admin_security_log` is everything
 * authentication does, which the UI never shows.
 *
 * Section 9 is explicit about the boundary: "Sign-ins, sign-in failures,
 * passkey changes and session sign-outs go only to a separate
 * `admin_security_log` table that the UI doesn't show, never to
 * `admin_activity`." The reason is legibility — a feed that announces a
 * sign-in on every page load buries the three entries anyone cares about — and
 * the `type` CHECK on `admin_activity` enforces it: there is no value a
 * sign-in could be filed under, so getting this wrong fails loudly at the
 * database rather than quietly flooding the feed.
 *
 * "Every write endpoint creates exactly one activity row with the right actor"
 * is a test in section 12.10, so call `logActivity` once, at the end of a
 * successful write, never before. A row saying someone cancelled a campaign
 * that then failed to cancel is worse than no row.
 *
 * The actor's name and email are copied in rather than joined out. The history
 * has to stay readable after a member is removed, and re-inviting someone under
 * a different name must not silently rewrite what the old entries say.
 */
import { getDb } from '../db.js';
import { makeId } from '../lib/paginate.js';
import type { AdminIdentity } from './session.js';

/**
 * The five the `admin_activity` CHECK allows. Deliberately no 'account' and no
 * 'auth': those belong in the security log.
 */
export type ActivityType = 'template' | 'campaign' | 'automation' | 'rules' | 'team';

export async function logActivity(
  actor: AdminIdentity,
  type: ActivityType,
  action: string,
  target = '',
  details: Record<string, unknown> = {},
  now = Date.now(),
): Promise<void> {
  await getDb()
    .prepare(
      `INSERT INTO admin_activity
         (id, at, admin_user_id, actor_name, actor_email, type, action, target, details)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?::jsonb)`,
    )
    .run(
      makeId('aa'),
      now,
      actor.id,
      actor.name,
      actor.email,
      type,
      action,
      target,
      JSON.stringify(details),
    );
}

/**
 * The same, for something no signed-in member did: the `admin:invite` script
 * creating the first account, or a scheduled job.
 *
 * `admin_user_id` is null, so the row survives with its actor label intact and
 * cannot be mistaken for a member's action.
 */
export async function logSystemActivity(
  label: string,
  type: ActivityType,
  action: string,
  target = '',
  now = Date.now(),
): Promise<void> {
  await getDb()
    .prepare(
      `INSERT INTO admin_activity
         (id, at, admin_user_id, actor_name, actor_email, type, action, target)
       VALUES (?, ?, NULL, ?, '', ?, ?, ?)`,
    )
    .run(makeId('aa'), now, label, type, action, target);
}

export type SecurityEvent =
  | 'signin_password'
  | 'signin_passkey'
  | 'signin_failed'
  | 'signin_locked'
  | 'signout'
  | 'session_revoked'
  | 'sessions_revoked_all'
  | 'passkey_added'
  | 'passkey_removed'
  | 'password_reset'
  | 'invite_accepted';

/**
 * Record an authentication event.
 *
 * Takes an email rather than an identity because half of these happen when
 * there is no account to speak of — a failed sign-in for an address that does
 * not exist still has to be counted somewhere, and that somewhere must not be
 * a table with a foreign key to `admin_users`.
 *
 * Never pass a password, a code, a token or a WebAuthn response in `detail`
 * (section 11).
 */
export async function logSecurity(
  email: string,
  event: SecurityEvent,
  device = '',
  detail = '',
  now = Date.now(),
): Promise<void> {
  await getDb()
    .prepare(
      `INSERT INTO admin_security_log (id, at, email, event, device, detail)
       VALUES (?, ?, ?, ?, ?, ?)`,
    )
    .run(makeId('asl'), now, email.trim().toLowerCase(), event, device, detail);
}
