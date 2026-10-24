import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { optionalUser, tryCurrentUserId } from '../auth/middleware.js';
import { parseBody } from '../lib/validate.js';
import { makeId } from '../lib/paginate.js';
import {
  EVENTS,
  RETIRED_EVENTS,
  SIGNED_OUT_ALLOWED,
  isEventName,
  validateProps,
} from '../lib/analytics/catalogue.js';
import { enqueueClientEvent } from '../lib/analytics/track.js';

/**
 * `POST /api/v1/events` - section 4.5 of "Lokips - Event Tracking v3".
 *
 * The apps' batch sink for the things only they can see: screens shown, items
 * viewed, taps that change nothing, durations. Anything that writes data is a
 * server event and is rejected here with `server_only` - that rule is the
 * whole reason v3 exists, because in v2 both sides fired and the numbers
 * double-counted.
 *
 * The response is always 200 with a per-event verdict. A batch is never
 * rejected wholesale: one malformed event out of fifty must not cost the other
 * forty-nine, because the app will simply retry the same batch and lose them
 * again.
 *
 * (The spec writes the path as `/v1/events`; this service mounts everything
 * under `/api/v1`, so it lands at `/api/v1/events`.)
 */

const MAX_EVENTS = 50;
const MAX_BYTES = 64 * 1024;
/** Section 4.5: more than 72 h old or 10 min ahead is treated as clock skew. */
const PAST_LIMIT_MS = 72 * 60 * 60 * 1000;
const FUTURE_LIMIT_MS = 10 * 60 * 1000;

const ClientEvent = z
  .object({
    event_id: z.string().min(1).max(200).optional(),
    event_name: z.string().min(1).max(120),
    occurred_at: z.number().int().optional(),
    anonymous_id: z.string().max(200).nullish(),
    session_id: z.string().max(200).nullish(),
    platform: z.enum(['ios', 'android', 'web']).optional(),
    app_version: z.string().max(60).nullish(),
    props: z.record(z.unknown()).optional(),
    // Accepted and ignored: the server always overrides it with the token's
    // user, so an app cannot attribute events to someone else.
    user_id: z.string().max(200).nullish(),
  })
  .passthrough();

const EventBatchV3 = z.object({ events: z.array(ClientEvent).min(1) });

// ─── Rate limit: 300 events/min per user or anonymous id (section 4.5) ──────
// In-process and approximate on purpose. It exists to stop a looping client
// from filling the table, not to be a billing-grade quota, and a shared store
// would be a new dependency for a counter that resets every minute.
const WINDOW_MS = 60_000;
const MAX_PER_WINDOW = 300;
const windows = new Map<string, { count: number; resetAt: number }>();

function rateLimit(key: string, n: number): boolean {
  const now = Date.now();
  const w = windows.get(key);
  if (!w || now >= w.resetAt) {
    windows.set(key, { count: n, resetAt: now + WINDOW_MS });
    return true;
  }
  if (w.count + n > MAX_PER_WINDOW) return false;
  w.count += n;
  return true;
}

// Unbounded growth would be a slow leak on a busy server.
setInterval(() => {
  const now = Date.now();
  for (const [k, w] of windows) if (now >= w.resetAt) windows.delete(k);
}, WINDOW_MS).unref?.();

const routes: FastifyPluginAsync = async (app) => {
  app.post('/', { preHandler: optionalUser }, async (req, reply) => {
    const raw = req.headers['content-length'];
    const declared = typeof raw === 'string' ? Number(raw) : 0;
    if (Number.isFinite(declared) && declared > MAX_BYTES) {
      return reply.code(413).send({ error: 'PayloadTooLarge', message: 'batch over 64 KB' });
    }

    const body = parseBody(req, EventBatchV3);
    if (body.events.length > MAX_EVENTS) {
      return reply.code(413).send({ error: 'PayloadTooLarge', message: `at most ${MAX_EVENTS} events` });
    }

    const userId = tryCurrentUserId(req);
    const anonForLimit =
      body.events.find((e) => typeof e.anonymous_id === 'string')?.anonymous_id ?? null;
    const limitKey = userId ?? anonForLimit ?? req.ip;
    if (!rateLimit(limitKey, body.events.length)) {
      return reply.code(429).send({ error: 'TooManyRequests', message: 'event rate limit' });
    }

    const now = Date.now();
    const rejected: { index: number; reason: string }[] = [];
    let accepted = 0;

    body.events.forEach((e, index) => {
      const name = e.event_name;

      if (RETIRED_EVENTS.has(name)) {
        // Named rather than lumped in with typos, so the counter can show that
        // an old build is still sending Clubs or Jobs events.
        rejected.push({ index, reason: 'retired_event' });
        return;
      }
      if (!isEventName(name)) {
        rejected.push({ index, reason: 'unknown_event' });
        return;
      }
      if (EVENTS[name].source === 'server') {
        rejected.push({ index, reason: 'server_only' });
        return;
      }
      if (!userId && !SIGNED_OUT_ALLOWED.has(name)) {
        rejected.push({ index, reason: 'auth_required' });
        return;
      }
      if (!userId && !e.anonymous_id) {
        rejected.push({ index, reason: 'anonymous_id_required' });
        return;
      }

      const checked = validateProps(name, e.props ?? {});
      if (!checked.ok) {
        rejected.push({ index, reason: checked.reason });
        return;
      }

      // A device clock that is wrong would otherwise bury the event in a past
      // partition or park it in the future. Keep it, correct the time, and
      // mark it so a report can tell corrected rows apart.
      let occurredAt = typeof e.occurred_at === 'number' ? e.occurred_at : now;
      const props = { ...checked.props };
      if (occurredAt < now - PAST_LIMIT_MS || occurredAt > now + FUTURE_LIMIT_MS) {
        occurredAt = now;
        props.clock_skew = true;
      }

      enqueueClientEvent({
        // The app's id is what makes a retried batch idempotent; we only mint
        // one when it did not send one.
        event_id: e.event_id ?? makeId('ev'),
        event_name: name,
        occurred_at: occurredAt,
        received_at: now,
        // Never the body's user_id (section 4.5).
        user_id: userId,
        anonymous_id: e.anonymous_id ?? null,
        session_id: e.session_id ?? null,
        platform: e.platform ?? 'web',
        app_version: e.app_version ?? null,
        source: 'client',
        props,
      });
      accepted++;
    });

    return { accepted, rejected };
  });
};

export default routes;
