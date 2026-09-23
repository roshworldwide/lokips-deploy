/**
 * Server-side session tracking so JWTs can be revoked. Each issued token embeds
 * a `sid`; requireUser checks the session row is still active on every request.
 */
import { getDb } from '../db.js';
import { makeId } from './paginate.js';

export async function createSession(userId: string, userAgent?: string | null): Promise<string> {
  const id = makeId('ses');
  const now = Date.now();
  await getDb()
    .prepare(
      'INSERT INTO sessions (id, user_id, created_at, last_seen_at, user_agent) VALUES (?, ?, ?, ?, ?)',
    )
    .run(id, userId, now, now, userAgent ?? null);
  return id;
}

export async function revokeSession(sid: string): Promise<void> {
  await getDb()
    .prepare('UPDATE sessions SET revoked_at = ? WHERE id = ? AND revoked_at IS NULL')
    .run(Date.now(), sid);
}

/**
 * Revoke every live session for a user. `exceptSid` keeps one alive - used by
 * "change password", where the point is to sign OTHER devices out without
 * logging the person out of the one they are typing on.
 */
export async function revokeAllSessions(userId: string, exceptSid?: string | null): Promise<void> {
  if (exceptSid) {
    await getDb()
      .prepare('UPDATE sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL AND id <> ?')
      .run(Date.now(), userId, exceptSid);
    return;
  }
  await getDb()
    .prepare('UPDATE sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL')
    .run(Date.now(), userId);
}

/** Hot path: runs on every authenticated request via requireUser. */
export async function isSessionActive(sid: string): Promise<boolean> {
  const row = await getDb()
    .prepare('SELECT revoked_at FROM sessions WHERE id = ?')
    .get<{ revoked_at: number | null }>(sid);
  return !!row && row.revoked_at == null;
}
