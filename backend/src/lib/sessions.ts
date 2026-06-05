/**
 * Server-side session tracking so JWTs can be revoked. Each issued token embeds
 * a `sid`; requireUser checks the session row is still active on every request.
 */
import type { Database as DB, Statement } from 'better-sqlite3';
import { getDb } from '../db.js';
import { makeId } from './paginate.js';

export function createSession(userId: string, userAgent?: string | null): string {
  const id = makeId('ses');
  const now = Date.now();
  getDb()
    .prepare(
      'INSERT INTO sessions (id, user_id, created_at, last_seen_at, user_agent) VALUES (?, ?, ?, ?, ?)',
    )
    .run(id, userId, now, now, userAgent ?? null);
  return id;
}

export function revokeSession(sid: string): void {
  getDb()
    .prepare('UPDATE sessions SET revoked_at = ? WHERE id = ? AND revoked_at IS NULL')
    .run(Date.now(), sid);
}

export function revokeAllSessions(userId: string): void {
  getDb()
    .prepare('UPDATE sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL')
    .run(Date.now(), userId);
}

// Hot path (runs on every authenticated request): cache the prepared statement
// per DB connection so we don't re-prepare. WeakMap keys on the connection so a
// test-injected DB gets its own cached statement.
const checkStmtCache = new WeakMap<DB, Statement>();

export function isSessionActive(sid: string): boolean {
  const db = getDb();
  let stmt = checkStmtCache.get(db);
  if (!stmt) {
    stmt = db.prepare('SELECT revoked_at FROM sessions WHERE id = ?');
    checkStmtCache.set(db, stmt);
  }
  const row = stmt.get(sid) as { revoked_at: number | null } | undefined;
  return !!row && row.revoked_at == null;
}
