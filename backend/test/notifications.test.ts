import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { makeApp, signup, type TestUser } from './helpers.js';
import { getDb } from '../src/db.js';
import { notify, setPushSender, istDate } from '../src/lib/notifications/engine.js';
import { flush } from '../src/lib/analytics/track.js';

/**
 * The engine tests from section 13 of "Lokips - Notifications v3" that need
 * real rows: the cap, its splits, concurrency, quiet hours, grouping, the
 * never-send rules and Opinions anonymity on the stored row.
 *
 * These require `NOTIF_V3=true` and a Postgres. The rule table's own
 * consistency and the IST boundaries are asserted without a database in
 * `notificationRules.test.ts`.
 */
describe('notification engine', () => {
  let app: FastifyInstance;
  let user: TestUser;
  let actor: TestUser;
  /** Every push the engine decided to send, in order. */
  let sent: { userId: string; title: string; body: string; type: string; groupKey: string | null }[];

  beforeAll(async () => {
    app = await makeApp();
    user = await signup(app);
    actor = await signup(app);
    // The engine is transport-agnostic; the test installs its own sender and
    // asserts on decisions rather than on APNs.
    setPushSender(async (p) => {
      sent.push({ userId: p.userId, title: p.title, body: p.body, type: p.type, groupKey: p.groupKey });
      return 1;
    });
  });
  afterAll(async () => {
    await app.close();
  });

  beforeEach(async () => {
    sent = [];
    const db = getDb();
    await db.prepare('DELETE FROM notification_daily_counters').run();
    await db.prepare('DELETE FROM notification_last_sent').run();
    await db.prepare('DELETE FROM nudge_log').run();
    await db.prepare('DELETE FROM notifications').run();
  });

  const counters = async (userId: string) =>
    (await getDb()
      .prepare('SELECT capped_total, nudges, reengage FROM notification_daily_counters WHERE user_id = ? AND ist_date = ?')
      .get(userId, istDate())) as { capped_total: number; nudges: number; reengage: number } | undefined;

  const rows = async (userId: string) =>
    (await getDb()
      .prepare('SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at')
      .all(userId)) as Record<string, unknown>[];

  // ── 13.1 the cap ───────────────────────────────────────────────────────────

  it('suppresses the 6th capped push of the day but still lists it in-app', async () => {
    const results = [];
    for (let i = 0; i < 6; i++) {
      results.push(
        await notify({
          type: 'post_views_milestone',
          recipientId: user.user.id,
          objectId: `post_${i}`,
          ids: { postId: `post_${i}` },
          vars: { count: '100', post_snippet: 'a post' },
        }),
      );
    }
    expect(results.filter((r) => r.delivered === 'sent')).toHaveLength(5);
    const sixth = results[5];
    expect(sixth.delivered).toBe('suppressed');
    expect(sixth.reason).toBe('daily_cap');
    // Capped ACTIVITY still reaches the in-app list even when the push is
    // refused (section 2.3) - that is the whole point of the distinction.
    expect((await rows(user.user.id)).length).toBe(6);
  });

  // ── 13.2 the splits ────────────────────────────────────────────────────────

  it('allows at most 2 nudges and 1 re-engagement inside the 5', async () => {
    const n1 = await notify({ type: 'nudge_first_post_d2', recipientId: user.user.id });
    const n2 = await notify({ type: 'nudge_first_post_d5', recipientId: user.user.id });
    const n3 = await notify({ type: 'nudge_first_post_d8', recipientId: user.user.id });
    expect([n1.delivered, n2.delivered]).toEqual(['sent', 'sent']);
    expect(n3.reason).toBe('nudge_cap');

    const r1 = await notify({ type: 'reengage_d3', recipientId: user.user.id });
    const r2 = await notify({ type: 'reengage_d7', recipientId: user.user.id });
    expect(r1.delivered).toBe('sent');
    expect(r2.reason).toBe('reengage_cap');

    // Activity can still use what is left of the five.
    const a = await notify({
      type: 'post_views_milestone', recipientId: user.user.id,
      objectId: 'p_x', ids: { postId: 'p_x' }, vars: { count: '500', post_snippet: 's' },
    });
    expect(a.delivered).toBe('sent');
    expect((await counters(user.user.id))?.capped_total).toBe(4);
  });

  // ── 13.3 exempt is unlimited ───────────────────────────────────────────────

  it('never counts exempt pushes against the cap', async () => {
    const res = await app.inject({
      method: 'POST', url: '/api/v1/posts', headers: actor.auth, payload: { content: 'a post' },
    });
    const postId = res.json().post.id as string;

    for (let i = 0; i < 30; i++) {
      await notify({
        type: 'post_like', recipientId: user.user.id, actorId: actor.user.id,
        objectType: 'post', objectId: postId, ids: { postId },
        vars: { name: 'Aarav', post_snippet: 'a post' },
      });
    }
    // Nothing suppressed by the cap, and the capped counter never moved.
    expect(await counters(user.user.id)).toBeUndefined();
  });

  // ── 13.4 concurrency ───────────────────────────────────────────────────────

  it('sends exactly 5 when 10 capped events fire at once', async () => {
    const results = await Promise.all(
      Array.from({ length: 10 }, (_, i) =>
        notify({
          type: 'post_views_milestone', recipientId: user.user.id,
          objectId: `concurrent_${i}`, ids: { postId: `concurrent_${i}` },
          vars: { count: '100', post_snippet: 's' },
        }),
      ),
    );
    // The counter is claimed in one statement, so ten racing callers
    // serialise on the row instead of all reading "0 so far".
    expect(results.filter((r) => r.delivered === 'sent')).toHaveLength(5);
    expect((await counters(user.user.id))?.capped_total).toBe(5);
  });

  // ── 13.6 quiet hours ───────────────────────────────────────────────────────

  it('holds a capped push during quiet hours but lets an exempt one through', async () => {
    const hourIST = Number(new Date(Date.now() + 5.5 * 3600_000).getUTCHours());
    const quietNow = hourIST >= 0 && hourIST < 8;
    const capped = await notify({
      type: 'post_views_milestone', recipientId: user.user.id,
      objectId: 'p_q', ids: { postId: 'p_q' }, vars: { count: '100', post_snippet: 's' },
    });
    if (quietNow) {
      expect(capped.reason).toBe('quiet_hours');
      // In-app only, and the slot is not spent.
      expect(await counters(user.user.id)).toBeUndefined();
    } else {
      expect(capped.delivered).toBe('sent');
    }
    // Exempt ignores quiet hours entirely, whatever the clock says.
    const exempt = await notify({
      type: 'post_like', recipientId: user.user.id, actorId: actor.user.id,
      objectType: 'post', objectId: 'p_q2', ids: { postId: 'p_q2' },
      vars: { name: 'Aarav', post_snippet: 's' },
    });
    expect(exempt.delivered).toBe('sent');
  });

  // ── 2.5 grouping ───────────────────────────────────────────────────────────

  it('collapses repeat exempt events into one updated row', async () => {
    const common = {
      type: 'post_like' as const, recipientId: user.user.id, actorId: actor.user.id,
      objectType: 'post', objectId: 'p_group', ids: { postId: 'p_group' },
      vars: { name: 'Aarav', post_snippet: 'a post' },
    };
    const first = await notify(common);
    const second = await notify(common);
    const third = await notify(common);

    expect(first.delivered).toBe('sent');
    expect(second.delivered).toBe('grouped');
    expect(third.delivered).toBe('grouped');
    // One row in the list, counting three - not three rows.
    const list = (await rows(user.user.id)).filter((r) => r.group_key === 'like:post:p_group');
    expect(list).toHaveLength(1);
    expect(list[0].group_count).toBe(3);
    expect(list[0].variant).toBe('grouped');
  });

  // ── 13.8 never send ────────────────────────────────────────────────────────

  it('never notifies the actor about their own action', async () => {
    const r = await notify({
      type: 'post_like', recipientId: user.user.id, actorId: user.user.id,
      objectType: 'post', objectId: 'p_self', ids: { postId: 'p_self' },
      vars: { name: 'Me', post_snippet: 's' },
    });
    expect(r.reason).toBe('self_action');
    expect(await rows(user.user.id)).toHaveLength(0);
  });

  it('never notifies an internal or bot account', async () => {
    const staff = await signup(app);
    await getDb().prepare('UPDATE users SET is_internal = 1 WHERE id = ?').run(staff.user.id);
    const r = await notify({
      type: 'post_like', recipientId: staff.user.id, actorId: actor.user.id,
      objectType: 'post', objectId: 'p_i', ids: { postId: 'p_i' },
      vars: { name: 'Aarav', post_snippet: 's' },
    });
    expect(r.reason).toBe('internal_or_bot');
  });

  it('never notifies about a deleted object', async () => {
    const r = await notify({
      type: 'post_like', recipientId: user.user.id, actorId: actor.user.id,
      objectType: 'post', objectId: 'p_gone', ids: { postId: 'p_gone' },
      objectDeleted: true, vars: { name: 'Aarav', post_snippet: 's' },
    });
    expect(r.reason).toBe('object_deleted');
  });

  it('respects a preference that is switched off', async () => {
    await getDb()
      .prepare(
        `INSERT INTO notification_prefs (user_id, likes, updated_at) VALUES (?, false, ?)
         ON CONFLICT (user_id) DO UPDATE SET likes = false`,
      )
      .run(user.user.id, Date.now());
    const r = await notify({
      type: 'post_like', recipientId: user.user.id, actorId: actor.user.id,
      objectType: 'post', objectId: 'p_pref', ids: { postId: 'p_pref' },
      vars: { name: 'Aarav', post_snippet: 's' },
    });
    expect(r.reason).toBe('user_pref');
    // The in-app row is still written: preferences control push (section 2.8).
    expect((await rows(user.user.id)).length).toBe(1);
    await getDb().prepare('DELETE FROM notification_prefs WHERE user_id = ?').run(user.user.id);
  });

  // ── 13.7 Opinions anonymity, on the stored row ─────────────────────────────

  it('stores no actor and nothing identifying for topic_opinion', async () => {
    await notify({
      type: 'topic_opinion',
      recipientId: user.user.id,
      // Even when the caller hands one over, the engine must not keep it.
      actorId: actor.user.id,
      objectType: 'topic',
      objectId: 't_anon',
      ids: { topicId: 't_anon', opinionId: 'o_anon' },
      vars: { topic: 'L.GenZvoice', opinion_snippet: 'an honest take' },
    });
    const row = (await rows(user.user.id))[0];
    expect(row.actor_id).toBeNull();
    const whole = JSON.stringify(row).toLowerCase();
    expect(whole).not.toContain(actor.user.id.toLowerCase());
    expect(whole).not.toContain('opnion');
  });

  // ── 13.11 nudges send once ever ────────────────────────────────────────────

  it('sends each nudge step at most once, ever', async () => {
    const first = await notify({ type: 'nudge_first_post_d2', recipientId: user.user.id });
    expect(first.delivered).toBe('sent');
    await getDb().prepare('DELETE FROM notification_daily_counters').run();
    const again = await notify({ type: 'nudge_first_post_d2', recipientId: user.user.id });
    expect(again.reason).toBe('duplicate');
  });

  // ── in-app types are never pushed ──────────────────────────────────────────

  it('writes in-app types to the list and never pushes them', async () => {
    const before = sent.length;
    const r = await notify({
      type: 'inapp_low_reach', recipientId: user.user.id,
      objectId: 'p_reach', ids: { postId: 'p_reach' },
    });
    expect(r.delivered).toBe('inapp_only');
    expect(sent.length).toBe(before);
    expect((await rows(user.user.id))[0].push_status).toBe('inapp_only');
  });

  // ── 13.12 tracking ─────────────────────────────────────────────────────────

  it('emits notification_created and notification_sent, and suppressed with a reason', async () => {
    await notify({
      type: 'post_like', recipientId: user.user.id, actorId: actor.user.id,
      objectType: 'post', objectId: 'p_track', ids: { postId: 'p_track' },
      vars: { name: 'Aarav', post_snippet: 's' },
    });
    await notify({
      type: 'post_like', recipientId: user.user.id, actorId: user.user.id,
      objectType: 'post', objectId: 'p_track2', ids: { postId: 'p_track2' },
      vars: { name: 'Me', post_snippet: 's' },
    });
    await flush();
    const names = (await getDb()
      .prepare(`SELECT event_name, props FROM analytics_events WHERE event_name LIKE 'notification_%'`)
      .all()) as { event_name: string; props: Record<string, unknown> }[];
    expect(names.some((n) => n.event_name === 'notification_created')).toBe(true);
    expect(names.some((n) => n.event_name === 'notification_sent')).toBe(true);
    const sup = names.find((n) => n.event_name === 'notification_suppressed');
    expect(sup?.props.reason).toBe('self_action');
  });
});
