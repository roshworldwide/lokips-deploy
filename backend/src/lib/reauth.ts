/**
 * "Confirm it's you" for the iOS Settings screen (builds 51+).
 *
 * A gated call (change email, two-step setup / new codes / turn off, passkeys,
 * data export) answers `401 {error: "reauth_required"}` unless the session
 * confirmed recently. The app then runs POST /auth/reauth and simply retries
 * the same request with the same token — nothing travels with the retry — so
 * the proof lives on the session row (`sessions.reauth_at`), keyed by the
 * JWT's `sid`.
 *
 * The window covers the multi-step flows (options → register, email start →
 * resend → confirm, two-step setup → confirm).
 */
import type { FastifyRequest } from 'fastify';
import { getDb } from '../db.js';
import { currentSessionId } from '../auth/middleware.js';
import { SettingsError } from './settings.js';

export const REAUTH_WINDOW_MS = 10 * 60 * 1000;
/** Password accepted, two-step code still owed: this long to enter it. */
export const REAUTH_CODE_WINDOW_MS = 5 * 60 * 1000;

export const reauthRequired = () => new SettingsError(401, 'reauth_required', "Confirm it's you.");

export async function requireReauth(req: FastifyRequest, now = Date.now()): Promise<void> {
  const sid = currentSessionId(req);
  if (!sid) throw reauthRequired();
  const row = (await getDb().prepare('SELECT reauth_at FROM sessions WHERE id = ?').get(sid)) as
    | { reauth_at: number | null }
    | undefined;
  if (!row?.reauth_at || now - Number(row.reauth_at) > REAUTH_WINDOW_MS) throw reauthRequired();
}

export async function markReauthed(sid: string, now = Date.now()): Promise<void> {
  await getDb()
    .prepare('UPDATE sessions SET reauth_at = ?, reauth_password_at = NULL WHERE id = ?')
    .run(now, sid);
}

export async function markPasswordStep(sid: string, now = Date.now()): Promise<void> {
  await getDb().prepare('UPDATE sessions SET reauth_password_at = ? WHERE id = ?').run(now, sid);
}

export async function passwordStepFresh(sid: string, now = Date.now()): Promise<boolean> {
  const row = (await getDb().prepare('SELECT reauth_password_at FROM sessions WHERE id = ?').get(sid)) as
    | { reauth_password_at: number | null }
    | undefined;
  return !!row?.reauth_password_at && now - Number(row.reauth_password_at) <= REAUTH_CODE_WINDOW_MS;
}
