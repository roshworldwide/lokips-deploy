/**
 * "Login alerts" (Settings v2: security.login_alerts, on by default): an email
 * when the account is signed in from a device it hasn't been signed in from
 * before — judged by the session's user agent, the only device signal the
 * server has. The account's very first session (signup) never alerts.
 */
import { getDb } from '../db.js';
import { emailProvider } from '../providers/email.js';
import { getSetting } from './settings.js';
import { describeDevice } from './userAgent.js';

/** Call right after a new session is created (`sid`). Never throws. */
export async function maybeLoginAlert(userId: string, sid: string, userAgent: string | null): Promise<void> {
  try {
    if ((await getSetting<boolean>(userId, 'security.login_alerts')) === false) return;
    const db = getDb();
    const earlier = (await db
      .prepare('SELECT user_agent FROM sessions WHERE user_id = ? AND id <> ?')
      .all(userId, sid)) as { user_agent: string | null }[];
    if (earlier.length === 0) return;
    if (earlier.some((s) => (s.user_agent ?? '') === (userAgent ?? ''))) return;
    const u = (await db.prepare('SELECT email, name, username FROM users WHERE id = ?').get(userId)) as
      | { email: string; name: string; username: string }
      | undefined;
    if (!u?.email) return;
    const { device, app } = describeDevice(userAgent);
    const where = [device, app].filter(Boolean).join(' · ') || 'a new device';
    await emailProvider().send({
      to: u.email,
      subject: 'New login to your Lokips account',
      text:
        `Hi ${u.name || u.username},\n\n` +
        `Your Lokips account @${u.username} was just logged in on ${where} (${new Date().toUTCString()}).\n\n` +
        `If this was you, there's nothing to do. If it wasn't, change your password now and log out other devices ` +
        `in Settings → Account → Where you're logged in.\n\n— Lokips`,
    });
  } catch {
    /* an alert failing must never fail the login */
  }
}
