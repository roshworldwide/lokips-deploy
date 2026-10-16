/**
 * Cache mode: keep answering while the database is unreachable (product design,
 * 2026-10-16 — "a sense of no downtime").
 *
 * Live (normal). Every 200 JSON GET under /api/v1 is remembered in process
 * memory (server.ts's onSend hook). Every 10 minutes (TTL_MS) the database is
 * probed; if it answers, entries not refreshed during that window are dropped,
 * so the cache is always the last 10 minutes of real answers. It is not emptied
 * wholesale: an outage a second after a flush would find nothing to serve.
 *
 * Cache mode. The first sign the database is unreachable — a request failing
 * with [isDbUnavailable] (server.ts's error handler) or a failed probe — calls
 * [tripDb]. From then on no /api/v1 request waits on the database: a GET with a
 * remembered answer gets it (200 + `X-Lokips-Stale: 1`), anything else a fast
 * 503 (server.ts's `answerFromCache`). The database is probed again after 2s,
 * 4s, 8s … doubling up to the 10-minute TTL; the first probe that succeeds
 * switches back to live, and the TTL clock restarts from there. Nothing ages
 * out in cache mode, however long the outage.
 *
 * Keys are `<session id> <url>`. A response the handler built without a viewer
 * (`req.user` unset — an anonymous request, or a route with no auth) is filed
 * under `-`, and any caller may get it, because any caller could have. A
 * signed-in caller gets their own copy first, then that public one. In cache
 * mode the session can't be re-checked (the check is a query), so only the
 * token's signature picks the copy: a token revoked shortly before the outage
 * could read back what that session was served in its last 10 minutes.
 *
 * ponytail: in-memory and per process — a restart empties it, and a second
 * instance would keep its own copy and its own breaker (server.ts's cron jobs
 * already assume one instance). Move to Redis if this ever runs horizontally.
 */

const TTL_MS = 10 * 60_000;
const FIRST_RETRY_MS = 2_000;
/** UTF-16 units, i.e. ≤ 64 MB. Oldest entries go first past it. */
const MAX_CHARS = 32 * 1024 * 1024;
const PUBLIC = '-';

/** Marks a cached answer — so clients can tell, and so it is never remembered again as fresh. */
export const STALE_HEADER = 'x-lokips-stale';

type Entry = { body: string; at: number };
/** Insertion order = age: `rememberResponse` re-inserts, so the oldest entry is always first. */
const entries = new Map<string, Entry>();
let chars = 0;

let probe: (() => Promise<unknown>) | null = null;
let timer: ReturnType<typeof setTimeout> | null = null;
let down = false;
let retryMs = FIRST_RETRY_MS;

/**
 * Errors that mean "can't reach or use the database", as opposed to a bad
 * query. Postgres SQLSTATE classes 08 (connection), 28 (auth — a rotated
 * password), 53 (out of connections/memory/disk) and 57P0x (shutdown,
 * restart); Node socket and DNS failures; and pg's two connect-timeout
 * messages. 57014 (a statement timeout) is deliberately not here: that's a
 * slow query, and the database is up.
 */
const PG_DOWN = /^(08|28|53|57P0)/;
const NET_DOWN = new Set(['ECONNREFUSED', 'ECONNRESET', 'ETIMEDOUT', 'ENOTFOUND', 'EAI_AGAIN', 'EHOSTUNREACH', 'ENETUNREACH']);

export function isDbUnavailable(err: unknown): boolean {
  const { code, message } = (err ?? {}) as { code?: unknown; message?: unknown };
  if (typeof code === 'string' && (PG_DOWN.test(code) || NET_DOWN.has(code))) return true;
  return typeof message === 'string' && /Connection terminated|timeout exceeded when trying to connect/i.test(message);
}

/** True in cache mode: answer from memory, don't touch the database. */
export function dbDown(): boolean {
  return down;
}

const keyOf = (sid: string | null, url: string) => `${sid ?? PUBLIC} ${url}`;

function drop(key: string): void {
  const e = entries.get(key);
  if (!e) return;
  chars -= e.body.length;
  entries.delete(key);
}

/** A 200 JSON body just served to `sid` (null = built without a viewer) for `url`. */
export function rememberResponse(sid: string | null, url: string, body: string, now = Date.now()): void {
  const key = keyOf(sid, url);
  drop(key);
  entries.set(key, { body, at: now });
  chars += body.length;
  for (const [k] of entries) {
    if (chars <= MAX_CHARS) break;
    drop(k);
  }
}

/** What to serve `sid` for `url` in cache mode: their own copy, else the public one. */
export function staleResponse(sid: string | null, url: string): string | undefined {
  return (sid !== null ? entries.get(keyOf(sid, url))?.body : undefined) ?? entries.get(keyOf(null, url))?.body;
}

function schedule(ms: number, run: () => Promise<void>): void {
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => void run(), ms);
  timer.unref?.();
}

async function reachable(): Promise<boolean> {
  try {
    await probe?.();
    return true;
  } catch {
    return false;
  }
}

/** Live: the TTL boundary. */
async function tick(): Promise<void> {
  const ok = await reachable();
  if (down) return; // a request tripped while the probe was out — the retry chain owns the timer now
  if (!ok) return tripDb();
  const cutoff = Date.now() - TTL_MS;
  for (const [k, e] of entries) {
    if (e.at > cutoff) break;
    drop(k);
  }
  schedule(TTL_MS, tick);
}

/** Cache mode: one backoff probe. */
async function retry(): Promise<void> {
  if (await reachable()) {
    down = false;
    console.warn('[db] reachable again — serving live data');
    schedule(TTL_MS, tick);
    return;
  }
  retryMs = Math.min(retryMs * 2, TTL_MS);
  schedule(retryMs, retry);
}

/** The database just proved unreachable: switch to cache mode and start probing. A no-op if already there. */
export function tripDb(): void {
  if (down) return;
  down = true;
  retryMs = FIRST_RETRY_MS;
  console.error('[db] unreachable — answering from cache until it responds again');
  schedule(retryMs, retry);
}

/** Starts the 10-minute health check. `check` is a trivial query that rejects when the database can't answer. */
export function watchDatabase(check: () => Promise<unknown>): void {
  probe = check;
  if (!down) schedule(TTL_MS, tick);
}
