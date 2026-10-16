import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * Cache mode's rules (lib/staleCache.ts) — no database: the probe is a stub
 * and time is faked. The module keeps its state at module level, so each test
 * loads a fresh copy.
 */
type StaleCache = typeof import('../src/lib/staleCache.js');
let c: StaleCache;
const S = 1_000;
const MIN = 60 * S;

beforeEach(async () => {
  vi.useFakeTimers();
  vi.setSystemTime(0);
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.resetModules();
  c = await import('../src/lib/staleCache.js');
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

/** A probe whose database is up when `db.up` is, recording when it ran. */
function stubDb(up: boolean) {
  const db = { up, probes: [] as number[] };
  c.watchDatabase(async () => {
    db.probes.push(Date.now());
    if (!db.up) throw Object.assign(new Error('connect ECONNREFUSED'), { code: 'ECONNREFUSED' });
  });
  return db;
}

describe('staleCache', () => {
  it("serves a session its own copy, else the public one — never another session's", () => {
    c.rememberResponse(null, '/api/v1/feed', 'public');
    c.rememberResponse('ses_a', '/api/v1/feed', 'mine');
    c.rememberResponse('ses_a', '/api/v1/notifications', 'a-only');
    expect(c.staleResponse('ses_a', '/api/v1/feed')).toBe('mine');
    expect(c.staleResponse('ses_b', '/api/v1/feed')).toBe('public');
    expect(c.staleResponse(null, '/api/v1/feed')).toBe('public');
    expect(c.staleResponse('ses_b', '/api/v1/notifications')).toBeUndefined();
    expect(c.staleResponse(null, '/api/v1/notifications')).toBeUndefined();
  });

  it('every 10 healthy minutes, drops what was not refreshed in that window', async () => {
    stubDb(true);
    c.rememberResponse(null, '/a', 'old'); // t=0
    await vi.advanceTimersByTimeAsync(5 * MIN);
    c.rememberResponse(null, '/b', 'fresh'); // t=5
    await vi.advanceTimersByTimeAsync(5 * MIN); // tick at t=10
    expect(c.staleResponse(null, '/a')).toBeUndefined();
    expect(c.staleResponse(null, '/b')).toBe('fresh');
    await vi.advanceTimersByTimeAsync(10 * MIN); // tick at t=20
    expect(c.staleResponse(null, '/b')).toBeUndefined();
  });

  it('a failed 10-minute check switches to cache mode on its own', async () => {
    stubDb(false);
    await vi.advanceTimersByTimeAsync(10 * MIN);
    expect(c.dbDown()).toBe(true);
  });

  it('in cache mode, probes with exponential backoff capped at 10 minutes, and switches back when the database answers', async () => {
    const db = stubDb(false);
    c.tripDb();
    expect(c.dbDown()).toBe(true);
    await vi.advanceTimersByTimeAsync(2 * S + 4 * S + 8 * S);
    expect(db.probes).toEqual([2 * S, 6 * S, 14 * S]);

    await vi.advanceTimersByTimeAsync(3 * 60 * MIN);
    const gaps = db.probes.slice(1).map((t, i) => t - db.probes[i]);
    expect(Math.max(...gaps)).toBe(10 * MIN);
    expect(c.dbDown()).toBe(true);

    db.up = true;
    await vi.advanceTimersByTimeAsync(10 * MIN);
    expect(c.dbDown()).toBe(false);
  });

  it('nothing ages out in cache mode; after recovery the 10-minute clock starts again', async () => {
    const db = stubDb(true);
    c.rememberResponse(null, '/a', 'before'); // t=0
    await vi.advanceTimersByTimeAsync(1 * MIN);
    db.up = false;
    c.tripDb();
    await vi.advanceTimersByTimeAsync(60 * MIN); // an hour-long outage
    expect(c.staleResponse(null, '/a')).toBe('before');

    db.up = true;
    await vi.advanceTimersByTimeAsync(10 * MIN); // the next backoff probe succeeds
    expect(c.dbDown()).toBe(false);
    expect(c.staleResponse(null, '/a')).toBe('before'); // not until a full window has passed
    await vi.advanceTimersByTimeAsync(10 * MIN);
    expect(c.staleResponse(null, '/a')).toBeUndefined();
  });

  it('a second trip while in cache mode does not restart the backoff', async () => {
    const db = stubDb(false);
    c.tripDb();
    await vi.advanceTimersByTimeAsync(14 * S); // probes at 2s, 6s, 14s
    c.tripDb();
    await vi.advanceTimersByTimeAsync(16 * S);
    expect(db.probes).toEqual([2 * S, 6 * S, 14 * S, 30 * S]);
  });

  it('tells "database unreachable" from a bad query', () => {
    const down = [
      { code: '28P01' }, // password rotated
      { code: '57P03' }, // starting up
      { code: '53300' }, // too many connections
      { code: '08006' },
      { code: 'ECONNREFUSED' },
      { code: 'ENOTFOUND' },
      new Error('timeout exceeded when trying to connect'),
      new Error('Connection terminated unexpectedly'),
    ];
    const up = [{ code: '42703' }, { code: '57014' }, { code: 'FST_ERR_VALIDATION' }, new Error('boom'), null];
    for (const e of down) expect(c.isDbUnavailable(e), JSON.stringify(e) ?? String(e)).toBe(true);
    for (const e of up) expect(c.isDbUnavailable(e), JSON.stringify(e) ?? String(e)).toBe(false);
  });
});
