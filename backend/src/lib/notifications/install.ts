import { getDb } from '../../db.js';
import { setPushSender } from './engine.js';
import { installNotificationTriggers } from './triggers.js';

/**
 * Wiring - called once at boot.
 *
 * Kept separate from `engine.ts` so the engine has no dependency on the push
 * transport: tests install their own sender and assert on what the engine
 * decided, without APNs or FCM anywhere near them. It is also what makes the
 * dry run (section 14) a one-line change rather than a mocking exercise.
 */
export function installNotifications(): void {
  setPushSender(async ({ userId, title, body, type, deepLink, variant, groupKey, notificationId, extra }) => {
    // Imported lazily: pushNotify pulls in the APNs and FCM clients, and the
    // engine must stay importable (and testable) without them.
    const { pushTo } = await import('../pushNotify.js');

    // The engine has already decided this should go out, so the v2 frequency
    // gate inside pushTo must not second-guess it: v3's caps, quiet hours and
    // cooldowns are the authority now. `category: 'dm'` is pushTo's existing
    // bypass for that gate.
    await pushTo(userId, {
      title,
      body,
      type,
      route: deepLink,
      category: 'dm',
      notificationId,
      // iOS collapse-id / Android tag, so a grouped update replaces the
      // earlier push on the phone rather than stacking (section 2.5).
      collapseId: groupKey ?? notificationId,
      variant,
      ...(extra?.conversationId ? { conversationId: extra.conversationId } : {}),
      ...(extra?.deliveryReceipt ? { deliveryReceipt: extra.deliveryReceipt } : {}),
    } as never);

    // pushTo returns void, so "did anyone receive it" is answered by whether
    // the user has a registered device at all. A user with no token is the
    // `no_device_token` case the engine must not spend a daily slot on.
    const row = (await getDb()
      .prepare('SELECT 1 FROM devices WHERE user_id = ? LIMIT 1')
      .get(userId)) as unknown;
    return row ? 1 : 0;
  });

  installNotificationTriggers();
}
