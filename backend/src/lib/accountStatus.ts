import { getDb } from '../db.js';

/**
 * Read-side visibility for the account lifecycle.
 *
 * An account is "hidden" whenever it is anything other than active: while
 * deactivated AND during the deletion grace period the behaviour is identical —
 * the profile, posts, tools and the user themselves disappear. Keeping that in
 * one predicate is the point; scattering `status !== 'active'` across handlers
 * is how one surface ends up still leaking a deactivated person's name.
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
 * cheap enough to call on every read path.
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

/**
 * Every non-active account id. Unlike `hiddenAccountIds` this is unbounded, so
 * it is only for the handlers that filter by owner across a whole listing (the
 * tools directory) where the candidate set isn't known up front. Deactivated
 * accounts are a small minority of any real user table.
 */
export async function inactiveOwnerIds(): Promise<string[]> {
  const rows = (await getDb()
    .prepare("SELECT id FROM users WHERE COALESCE(status, 'active') <> 'active'")
    .all()) as { id: string }[];
  return rows.map((r) => r.id);
}
