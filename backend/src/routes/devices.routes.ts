import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { getDb } from '../db.js';
import { currentUserId, requireUser } from '../auth/middleware.js';
import { parseBody } from '../lib/validate.js';

/// Device-token registry for push notifications. iOS app POSTs its APNs
/// device token here after authorization is granted; backend stores it
/// in `devices` keyed on (user_id, apns_token). When something interesting
/// happens (someone likes your post, sends a DM, etc.), the matching
/// notification-creation path calls `pushTo(userId, ...)` from
/// `lib/pushNotify.ts` and APNs delivers a banner.
///
/// Android registration would use the same endpoint with `platform="android"`
/// and the FCM token in `apnsToken` — we keep the column name even though
/// the value isn't really "apns" on Android because it's the single token-
/// per-device the OS hands us.

const RegisterBody = z
  .object({
    apnsToken: z.string().min(32).max(256),
    platform: z.enum(['ios', 'android']).default('ios'),
  })
  .strict();

const UnregisterBody = z
  .object({
    apnsToken: z.string().min(32).max(256),
  })
  .strict();

const routes: FastifyPluginAsync = async (app) => {
  app.post('/register', { preHandler: requireUser }, async (req) => {
    const { apnsToken, platform } = parseBody(req, RegisterBody);
    const userId = currentUserId(req);
    const now = Date.now();
    const db = getDb();

    // INSERT OR REPLACE on the UNIQUE(apns_token) column. If the same token
    // was previously bound to a different user (rare, but possible if a
    // device hands phone to someone else and they sign in), this rebinds
    // it to the current user — exactly what we want.
    db.prepare(
      `INSERT INTO devices (user_id, apns_token, platform, created_at, last_seen_at)
       VALUES (@userId, @apnsToken, @platform, @now, @now)
       ON CONFLICT(apns_token) DO UPDATE SET
         user_id = excluded.user_id,
         platform = excluded.platform,
         last_seen_at = excluded.last_seen_at`,
    ).run({ userId, apnsToken, platform, now });

    return { ok: true };
  });

  app.post('/unregister', { preHandler: requireUser }, async (req) => {
    const { apnsToken } = parseBody(req, UnregisterBody);
    const userId = currentUserId(req);
    getDb()
      .prepare('DELETE FROM devices WHERE user_id = ? AND apns_token = ?')
      .run(userId, apnsToken);
    return { ok: true };
  });
};

export default routes;
