import { getDb } from '../db.js';
import { AdminError } from './app.js';
import type { AdminIdentity } from './session.js';

/**
 * The portal's Test button — sections 7.6 and 8.4.
 *
 * Sends one push to the member's **own** Lokips account, so they can see the
 * copy on a real phone before scheduling it for everyone.
 *
 * Three things make this deliberately not a normal send:
 *
 *  - **It skips the caps.** Testing a campaign must not spend one of the
 *    member's five daily slots, and must not be blocked because they already
 *    received two nudges today.
 *  - **It writes no in-app row and no `automation_run`.** A test is not an
 *    event in the product's history.
 *  - **It is marked `is_test`**, so every report leaves it out (admin spec 3).
 *    Without that flag, one developer testing a campaign shows up in the
 *    delivery numbers for it.
 *
 * It therefore calls the push transport directly rather than going through
 * `notify()`, whose entire job is the gating this needs to avoid.
 */
export async function sendTestPush(
  actor: AdminIdentity,
  opts: { title: string; body: string; deepLink: string; kind: 'campaign' | 'automation'; sourceId: string },
): Promise<void> {
  const db = getDb();

  const row = await db
    .prepare('SELECT lokips_user_id FROM admin_users WHERE id = ?')
    .get<{ lokips_user_id: string | null }>(actor.id);

  // Section 7.6's exact wording. Developers set the link in the database for
  // now, so the message has to say who to ask.
  if (!row?.lokips_user_id) {
    throw new AdminError(
      400,
      'Link your Lokips account to get test pushes. Ask a developer to set it.',
    );
  }

  const target = await db
    .prepare('SELECT id FROM users WHERE id = ? AND deleted_at IS NULL')
    .get<{ id: string }>(row.lokips_user_id);
  if (!target) {
    throw new AdminError(
      400,
      'The Lokips account linked to you no longer exists. Ask a developer to fix it.',
    );
  }

  const hasDevice = await db
    .prepare('SELECT 1 AS ok FROM devices WHERE user_id = ? LIMIT 1')
    .get<{ ok: number }>(target.id);
  if (!hasDevice) {
    // Distinct from "no account linked": the fix is different, and a silent
    // success here is why test buttons get a reputation for doing nothing.
    throw new AdminError(400, 'Sign in to the Lokips app on your phone first, then try again.');
  }

  // Imported lazily: pushNotify pulls in the APNs and FCM clients.
  const { pushTo } = await import('../lib/pushNotify.js');
  await pushTo(target.id, {
    title: opts.title,
    body: opts.body,
    type: opts.kind,
    route: opts.deepLink,
    // pushTo's existing bypass for the v2 frequency gate — a test must not be
    // swallowed by caps that exist for real sends.
    category: 'dm',
  } as never);

  // Positional args, and it returns void rather than a promise — it buffers
  // and flushes on its own schedule.
  const { trackServer } = await import('../lib/analytics/track.js');
  trackServer('notification_sent', target.id, {
    notification_id: `test_${opts.sourceId}`,
    type: opts.kind,
    category: 'capped_nudge',
    variant: 'A',
    dry_run: false,
    // Every report leaves test sends out (admin spec 3). Without this flag one
    // developer checking their copy shows up as delivery.
    is_test: true,
    source_id: opts.sourceId,
  });
}
