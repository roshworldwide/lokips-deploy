import { describe, it, expect, vi, beforeAll, afterAll } from 'vitest';

// No Postgres, no Apple: both edges are mocked. What this guards is the wiring
// added when iOS push moved to `@parse/node-apn` — the inline APNS_KEY (Fly has
// no file to point APNS_KEY_PATH at), the APNS_PRODUCTION switch, Apple's
// rejection reason being logged in production, and the 410 prune.
const h = vi.hoisted(() => ({
  providerOpts: null as any,
  run: vi.fn(),
}));

vi.mock('@parse/node-apn', () => {
  class Provider {
    constructor(opts: any) {
      h.providerOpts = opts;
    }
    async send() {
      return { failed: [{ status: '410', response: { reason: 'Unregistered' } }] };
    }
  }
  class Notification {}
  return { Provider, Notification, default: { Provider, Notification } };
});

vi.mock('../src/db.js', () => ({
  getDb: () => ({
    prepare: (sql: string) => ({
      all: async () => [{ apns_token: 'dead-token', platform: 'ios' }],
      get: async () => {
        // gate() in pushNotify.ts issues several SELECTs before the actual
        // send — keep this branch SQL-aware so the wiring test exercises the
        // "allowed to send" path rather than being gated by a generic mock.
        if (sql.includes('FROM users')) return { is_internal: false, push_muted: false };
        if (sql.includes('push_log') && sql.includes('COUNT')) return { c: 0 }; // caps: nothing sent yet today/this week
        if (sql.includes('push_log')) return undefined; // cooldown check: no prior send of this type
        return { c: 2 }; // unread badge count
      },
      run: async (...args: unknown[]) => h.run(sql, ...args),
    }),
  }),
  outsideTransaction: (fn: () => Promise<void>) => fn(),
}));

describe('APNs push wiring', () => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  let pushTo: (u: string, p: any) => Promise<void>;

  beforeAll(async () => {
    // pushTo's gate() blocks non-DM pushes during 10PM-8AM IST — pin the
    // clock to a daytime IST hour so this wiring test never flakes on when
    // it happens to run.
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-01-01T06:00:00Z')); // 11:30 IST
    process.env.APNS_KEY = '-----BEGIN PRIVATE KEY-----\ninline\n-----END PRIVATE KEY-----';
    process.env.APNS_KEY_ID = 'KEYID12345';
    process.env.APNS_TEAM_ID = 'TEAMID6789';
    process.env.APNS_BUNDLE_ID = 'com.lokips.ios';
    process.env.APNS_PRODUCTION = 'true';
    ({ pushTo } = await import('../src/lib/pushNotify.js'));
  });
  // singleFork: later test files run in this same process — give the real clock back.
  afterAll(() => {
    vi.useRealTimers();
  });

  it('uses the inline key, honours APNS_PRODUCTION, logs the reason, prunes 410', async () => {
    await pushTo('user-1', { title: 'hi', body: 'there', type: 'like' });

    // Inline key reaches the Provider even with APNS_KEY_PATH unset.
    expect(h.providerOpts.token.key).toContain('BEGIN PRIVATE KEY');
    expect(h.providerOpts.production).toBe(true);

    // Apple's reason is logged regardless of NODE_ENV (vitest runs as 'test').
    const logged = warn.mock.calls.map((c) => c.join(' ')).join('\n');
    expect(logged).toContain('APNs rejected token');
    expect(logged).toContain('Unregistered');

    // 410 Gone → token deleted.
    const del = h.run.mock.calls.find((c) => String(c[0]).startsWith('DELETE FROM devices'));
    expect(del?.[1]).toEqual(['dead-token']);
  });
});
