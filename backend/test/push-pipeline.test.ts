import { describe, it, expect, vi, beforeEach, beforeAll, afterAll } from 'vitest';

// Drives pushTo() for notification #1..#10 against an in-memory push_log and
// a mocked FCM, and checks the two properties the "pushes stop after 2-3"
// bug violated: (1) a push that no provider accepted must not consume the
// day's cap, and (2) the "Muting us?" nudge must not consume it either.
// The spec's own caps (4/day non-DM, DM bypass) are asserted as-is so a
// future change to them is a deliberate edit of CAPS, not an accident.

type LogRow = { id: string; user_id: string; type: string; category: string; created_at: number };

const h = vi.hoisted(() => ({
  pushLog: [] as Array<{ id: string; user_id: string; type: string; category: string; created_at: number }>,
  devices: [] as Array<{ apns_token: string; platform: string }>,
  notifications: [] as Array<{ is_read: number }>,
  send: vi.fn(),
}));

vi.mock('../src/lib/fcmPush.js', () => ({
  fcmReady: () => true,
  sendFcmPush: (...args: unknown[]) => h.send(...args),
}));

vi.mock('../src/db.js', () => ({
  getDb: () => ({
    prepare: (sql: string) => ({
      get: async (...a: unknown[]) => {
        const [userId] = a as [string, ...unknown[]];
        if (sql.includes('FROM users')) return { is_internal: 0, push_muted: 0, is_bot: userId === 'bot1' ? 1 : 0 };
        if (sql.includes('FROM push_log') && sql.includes("NOT IN ('dm', 'unopened_nudge')")) {
          const since = a[1] as number;
          return {
            c: h.pushLog.filter(
              (r) => r.user_id === userId && !['dm', 'unopened_nudge'].includes(r.category) && r.created_at > since,
            ).length,
          };
        }
        if (sql.includes('FROM push_log') && sql.includes('AND type = ?')) {
          const [, type, since] = a as [string, string, number];
          return h.pushLog.find((r) => r.user_id === userId && r.type === type && r.created_at > since) ? 1 : undefined;
        }
        if (sql.includes('FROM push_log') && sql.includes("category = 'unopened_nudge'")) {
          return h.pushLog.find((r) => r.category === 'unopened_nudge') ? 1 : undefined;
        }
        if (sql.includes('FROM push_log') && sql.includes('category IN')) {
          const since = a[1] as number;
          return {
            c: h.pushLog.filter(
              (r) => ['dm', 'likes', 'replies', 'reposts', 'follows'].includes(r.category) && r.created_at > since,
            ).length,
          };
        }
        if (sql.includes('FROM push_log') && sql.includes('category = ?')) {
          const [, category, since] = a as [string, string, number];
          return { c: h.pushLog.filter((r) => r.user_id === userId && r.category === category && r.created_at > since).length };
        }
        throw new Error(`unmocked get: ${sql}`);
      },
      all: async () => {
        if (sql.includes('FROM devices')) return h.devices;
        if (sql.includes('SELECT is_read FROM notifications')) return h.notifications.slice(-3).reverse();
        throw new Error(`unmocked all: ${sql}`);
      },
      run: async (...a: unknown[]) => {
        if (sql.startsWith('INSERT INTO push_log')) {
          const [id, user_id, type, category, created_at] = a as [string, string, string, string, number];
          h.pushLog.push({ id, user_id, type, category, created_at });
        } else if (sql.startsWith('DELETE FROM devices')) {
          const dead = a[0] as string[];
          h.devices = h.devices.filter((d) => !dead.includes(d.apns_token));
        }
        return { changes: 1, lastInsertRowid: 0 };
      },
    }),
  }),
  outsideTransaction: (fn: () => Promise<void>) => fn(),
}));

let pushTo: (u: string, p: Record<string, unknown>) => Promise<void>;
const events: Array<Record<string, unknown>> = [];

beforeAll(async () => {
  vi.useFakeTimers({ toFake: ['Date'] }); // real timers: the nudge is fire-and-forget
  vi.spyOn(console, 'log').mockImplementation((line: unknown) => {
    if (typeof line === 'string' && line.startsWith('{"evt":"push.')) events.push(JSON.parse(line));
  });
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  ({ pushTo } = await import('../src/lib/pushNotify.js'));
});

// singleFork: later test files run in this same process — give the real clock
// back, or their JS Date stays in 2026-01-01 while Postgres now() does not.
afterAll(() => {
  vi.useRealTimers();
});

beforeEach(() => {
  vi.setSystemTime(new Date('2026-01-01T06:00:00Z')); // 11:30 IST — each case starts outside quiet hours
  h.pushLog.length = 0;
  h.notifications.length = 0;
  h.devices = [{ apns_token: 'android-token-1', platform: 'android' }];
  h.send.mockReset();
  h.send.mockResolvedValue({ ok: true, messageId: 'projects/lokips/messages/1' });
  events.length = 0;
});

/** Let a detached (`void`) promise chain such as the nudge settle. */
const settle = () => new Promise((r) => setTimeout(r, 20));
const evts = (evt: string) => events.filter((e) => e.evt === evt);
const sentLog = (): LogRow[] => h.pushLog.filter((r) => r.category !== 'unopened_nudge');

describe('push pipeline — notification #1..#10', () => {
  it('DMs bypass every cap: 10 events × 2 devices → 20 provider calls, 10 push_log rows, 10 push.sent lines', async () => {
    h.devices.push({ apns_token: 'android-token-2', platform: 'android' }); // second phone, same account
    for (let i = 1; i <= 10; i++) {
      await pushTo('u1', { title: 'dm', body: `#${i}`, type: 'message', category: 'dm', notificationId: `ntf_${i}` });
    }
    expect(h.send).toHaveBeenCalledTimes(20); // every device, every time
    expect(sentLog()).toHaveLength(10); // one push_log row per push, not per device
    expect(evts('push.sent').every((e) => e.accepted === 2 && e.attempted === 2)).toBe(true);
    expect(evts('push.sent')).toHaveLength(10);
    expect(evts('push.gated')).toHaveLength(0);
    // Correlation: every attempt line names the notification row it announces.
    expect(evts('push.sent').map((e) => e.notificationId)).toEqual(Array.from({ length: 10 }, (_, i) => `ntf_${i + 1}`));
    // A device is only ever logged as a hash, never the raw token.
    expect(JSON.stringify(events)).not.toContain('android-token-1');
    expect(evts('push.provider_response')[0]).toMatchObject({ provider: 'fcm', ok: true, messageId: 'projects/lokips/messages/1' });
  });

  it('engagement pushes: 4/day hard cap holds (spec), and every gated push says why instead of vanishing', async () => {
    // Ten engagement events across one day (08:00 → 21:30 IST, 1.5h apart),
    // every consecutive pair a different type so no per-type cooldown
    // applies: the ONLY thing that can stop them is the daily hard cap.
    const types = ['like', 'reply', 'repost', 'follow', 'like_batch', 'reply_batch', 'repost_batch', 'follow_batch', 'like', 'reply'];
    const cats = ['likes', 'replies', 'reposts', 'follows', 'likes', 'replies', 'reposts', 'follows', 'likes', 'replies'];
    for (let i = 0; i < 10; i++) {
      vi.setSystemTime(new Date('2026-01-01T02:30:00Z').getTime() + i * 90 * 60 * 1000); // 08:00 IST + 1.5h·i
      await pushTo('u1', { title: 't', body: 'b', type: types[i], category: cats[i], notificationId: `ntf_${i + 1}` });
    }
    // #1-#4 sent, #5-#10 blocked by the rolling-24h hard cap — that is the spec.
    expect(evts('push.sent').map((e) => e.notificationId)).toEqual(['ntf_1', 'ntf_2', 'ntf_3', 'ntf_4']);
    expect(evts('push.gated').map((e) => [e.notificationId, e.reason])).toEqual(
      ['ntf_5', 'ntf_6', 'ntf_7', 'ntf_8', 'ntf_9', 'ntf_10'].map((id) => [id, 'hard_cap_4_per_day']),
    );
  });

  it('a provider rejection is NOT a sent push: no push_log row, cap untouched, next event still goes out', async () => {
    h.send.mockResolvedValueOnce({ ok: false, prune: false, reason: '503', status: 503, detail: 'Service Unavailable' });
    await pushTo('u1', { title: 't', body: 'b', type: 'like', category: 'likes', notificationId: 'ntf_1' });
    expect(sentLog()).toHaveLength(0);
    expect(evts('push.failed')[0]).toMatchObject({ notificationId: 'ntf_1', reason: 'provider_rejected' });
    expect(evts('push.provider_response')[0]).toMatchObject({ ok: false, status: 503, error: '503', detail: 'Service Unavailable' });

    // Same type, seconds later: the 2h `like` cooldown must not have started.
    vi.setSystemTime(Date.now() + 5_000);
    await pushTo('u1', { title: 't', body: 'b', type: 'like', category: 'likes', notificationId: 'ntf_2' });
    expect(evts('push.sent').map((e) => e.notificationId)).toEqual(['ntf_2']);
    expect(sentLog()).toHaveLength(1);
  });

  it('UNREGISTERED prunes the token, is logged, and a user with no devices consumes nothing', async () => {
    h.send.mockResolvedValueOnce({ ok: false, prune: true, reason: 'unregistered', status: 404 });
    await pushTo('u1', { title: 't', body: 'b', type: 'like', category: 'likes' });
    expect(h.devices).toHaveLength(0);
    expect(evts('push.tokens_pruned')).toHaveLength(1);
    expect(sentLog()).toHaveLength(0);

    await pushTo('u1', { title: 't', body: 'b', type: 'reply', category: 'replies' });
    expect(evts('push.failed').at(-1)).toMatchObject({ reason: 'no_devices' });
    expect(h.send).toHaveBeenCalledTimes(1); // no token → no provider call
    expect(sentLog()).toHaveLength(0);
  });

  it('the "Muting us?" nudge neither fires off unread rows alone nor eats one of the 4 daily slots', async () => {
    // Three unread engagement rows exist before ANY push went out (the
    // common case: most rows are batched/capped and never pushed).
    h.notifications.push({ is_read: 0 }, { is_read: 0 }, { is_read: 0 });
    await pushTo('u1', { title: 't', body: 'b', type: 'like', category: 'likes' });
    await settle();
    expect(h.pushLog.filter((r) => r.category === 'unopened_nudge')).toHaveLength(0); // one push ≠ "3 unopened in a row"

    // Two more sent pushes → 3 sent + 3 unread → nudge fires exactly once…
    vi.setSystemTime(Date.now() + 3 * 60 * 60 * 1000);
    await pushTo('u1', { title: 't', body: 'b', type: 'reply', category: 'replies' });
    vi.setSystemTime(Date.now() + 3 * 60 * 60 * 1000);
    await pushTo('u1', { title: 't', body: 'b', type: 'repost', category: 'reposts' });
    await settle();
    expect(h.pushLog.filter((r) => r.category === 'unopened_nudge')).toHaveLength(1);

    // …and the 4th real push of the day still goes out: the nudge did not
    // count toward the hard cap (previously it silently made the cap 3).
    vi.setSystemTime(Date.now() + 3 * 60 * 60 * 1000);
    await pushTo('u1', { title: 't', body: 'b', type: 'follow', category: 'follows' });
    expect(evts('push.sent').map((e) => e.type)).toEqual(['like', 'reply', 'repost', 'follow']);
  });

  it('never pushes to a bot account — gated as bot_account, DMs and transactional included', async () => {
    for (const category of ['likes', 'dm', 'transactional']) {
      await pushTo('bot1', { title: 't', body: 'b', type: 'like', category });
    }
    expect(h.send).not.toHaveBeenCalled();
    expect(sentLog()).toHaveLength(0);
    expect(evts('push.gated').map((e) => e.reason)).toEqual(['bot_account', 'bot_account', 'bot_account']);
  });
});
