import { getDb } from './../db.js';

export type AccountStatus = 'active' | 'deactivated' | 'pending_deletion' | 'deleted';

export const DELETION_GRACE_DAYS = 31;
export const DELETION_GRACE_MS = DELETION_GRACE_DAYS * 24 * 60 * 60 * 1000;

export function isHiddenStatus(status: string | null | undefined): boolean {
  return status != null && status !== 'active';
}

export function activeUserSql(alias = 'u'): string {
  return `COALESCE(${alias}.status, 'active') = 'active'`;
}

export async function hiddenAccountIds(userIds: string[]): Promise<Set<string>> {
  if (userIds.length === 0) return new Set();
  const unique = [...new Set(userIds)];
  const ph = unique.map(() => '?').join(',');
  const rows = (await getDb()
    .prepare(`SELECT id FROM users WHERE id IN (${ph}) AND COALESCE(status, 'active') <> 'active'`)
    .all(...unique)) as { id: string }[];
  return new Set(rows.map((r) => r.id));
}

export async function recordStatusChange(
  userId: string,
  action:
    | 'deactivated'
    | 'reactivated'
    | 'deletion_scheduled'
    | 'deletion_cancelled'
    | 'permanently_deleted'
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

export function daysRemaining(deletionScheduledAt: number | null | undefined): number | null {
  if (!deletionScheduledAt) return null;
  return Math.max(0, Math.ceil((deletionScheduledAt - Date.now()) / (24 * 60 * 60 * 1000)));
}
