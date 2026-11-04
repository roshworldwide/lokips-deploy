import { EventEmitter } from 'node:events';
import type { FastifyRequest } from 'fastify';
import { getDb, outsideTransaction } from '../../db.js';
import { makeId } from '../paginate.js';
import { EVENTS, isEventName, validateProps, type EventName } from './catalogue.js';

/**
 * `trackServer()` - section 4.4 of "Lokips - Event Tracking v3".
 *
 * The one function every server write path calls after its transaction
 * commits. Three properties matter more than anything else here:
 *
 *   1. **It never throws.** Analytics must not be able to fail a user's
 *      request. Every path out of this module swallows its own errors.
 *   2. **It never waits.** Events go into an in-memory buffer and are written
 *      by a timer, off the request path, so the user's response is not held
 *      behind an INSERT.
 *   3. **It is called after commit, never inside the transaction.** A rolled
 *      back write must leave no event behind, and an event buffered inside a
 *      transaction that later aborts would be a lie that survives the rollback.
 *
 * `is_internal` and `is_bot` are stamped at flush time from the users table,
 * never from anything a caller passed. Every report excludes staff and house
 * accounts, so these two flags decide whether a number is real.
 */

export interface TrackedEvent {
  event_id: string;
  event_name: EventName;
  occurred_at: number;
  received_at: number;
  user_id: string | null;
  anonymous_id: string | null;
  session_id: string | null;
  platform: string;
  app_version: string | null;
  source: 'server' | 'client';
  is_internal: boolean;
  is_bot: boolean;
  props: Record<string, unknown>;
}

/** A buffered event, before the flush stamps the account flags onto it. */
type PendingEvent = Omit<TrackedEvent, 'is_internal' | 'is_bot'>;

/**
 * The notification engine (Notifications v3) subscribes to this. In-process on
 * purpose: a second bus would be a second thing to operate, and the engine
 * runs in the same service. If the backend ever runs notification workers
 * separately, this is the seam to replace with the existing queue.
 */
export const eventBus = new EventEmitter();
// A trigger that throws must not take the emitting request down with it.
eventBus.setMaxListeners(100);

const FLUSH_MS = 2000;
const FLUSH_AT = 200;
/** Dropped rather than grown without bound if the database is unreachable. */
const MAX_BUFFER = 10_000;

let buffer: PendingEvent[] = [];
let timer: NodeJS.Timeout | null = null;
let flushing = false;

/** Counters surfaced in the logs (section 4.6). */
const rejected = new Map<string, number>();
let droppedForBackpressure = 0;

export function rejectionCounts(): Record<string, number> {
  return Object.fromEntries(rejected);
}

function countRejection(reason: string): void {
  rejected.set(reason, (rejected.get(reason) ?? 0) + 1);
}

// ─── Account flags, cached ───────────────────────────────────────────────────
// Looked up per distinct user per flush, cached for 5 minutes. Without the
// cache a busy minute would re-read the same row hundreds of times; with it,
// flipping someone to internal takes at most 5 minutes to show up in reports,
// which is the trade the spec asks for.

const FLAG_TTL_MS = 5 * 60 * 1000;
const flagCache = new Map<string, { is_internal: boolean; is_bot: boolean; at: number }>();

async function loadFlags(userIds: string[]): Promise<Map<string, { is_internal: boolean; is_bot: boolean }>> {
  const now = Date.now();
  const out = new Map<string, { is_internal: boolean; is_bot: boolean }>();
  const missing: string[] = [];
  for (const id of userIds) {
    const hit = flagCache.get(id);
    if (hit && now - hit.at < FLAG_TTL_MS) out.set(id, { is_internal: hit.is_internal, is_bot: hit.is_bot });
    else missing.push(id);
  }
  if (missing.length === 0) return out;

  const placeholders = missing.map(() => '?').join(', ');
  const rows = (await getDb()
    .prepare(`SELECT id, is_internal, is_bot FROM users WHERE id IN (${placeholders})`)
    .all(...missing)) as { id: string; is_internal: number | null; is_bot: number | null }[];
  for (const r of rows) {
    const flags = { is_internal: r.is_internal === 1, is_bot: r.is_bot === 1 };
    flagCache.set(r.id, { ...flags, at: now });
    out.set(r.id, flags);
  }
  // A user id with no row (deleted between the event and the flush) stays
  // absent, and defaults to false below - a real user's event is never
  // silently reclassified as internal.
  return out;
}

/** Test seam: forget cached flags so a test can flip a user mid-run. */
export function __clearFlagCache(): void {
  flagCache.clear();
}

// ─── Buffer and flush ────────────────────────────────────────────────────────

function schedule(): void {
  if (timer) return;
  timer = setTimeout(() => {
    timer = null;
    void flush();
  }, FLUSH_MS);
  // Never hold the process open just to flush analytics.
  timer.unref?.();
}

export async function flush(): Promise<void> {
  if (flushing || buffer.length === 0) return;
  flushing = true;
  const batch = buffer;
  buffer = [];
  try {
    const userIds = [...new Set(batch.map((e) => e.user_id).filter((v): v is string => !!v))];
    const flags = await loadFlags(userIds);

    // Written outside any caller's transaction: a flush that joined one could
    // be rolled back by unrelated work, and analytics must not be able to
    // abort a user's transaction either.
    await outsideTransaction(async () => {
      const ins = getDb().prepare(
        `INSERT INTO analytics_events
           (event_id, event_name, occurred_at, received_at, user_id, anonymous_id,
            session_id, platform, app_version, source, is_internal, is_bot, props)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT DO NOTHING`,
      );
      for (const e of batch) {
        const f = e.user_id ? flags.get(e.user_id) : undefined;
        await ins.run(
          e.event_id,
          e.event_name,
          e.occurred_at,
          e.received_at,
          e.user_id,
          e.anonymous_id,
          e.session_id,
          e.platform,
          e.app_version,
          e.source,
          f?.is_internal ?? false,
          f?.is_bot ?? false,
          JSON.stringify(e.props),
        );
      }
    });
  } catch (err) {
    // Losing analytics is strictly better than failing requests or crashing a
    // worker. Log loudly and move on.
    console.error('[analytics] flush failed, dropped', batch.length, 'events:', err);
  } finally {
    flushing = false;
    if (buffer.length > 0) schedule();
  }
}

function enqueue(e: PendingEvent): void {
  if (buffer.length >= MAX_BUFFER) {
    droppedForBackpressure++;
    if (droppedForBackpressure % 1000 === 1) {
      console.error('[analytics] buffer full, dropping events:', droppedForBackpressure);
    }
    return;
  }
  buffer.push(e);
  if (buffer.length >= FLUSH_AT) void flush();
  else schedule();
}

function headerOf(req: FastifyRequest | undefined, name: string): string | null {
  const v = req?.headers?.[name.toLowerCase()];
  if (typeof v === 'string') return v.slice(0, 200);
  if (Array.isArray(v) && typeof v[0] === 'string') return v[0].slice(0, 200);
  return null;
}

/**
 * Exported as `platformFromRequest` for the legacy ingest route, which has to
 * decide a platform for an envelope that predates the field. One heuristic,
 * one place: if the UA matching ever changes, both routes change with it.
 */
export function platformFrom(req: FastifyRequest | undefined): string {
  const explicit = headerOf(req, 'X-Lokips-Platform');
  if (explicit && ['ios', 'android', 'web'].includes(explicit)) return explicit;
  const ua = (headerOf(req, 'user-agent') ?? '').toLowerCase();
  if (ua.includes('lokips-ios') || ua.includes('cfnetwork')) return 'ios';
  if (ua.includes('lokips-android') || ua.includes('okhttp')) return 'android';
  if (ua) return 'web';
  // No request at all: a scheduled job (section 4.2).
  return 'server';
}

/**
 * Emit a server event. Call AFTER the transaction commits.
 *
 * Synchronous and fire-and-forget by design - callers must not have to await
 * analytics, and an `await` here would put a database write on the request
 * path, which is exactly what the buffer exists to avoid.
 */
export function trackServer(
  name: EventName,
  userId: string | null,
  props: Record<string, unknown> = {},
  req?: FastifyRequest,
): void {
  try {
    if (!isEventName(name)) {
      countRejection('unknown_event');
      return;
    }
    if (EVENTS[name].source !== 'server') {
      // A client event emitted server-side would double-count against the
      // app's own copy of it.
      countRejection('client_only');
      return;
    }
    const checked = validateProps(name, props);
    if (!checked.ok) {
      countRejection(checked.reason);
      console.warn(`[analytics] dropped ${name}: ${checked.reason}`);
      return;
    }
    const now = Date.now();
    const event: PendingEvent = {
      event_id: makeId('ev'),
      event_name: name,
      occurred_at: now,
      received_at: now,
      user_id: userId,
      anonymous_id: null,
      session_id: headerOf(req, 'X-Lokips-Session'),
      platform: platformFrom(req),
      app_version: headerOf(req, 'X-Lokips-App-Version'),
      source: 'server',
      props: checked.props,
    };
    enqueue(event);

    // The notification engine listens here. Wrapped because a trigger that
    // throws must not reach the write path that emitted the event.
    try {
      eventBus.emit(name, event);
    } catch (err) {
      console.error(`[analytics] listener for ${name} threw:`, err);
    }
  } catch (err) {
    console.error('[analytics] trackServer failed (swallowed):', err);
  }
}

/**
 * Used by `POST /v1/events` for already-validated client events.
 *
 * Emits on `eventBus` as well as buffering, because admin automations trigger
 * on client events too — "Left Edit profile", "Left Drops", "Opened the app",
 * "Opened a Drop event" are all app-sent (admin spec 8.2, and 8.3 says the
 * matcher runs "when an event is stored, from `trackServer()` **or**
 * `POST /v1/events`"). Before this, the bus only ever saw server events, so
 * five of the twelve triggers could never have fired.
 *
 * `is_internal` and `is_bot` are not known until the flush stamps them, so
 * listeners get `false` for both here and must re-check the account
 * themselves. The automation matcher does exactly that; it is also why a
 * client event may only ever trigger a message to the SAME user (8.3), so a
 * faked event cannot reach anyone else.
 */
export function enqueueClientEvent(e: PendingEvent): void {
  enqueue(e);
  try {
    eventBus.emit(e.event_name, { ...e, is_internal: false, is_bot: false } as TrackedEvent);
  } catch (err) {
    // A listener that throws must not fail the ingest request.
    console.error(`[analytics] client listener for ${e.event_name} threw:`, err);
  }
}

/** Flush and stop the timer - for graceful shutdown and tests. */
export async function shutdownAnalytics(): Promise<void> {
  if (timer) {
    clearTimeout(timer);
    timer = null;
  }
  await flush();
}

export { platformFrom as platformFromRequest };
