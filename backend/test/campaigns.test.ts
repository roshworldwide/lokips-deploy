import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { makeApp, signup, type TestUser } from './helpers.js';
import { getDb } from '../src/db.js';
import { CAMPAIGNS, actionsFor, runCampaign, withinSendWindow, type Campaign } from '../src/lib/campaigns.js';

const BASE = '/api/v1';
const DAY_MS = 24 * 60 * 60 * 1000;

const campaign = (id: string): Campaign => {
  const c = CAMPAIGNS.find((x) => x.id === id);
  if (!c) throw new Error(`no campaign ${id}`);
  return c;
};

/** Campaigns skip accounts younger than two days, so a test user has to age. */
const age = (u: TestUser, days = 5) =>
  getDb().prepare('UPDATE users SET created_at = ? WHERE id = ?').run(Date.now() - days * DAY_MS, u.user.id);

const campaignRows = async (u: TestUser) =>
  (await getDb()
    .prepare("SELECT payload_json FROM notifications WHERE user_id = ? AND type = 'campaign' ORDER BY created_at")
    .all(u.user.id)) as { payload_json: string }[];

const payloads = async (u: TestUser) => (await campaignRows(u)).map((r) => JSON.parse(r.payload_json));

const campaignIds = async (u: TestUser) =>
  (
    (await getDb()
      .prepare("SELECT id FROM notifications WHERE user_id = ? AND type = 'campaign' ORDER BY created_at")
      .all(u.user.id)) as { id: string }[]
  ).map((r) => r.id);

describe('campaign notifications', () => {
  let app: FastifyInstance;
  beforeAll(async () => {
    app = await makeApp();
  });
  afterAll(async () => {
    await app.close();
  });

  it('sends to a matching user, and only to an account past the settle-in window', async () => {
    const fresh = await signup(app);
    // Brand new: matches corporate_view_resume on content, excluded on age.
    expect(await runCampaign(campaign('corporate_view_resume'))).toBeGreaterThanOrEqual(0);
    expect(await payloads(fresh)).toHaveLength(0);

    await age(fresh);
    await runCampaign(campaign('corporate_view_resume'));
    const got = await payloads(fresh);
    expect(got).toHaveLength(1);
    expect(got[0].campaignId).toBe('corporate_view_resume');
    expect(got[0].route).toBe('corporate_view/resume');
    expect(got[0].title).toContain('resume');
    // Every campaign is answerable, and the buttons ride in the payload.
    expect(got[0].actions.map((a: { id: string }) => a.id)).toEqual(['upload_resume', 'dismiss']);
  });

  it('does not repeat a campaign inside its cooldown', async () => {
    const u = await signup(app);
    await age(u);
    await runCampaign(campaign('corporate_view_resume'));
    await runCampaign(campaign('corporate_view_resume'));
    expect(await payloads(u)).toHaveLength(1);
  });

  it('caps every user at one campaign per send slot across all campaigns', async () => {
    const u = await signup(app);
    await age(u);
    await runCampaign(campaign('corporate_view_resume'));
    // Also a match (no tools published, no feed impressions) but blocked by the
    // global gap the first send just wrote.
    await runCampaign(campaign('web_network_upload_project'));
    await runCampaign(campaign('social_feed'));
    expect(await payloads(u)).toHaveLength(1);
  });

  it('respects the campaignNotifications opt-out without touching other notifications', async () => {
    const u = await signup(app);
    await age(u);
    const patched = await app.inject({
      method: 'PATCH',
      url: `${BASE}/users/me`,
      headers: u.auth,
      payload: { campaignNotifications: false },
    });
    expect(patched.statusCode).toBe(200);
    expect(patched.json().user.campaignNotifications).toBe(false);

    await runCampaign(campaign('corporate_view_resume'));
    expect(await payloads(u)).toHaveLength(0);
  });

  it('fills {subject} from the row and skips the user when it is missing', async () => {
    const u = await signup(app);
    await age(u);
    const now = Date.now();
    await getDb()
      .prepare(
        `INSERT INTO tools (id, owner_id, name, slug, is_published, created_at, updated_at)
         VALUES (?, ?, ?, ?, 0, ?, ?)`,
      )
      .run(`tool_${u.user.id}`, u.user.id, 'Zip Cutter', `zip-cutter-${u.user.id}`, now - 10 * DAY_MS, now - 5 * DAY_MS);

    await runCampaign(campaign('draft_tool_idle'));
    const got = await payloads(u);
    expect(got).toHaveLength(1);
    expect(got[0].body).toContain('Zip Cutter');

    // A user with no draft never appears as a candidate, so no body is ever
    // rendered with an empty subject.
    const other = await signup(app);
    await age(other);
    await runCampaign(campaign('draft_tool_idle'));
    expect(await payloads(other)).toHaveLength(0);
  });

  it('lists campaign notifications under filter=updates', async () => {
    const u = await signup(app);
    await age(u);
    await runCampaign(campaign('corporate_view_resume'));
    const res = await app.inject({ method: 'GET', url: `${BASE}/notifications?filter=updates`, headers: u.auth });
    expect(res.statusCode).toBe(200);
    const list = res.json().notifications as { type: string; payload: { title: string } }[];
    expect(list).toHaveLength(1);
    expect(list[0].type).toBe('campaign');
    expect(list[0].payload.title).toBeTruthy();
  });

  it('sends only in the five IST slots — five a day, none overnight', () => {
    const open = (h: number, m = 0) => withinSendWindow(Date.UTC(2026, 0, 1, h, m));
    // 08:00 / 12:00 / 15:00 / 18:00 / 21:00 IST are 02:30 / 06:30 / 09:30 /
    // 12:30 / 15:30 UTC.
    expect(open(2, 30)).toBe(true);
    expect(open(6, 30)).toBe(true);
    expect(open(9, 30)).toBe(true);
    expect(open(12, 30)).toBe(true);
    expect(open(15, 30)).toBe(true);
    // A slot is a whole hour, so a sweep anywhere inside it still fires.
    expect(open(2, 59)).toBe(true);
    // Between slots, and overnight.
    expect(open(4, 30)).toBe(false); // 10:00 IST
    expect(open(20, 0)).toBe(false); // 01:30 IST
    expect(open(1, 0)).toBe(false); // 06:30 IST
    // Exactly five open hours a day, no more.
    const openHours = Array.from({ length: 24 }, (_, h) => open(h, 30)).filter(Boolean);
    expect(openHours).toHaveLength(5);
  });

  it('ships every campaign with a dismiss action last', () => {
    for (const c of CAMPAIGNS) {
      const acts = actionsFor(c);
      expect(acts.length).toBeGreaterThanOrEqual(2);
      expect(acts[acts.length - 1].dismiss).toBe(true);
      // Ids are the analytics key, so duplicates would merge two answers.
      expect(new Set(acts.map((a) => a.id)).size).toBe(acts.length);
    }
  });

  it('never sends a retired campaign, and no live one promises a feed tuned by interests', async () => {
    // video_no_like_nudge said "update your interests, the feed gets better";
    // since the 2026-09-30 feed spec the feed reads no interests at all.
    const u = await signup(app);
    await age(u);
    const now = Date.now();
    const clip = `pst_clip_${u.user.id}`;
    await getDb()
      .prepare(
        `INSERT INTO posts (id, user_id, content, media_json, media_type, created_at)
         VALUES (?, ?, 'clip', '["https://cdn.example.com/c.mp4"]', 'video', ?)`,
      )
      .run(clip, u.user.id, now);
    await getDb().prepare('INSERT INTO post_impressions (post_id, user_id, ts) VALUES (?, ?, ?)').run(clip, u.user.id, now);

    const retired = campaign('video_no_like_nudge');
    expect(retired.retired).toBe(true);
    expect(await runCampaign(retired)).toBe(0);
    expect(await payloads(u)).toHaveLength(0);
    // Not vacuous: the targeting itself still picks this user.
    await runCampaign({ ...retired, retired: undefined });
    expect((await payloads(u)).map((p) => p.campaignId)).toEqual(['video_no_like_nudge']);

    for (const live of CAMPAIGNS.filter((c) => !c.retired)) {
      expect(live.route).not.toBe('profile/interests');
      expect([live.title, live.body, live.altTitle ?? '', live.altBody ?? ''].join(' ')).not.toMatch(/interest/i);
    }
  });

  it('records an action as an analytics event and deep-links the answer', async () => {
    const u = await signup(app);
    await age(u);
    await runCampaign(campaign('web_network_search'));
    const [notif] = await campaignIds(u);

    const res = await app.inject({
      method: 'POST',
      url: `${BASE}/notifications/${notif}/action`,
      headers: u.auth,
      payload: { actionId: 'video' },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().route).toContain('web_network/search');
    expect(res.json().dismissed).toBe(false);

    const ev = (await getDb()
      .prepare("SELECT properties_json FROM analytics_events WHERE event = 'campaign_action' AND user_id = ?")
      .get(u.user.id)) as { properties_json: string };
    const props = JSON.parse(ev.properties_json);
    expect(props.campaign_id).toBe('web_network_search');
    expect(props.action_id).toBe('video');

    // Acting on it reads it.
    const unread = await app.inject({ method: 'GET', url: `${BASE}/notifications/unread-count`, headers: u.auth });
    expect(unread.json().count).toBe(0);
  });

  it('rejects an action the campaign never offered', async () => {
    const u = await signup(app);
    await age(u);
    await runCampaign(campaign('corporate_view_resume'));
    const [notif] = await campaignIds(u);
    const res = await app.inject({
      method: 'POST',
      url: `${BASE}/notifications/${notif}/action`,
      headers: u.auth,
      payload: { actionId: 'video' },
    });
    expect(res.statusCode).toBe(400);
  });

  it('never re-sends a campaign the user dismissed, cooldown or not', async () => {
    const u = await signup(app);
    await age(u);
    await runCampaign(campaign('corporate_view_resume'));
    const [notif] = await campaignIds(u);

    const res = await app.inject({
      method: 'POST',
      url: `${BASE}/notifications/${notif}/action`,
      headers: u.auth,
      payload: { actionId: 'dismiss' },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().dismissed).toBe(true);

    // Age the ledger past both the cooldown and the global gap: only the
    // dismissal is still standing.
    await getDb()
      .prepare('UPDATE campaign_sends SET sent_at = ? WHERE user_id = ?')
      .run(Date.now() - 400 * DAY_MS, u.user.id);
    await runCampaign(campaign('corporate_view_resume'));
    expect(await payloads(u)).toHaveLength(1);

    // Other campaigns are untouched — dismiss is per-campaign, not a blanket
    // opt-out (that is `campaignNotifications`).
    await runCampaign(campaign('web_network_upload_project'));
    expect(await payloads(u)).toHaveLength(2);
  });
});

describe('analytics event ingest', () => {
  let app: FastifyInstance;
  beforeAll(async () => {
    app = await makeApp();
  });
  afterAll(async () => {
    await app.close();
  });

  it('accepts unauthenticated events (the signup funnel starts before a token exists)', async () => {
    const res = await app.inject({
      method: 'POST',
      url: `${BASE}/analytics/events`,
      payload: { events: [{ event: 'signup_started', properties: { session_id: 's1', platform: 'ios' } }] },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().accepted).toBe(1);
    const row = (await getDb()
      .prepare("SELECT session_id, platform, user_id FROM analytics_events WHERE event = 'signup_started'")
      .get()) as { session_id: string; platform: string; user_id: string | null };
    expect(row.session_id).toBe('s1');
    expect(row.platform).toBe('ios');
    expect(row.user_id).toBeNull();
  });

  it('stamps the authenticated user id and drops forbidden properties', async () => {
    const u = await signup(app);
    const res = await app.inject({
      method: 'POST',
      url: `${BASE}/analytics/events`,
      headers: u.auth,
      payload: {
        events: [{ event: 'search_performed', properties: { user_id: 'someone-else', password: 'hunter2', topic: 'ai' } }],
      },
    });
    expect(res.statusCode).toBe(200);
    const row = (await getDb()
      .prepare("SELECT user_id, properties_json FROM analytics_events WHERE event = 'search_performed'")
      .get()) as { user_id: string; properties_json: string };
    expect(row.user_id).toBe(u.user.id);
    const props = JSON.parse(row.properties_json);
    expect(props.user_id).toBe(u.user.id);
    expect(props.password).toBeUndefined();
    expect(props.topic).toBe('ai');
  });

  it('feeds campaign targeting: a recent search disqualifies the web_network_search nudge', async () => {
    const searcher = await signup(app);
    await getDb().prepare('UPDATE users SET created_at = ? WHERE id = ?').run(Date.now() - 5 * DAY_MS, searcher.user.id);
    await app.inject({
      method: 'POST',
      url: `${BASE}/analytics/events`,
      headers: searcher.auth,
      payload: { events: [{ event: 'search_performed', properties: { topic: 'video' } }] },
    });

    const quiet = await signup(app);
    await getDb().prepare('UPDATE users SET created_at = ? WHERE id = ?').run(Date.now() - 5 * DAY_MS, quiet.user.id);

    await runCampaign(campaign('web_network_search'));
    expect(await payloads(searcher)).toHaveLength(0);
    expect(await payloads(quiet)).toHaveLength(1);
  });
});
