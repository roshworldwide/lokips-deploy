import { API_BASE_URL, getAuthToken } from './apiClient';

/**
 * The web's client-event sender — `POST /api/v1/events`, the v3 batch sink.
 *
 * Why this exists: the web app sent no client events at all. Every number the
 * admin portal builds from one was therefore permanently "Not live yet" —
 * daily, weekly and monthly active users among them, because
 * `lib/adminMetrics.ts` defines all three as distinct users with a
 * `session_started` event. The server-side events (likes, follows, posts) were
 * arriving the whole time, which made the gap look like a reporting bug rather
 * than a missing sender.
 *
 * Deliberately small, and deliberately not a dependency:
 *
 *  - **Only client events belong here.** Anything that writes data is a server
 *    event and the sink rejects it with `server_only` — that rule is why v3
 *    exists, since in v2 both sides fired and every count doubled.
 *  - **It never throws and never blocks.** A analytics failure must not break
 *    a page, so everything is fire-and-forget behind a catch. Tracking is not
 *    worth one broken render.
 *  - **No queue, no retry, no batching timer.** Those are the parts that leak
 *    memory and fire twice under React Strict Mode. If a `session_started` is
 *    lost to a flaky network, the next session sends another one; the apps'
 *    own senders are the ones that need to be careful.
 */

/** The envelope the sink accepts (routes/events.routes.ts). */
interface ClientEvent {
  event_name: string;
  occurred_at: number;
  anonymous_id: string | null;
  session_id: string | null;
  platform: 'web';
  props?: Record<string, unknown>;
}

const ANON_KEY = 'lokips_anon_id';
const SESSION_KEY = 'lokips_session_id';
/** A session ends after this much inactivity, matching the apps' definition. */
const SESSION_IDLE_MS = 30 * 60 * 1000;
const SESSION_SEEN_KEY = 'lokips_session_seen_at';

function randomId(prefix: string): string {
  const rand =
    typeof crypto !== 'undefined' && 'randomUUID' in crypto
      ? crypto.randomUUID()
      : Math.random().toString(36).slice(2) + Date.now().toString(36);
  return `${prefix}_${rand}`;
}

/**
 * A stable per-browser id, so signed-out sessions are still one visitor rather
 * than one visitor per page load. Not an identifier of a person: it never
 * leaves this browser except on these events, and the server overrides
 * `user_id` from the token regardless.
 */
function anonymousId(): string | null {
  try {
    let id = localStorage.getItem(ANON_KEY);
    if (!id) {
      id = randomId('anon');
      localStorage.setItem(ANON_KEY, id);
    }
    return id;
  } catch {
    // Private windows and blocked storage: send without one.
    return null;
  }
}

/** The current session id, starting a new one after 30 minutes idle. */
function sessionId(): { id: string | null; isNew: boolean } {
  try {
    const now = Date.now();
    const seen = Number(sessionStorage.getItem(SESSION_SEEN_KEY) ?? 0);
    let id = sessionStorage.getItem(SESSION_KEY);
    const stale = !id || !seen || now - seen > SESSION_IDLE_MS;
    if (stale) {
      id = randomId('ses');
      sessionStorage.setItem(SESSION_KEY, id);
    }
    sessionStorage.setItem(SESSION_SEEN_KEY, String(now));
    return { id, isNew: stale };
  } catch {
    return { id: null, isNew: true };
  }
}

/** Fire-and-forget. Never throws, never returns a rejected promise. */
export function trackClient(
  eventName: string,
  props?: Record<string, unknown>,
  sid?: string | null,
): void {
  try {
    const event: ClientEvent = {
      event_name: eventName,
      occurred_at: Date.now(),
      anonymous_id: anonymousId(),
      session_id: sid ?? sessionId().id,
      platform: 'web',
      ...(props ? { props } : {}),
    };
    const token = getAuthToken();
    // `keepalive` so an event sent as the tab closes still goes out.
    void fetch(`${API_BASE_URL}/events`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({ events: [event] }),
      keepalive: true,
    }).catch(() => {
      // Offline, blocked by an extension, or the sink is down. Not this
      // module's problem, and certainly not the page's.
    });
  } catch {
    // Serialisation or storage blew up. Tracking stays silent.
  }
}

/**
 * Start-of-session event. Called once from `main.tsx`.
 *
 * Always `source: 'cold'`. The catalogue's other three values describe ways an
 * app is resumed — from a notification, a deep link, or the background — and
 * the web has none of them: a page load is a cold start whether or not the
 * person has been here before. Guessing 'background_resume' for a returning
 * visitor would put a number in the Growth page that means something else.
 *
 * Guarded so it fires once per session rather than once per load. A reload in
 * the same tab is the same session; sending a second one would not change DAU
 * (distinct users) but would overstate sessions.
 */
export function startSession(): void {
  const { id, isNew } = sessionId();
  if (!isNew) return;
  trackClient('session_started', { source: 'cold' }, id);
}
