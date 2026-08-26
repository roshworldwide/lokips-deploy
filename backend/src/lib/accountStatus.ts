import { getDb } from './../db.js';

/** Lifecycle of an account. `deleted` is terminal — the purge has run. */
export type AccountStatus = 'active' | 'deactivated' | 'pending_deletion' | 'deleted';

/** Grace period before a scheduled deletion is executed (spec: 31 days). */
export const DELETION_GRACE_DAYS = 31;
export const DELETION_GRACE_MS = DELETION_GRACE_DAYS * 24 * 60 * 60 * 1000;

/**
 * An account is "hidden" whenever it is anything other than active: while
 * deactivated AND during the deletion grace period the spec requires identical
 * behaviour — profile, posts, tools and the user themselves disappear.
 */
export function isHiddenStatus(status: string | null | undefined): boolean {
  return status != null && status !== 'active';
}

/** SQL fragment: only rows whose author account is still active. */
export function activeUserSql(alias = 'u'): string {
  return `COALESCE(${alias}.status, 'active') = 'active'`;
}

/**
 * Of the given user ids, which belong to non-active accounts. Bounded by the
 * page being rendered rather than scanning every deactivated user, so this is
 * cheap to call on every read path.
 */
export async function hiddenAccountIds(userIds: string[]): Promise<Set<string>> {
  if (userIds.length === 0) return new Set();
  const unique = [...new Set(userIds)];
  const ph = unique.map(() => '?').join(',');
  const rows = (await getDb()
    .prepare(`SELECT id FROM users WHERE id IN (${ph}) AND COALESCE(status, 'active') <> 'active'`)
    .all(...unique)) as { id: string }[];
  return new Set(rows.map((r) => r.id));
}

/** Append-only audit trail — also the source for "why users leave" analytics. */
export async function recordStatusChange(
  userId: string,
  action:
    | 'deactivated'
    | 'reactivated'
    | 'deletion_scheduled'
    | 'deletion_cancelled'
    | 'permanently_deleted'
    // Reminder markers double as the "already sent" record, so the hourly job
    // can run repeatedly without re-mailing (no extra columns needed).
    | 'reminder_7d'
    | 'reminder_1d',
  reason?: string | null,
  reasonOtherText?: string | null,
): Promise<void> {
  await getDb()
    .prepare(
      `INSERT INTO account_status_history (id, user_id, action, reason, reason_other_text, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
    )
    .run(
      `ash_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`,
      userId,
      action,
      reason ?? null,
      reasonOtherText ?? null,
      Date.now(),
    );
}

/** Whole-number days left before a scheduled deletion runs (never negative). */
export function daysRemaining(deletionScheduledAt: number | null | undefined): number | null {
  if (!deletionScheduledAt) return null;
  return Math.max(0, Math.ceil((deletionScheduledAt - Date.now()) / (24 * 60 * 60 * 1000)));
}
