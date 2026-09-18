import { getDb } from '../db.js';

export async function hiddenUserIds(viewerId: string | null): Promise<Set<string>> {
  if (!viewerId) return new Set();
  const rows = (await getDb()
    .prepare(
      `SELECT blocked_id AS id FROM user_blocks WHERE blocker_id = ?
       UNION
       SELECT blocker_id AS id FROM user_blocks WHERE blocked_id = ?`,
    )
    .all(viewerId, viewerId)) as { id: string }[];
  return new Set(rows.map((r) => r.id));
}

export async function isBlockedEitherWay(a: string | null, b: string | null): Promise<boolean> {
  if (!a || !b || a === b) return false;
  const row = await getDb()
    .prepare(
      `SELECT 1 AS ok FROM user_blocks
       WHERE (blocker_id = ? AND blocked_id = ?) OR (blocker_id = ? AND blocked_id = ?)
       LIMIT 1`,
    )
    .get(a, b, b, a);
  return !!row;
}

export async function hasBlockedViewer(ownerId: string, viewerId: string | null): Promise<boolean> {
  if (!viewerId || ownerId === viewerId) return false;
  const row = await getDb()
    .prepare('SELECT 1 AS ok FROM user_blocks WHERE blocker_id = ? AND blocked_id = ? LIMIT 1')
    .get(ownerId, viewerId);
  return !!row;
}

export function filterBlocked<T>(rows: T[], hidden: Set<string>, authorId: (row: T) => string | null | undefined): T[] {
  if (hidden.size === 0) return rows;
  return rows.filter((r) => {
    const id = authorId(r);
    return !id || !hidden.has(id);
  });
}

export async function isMuted(muterId: string, mutedId: string): Promise<boolean> {
  const row = await getDb()
    .prepare('SELECT 1 AS ok FROM user_mutes WHERE muter_id = ? AND muted_id = ? LIMIT 1')
    .get(muterId, mutedId);
  return !!row;
}
