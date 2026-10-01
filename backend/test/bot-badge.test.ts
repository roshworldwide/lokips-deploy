import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { makeApp, signup, type TestUser } from './helpers.js';
import { insertPost, PERSONAS_JSON } from './bots-helpers.js';
import { getDb } from '../src/db.js';
import { refreshBotBadge } from '../src/bots/badge.js';
import { seedPersonas } from '../src/bots/seed.js';
import { CAMPAIGNS, runCampaign } from '../src/lib/campaigns.js';
import { runPostLowReachCheck } from '../src/lib/notifCrons.js';

const BASE = '/api/v1';
const DAY_MS = 24 * 60 * 60 * 1000;

type Json = Record<string, any>;

let app: FastifyInstance;
let human: TestUser; // owns the posts the bot engages with
let other: TestUser; // a second real account, for contrast
let bot: TestUser; // an ordinary signup flagged is_bot = 1

const get = async (url: string, who?: TestUser): Promise<Json> => {
  const res = await app.inject({ method: 'GET', url: `${BASE}${url}`, headers: who?.auth });
  expect(res.statusCode, url).toBe(200);
  return res.json();
};
const post = async (url: string, who: TestUser, payload?: Json): Promise<Json> => {
  const res = await app.inject({ method: 'POST', url: `${BASE}${url}`, headers: who.auth, ...(payload ? { payload } : {}) });
  expect(res.statusCode, `${url}: ${res.body}`).toBeLessThan(300);
  return res.json();
};
const createPost = async (who: TestUser, content: string) => (await post('/posts', who, { content })).post.id as string;

/** Flip bot_settings and make the cache see it now rather than within 30s. */
const settings = async (fields: { show_bot_badge?: number; badge_label?: string }) => {
  const keys = Object.keys(fields);
  await getDb()
    .prepare(`UPDATE bot_settings SET ${keys.map((k) => `${k} = ?`).join(', ')} WHERE id = 1`)
    .run(...Object.values(fields));
  await refreshBotBadge(true);
};

beforeAll(async () => {
  app = await makeApp();
  human = await signup(app, { name: 'Real Person' });
  other = await signup(app, { name: 'Other Person' });
  bot = await signup(app, { name: 'Cricket Desk' });
  await getDb().prepare('UPDATE users SET is_bot = 1 WHERE id = ?').run(bot.user.id);
});
afterAll(async () => {
  await app.close();
});

describe('the badge ships switched off', () => {
  it('leaves a bot looking like any other account until show_bot_badge is turned on', async () => {
    const row = await getDb().prepare('SELECT show_bot_badge FROM bot_settings WHERE id = 1').get<Json>();
    expect(row?.show_bot_badge).toBe(0);
    await refreshBotBadge(true);
    const user = (await get(`/users/${bot.user.username}`, human)).user;
    expect(user).not.toHaveProperty('isBot');
    expect(user).not.toHaveProperty('botLabel');
  });
});

describe('R2 bot badge — every payload a bot can appear in', () => {
  let humanPost: string;
  let botPost: string;
  let conversationId: string;

  beforeAll(async () => {
    await settings({ show_bot_badge: 1 });
    humanPost = await createPost(human, 'Chai and a test match, the perfect Sunday');
    botPost = await createPost(bot, 'Scorecard update zebracrossing from the desk');
    await post(`/posts/${humanPost}/like`, bot);
    await post(`/posts/${humanPost}/replies`, bot, { content: 'Great pick for the XI' });
    await post(`/posts/${humanPost}/like`, other);
    await post(`/posts/${humanPost}/replies`, other, { content: 'Agreed' });
    await post(`/follows/${bot.user.id}`, human);
    conversationId = (await post('/conversations', human, { targetUserId: bot.user.id })).conversationId;
    await post(`/blocks/${bot.user.id}`, other);
    await post(`/mutes/${bot.user.id}`, other);
  });

  it('marks bot posts with authorIsBot / authorBotLabel, and leaves human posts without the keys', async () => {
    const b = (await get(`/posts/${botPost}`, human)).post;
    expect(b).toMatchObject({ authorIsBot: true, authorBotLabel: 'Automated' });
    const h = (await get(`/posts/${humanPost}`, human)).post;
    expect(h).not.toHaveProperty('authorIsBot');
    expect(h).not.toHaveProperty('authorBotLabel');

    // Every post surface shares decoratePosts: spot-check the feed, a
    // profile's posts and post search.
    const feed = (await get('/feed', human)).posts as Json[];
    expect(feed.find((p) => p.id === botPost)).toMatchObject({ authorIsBot: true });
    // A feed leaves out the viewer's own posts: read the human post from the bot's.
    const inBotFeed = ((await get('/feed', bot)).posts as Json[]).find((p) => p.id === humanPost);
    expect(inBotFeed).toBeDefined();
    expect(inBotFeed).not.toHaveProperty('authorIsBot');
    const byUser = (await get(`/posts/by-user/${bot.user.id}`, human)).posts as Json[];
    expect(byUser[0]).toMatchObject({ id: botPost, authorIsBot: true, authorBotLabel: 'Automated' });
    const found = (await get('/search?q=zebracrossing&type=posts', human)).posts as Json[];
    expect(found.map((p) => p.id)).toEqual([botPost]);
    expect(found[0].authorIsBot).toBe(true);
  });

  it('marks bot replies, not human ones', async () => {
    const replies = (await get(`/posts/${humanPost}/replies`, human)).replies as Json[];
    const byBot = replies.find((r) => r.userId === bot.user.id)!;
    const byHuman = replies.find((r) => r.userId === other.user.id)!;
    expect(byBot).toMatchObject({ authorIsBot: true, authorBotLabel: 'Automated' });
    expect(byHuman).not.toHaveProperty('authorIsBot');
    expect((await get(`/replies/${byBot.id}`)).reply.authorIsBot).toBe(true);
  });

  it('marks bot profiles and every user list they appear in', async () => {
    const profile = (await get(`/users/${bot.user.username}`, human)).user;
    expect(profile).toMatchObject({ isBot: true, botLabel: 'Automated' });
    expect((await get(`/users/${human.user.username}`, other)).user).not.toHaveProperty('isBot');
    expect((await get('/auth/me', bot)).user).toMatchObject({ isBot: true, botLabel: 'Automated' });
    expect((await get('/auth/me', human)).user).not.toHaveProperty('isBot');

    // Search strips `_`, so match on the display name, not the test handle.
    const people = (await get('/search?q=Cricket%20Desk&type=users', human)).users as Json[];
    expect(people.find((u) => u.id === bot.user.id)).toMatchObject({ isBot: true });
    const typeahead = (await get('/users/search?q=Cricket%20Desk', human)).users as Json[];
    expect(typeahead.find((u) => u.id === bot.user.id)).toMatchObject({ isBot: true });

    const following = (await get(`/users/${human.user.id}/following`, human)).users as Json[];
    expect(following.find((u) => u.id === bot.user.id)).toMatchObject({ isBot: true, botLabel: 'Automated' });
    const followers = (await get(`/users/${bot.user.id}/followers`, human)).users as Json[];
    expect(followers.find((u) => u.id === human.user.id)).not.toHaveProperty('isBot');
  });

  it('marks the notification actor at read time, top level, never inside the payload', async () => {
    const rows = (await get('/notifications', human)).notifications as Json[];
    const fromBot = rows.filter((n) => n.actorId === bot.user.id);
    expect(fromBot.map((n) => n.type).sort()).toEqual(['like', 'reply']);
    for (const n of fromBot) {
      expect(n).toMatchObject({ actorIsBot: true, actorBotLabel: 'Automated' });
      expect(n.payload).not.toHaveProperty('isBot');
      expect(n.payload).not.toHaveProperty('actorIsBot');
    }
    const fromHuman = rows.filter((n) => n.actorId === other.user.id);
    expect(fromHuman).toHaveLength(2);
    for (const n of fromHuman) expect(n).not.toHaveProperty('actorIsBot');
    // Nothing is frozen into the stored row.
    const stored = await getDb()
      .prepare('SELECT payload_json FROM notifications WHERE actor_id = ?')
      .all<{ payload_json: string }>(bot.user.id);
    expect(stored).toHaveLength(2);
    for (const r of stored) expect(Object.keys(JSON.parse(r.payload_json)).filter((k) => /bot/i.test(k))).toEqual([]);
  });

  it('marks a bot DM participant, and bots in the block and mute lists', async () => {
    const convo = ((await get('/conversations', human)).conversations as Json[]).find((c) => c.id === conversationId)!;
    expect(convo.participants.find((p: Json) => p.id === bot.user.id)).toMatchObject({ isBot: true, botLabel: 'Automated' });
    expect(convo.participants.find((p: Json) => p.id === human.user.id)).not.toHaveProperty('isBot');
    const thread = await get(`/conversations/${conversationId}/messages`, human);
    expect(thread.participants.find((p: Json) => p.id === bot.user.id)).toMatchObject({ isBot: true });
    expect(thread.participants.find((p: Json) => p.id === human.user.id)).not.toHaveProperty('isBot');

    expect((await get('/blocks', other)).blocked).toEqual([expect.objectContaining({ id: bot.user.id, isBot: true, botLabel: 'Automated' })]);
    expect((await get('/mutes', other)).muted).toEqual([expect.objectContaining({ id: bot.user.id, isBot: true, botLabel: 'Automated' })]);
  });

  it('uses bot_settings.badge_label, falling back to "Automated" for a blank one', async () => {
    await settings({ badge_label: 'AI account' });
    try {
      expect((await get(`/posts/${botPost}`, human)).post.authorBotLabel).toBe('AI account');
      expect((await get(`/users/${bot.user.username}`, human)).user.botLabel).toBe('AI account');
      const replies = (await get(`/posts/${humanPost}/replies`, human)).replies as Json[];
      expect(replies.find((r) => r.userId === bot.user.id)!.authorBotLabel).toBe('AI account');
      const n = ((await get('/notifications', human)).notifications as Json[]).find((x) => x.actorId === bot.user.id)!;
      expect(n.actorBotLabel).toBe('AI account');

      await settings({ badge_label: '   ' });
      expect((await get(`/users/${bot.user.username}`, human)).user.botLabel).toBe('Automated');
    } finally {
      await settings({ badge_label: 'Automated' });
    }
  });

  it('keeps badge_label between 1 and 24 characters', async () => {
    const set = (v: string) => getDb().prepare('UPDATE bot_settings SET badge_label = ? WHERE id = 1').run(v);
    await expect(set('')).rejects.toThrow(/check constraint/);
    await expect(set('x'.repeat(25))).rejects.toThrow(/check constraint/);
    await set('x'.repeat(24));
    await set('Automated');
  });

  it('omits every field while show_bot_badge is off', async () => {
    await settings({ show_bot_badge: 0 });
    try {
      const keys = ['isBot', 'botLabel', 'authorIsBot', 'authorBotLabel', 'actorIsBot', 'actorBotLabel'];
      const clean = (o: Json) => keys.forEach((k) => expect(o, k).not.toHaveProperty(k));
      clean((await get(`/posts/${botPost}`, human)).post);
      clean(((await get(`/posts/${humanPost}/replies`, human)).replies as Json[]).find((r) => r.userId === bot.user.id)!);
      clean((await get(`/users/${bot.user.username}`, human)).user);
      clean((await get('/auth/me', bot)).user);
      for (const n of (await get('/notifications', human)).notifications as Json[]) clean(n);
      const convo = ((await get('/conversations', human)).conversations as Json[]).find((c) => c.id === conversationId)!;
      for (const p of convo.participants as Json[]) clean(p);
      for (const b of (await get('/blocks', other)).blocked as Json[]) clean(b);
      for (const m of (await get('/mutes', other)).muted as Json[]) clean(m);
    } finally {
      await settings({ show_bot_badge: 1 });
    }
    expect((await get(`/posts/${botPost}`, human)).post.authorIsBot).toBe(true);
  });

  it('shows no badge on an anonymised (deactivated) bot reply', async () => {
    await getDb().prepare("UPDATE users SET status = 'deactivated' WHERE id = ?").run(bot.user.id);
    try {
      const replies = (await get(`/posts/${humanPost}/replies`, human)).replies as Json[];
      const r = replies.find((x) => x.userId === bot.user.id)!;
      expect(r.isAuthorUnavailable).toBe(true);
      expect(r).not.toHaveProperty('authorIsBot');
    } finally {
      await getDb().prepare("UPDATE users SET status = 'active' WHERE id = ?").run(bot.user.id);
    }
  });
});

describe('seeded bots never take DMs', () => {
  it('closes messaging on insert, and again on --update, with the setting a person would use', async () => {
    await seedPersonas(PERSONAS_JSON);
    const bots = await getDb()
      .prepare("SELECT id, username, allow_messages, who_can_message FROM users WHERE email LIKE '%@bots.lokips.internal'")
      .all<{ id: string; username: string; allow_messages: number; who_can_message: string }>();
    expect(bots).toHaveLength(12);
    expect(bots.every((b) => b.allow_messages === 1 && b.who_can_message === 'following')).toBe(true);

    // Refused exactly like a person on "People you follow" — bots follow nobody.
    const dm = await app.inject({ method: 'POST', url: `${BASE}/conversations`, headers: human.auth, payload: { targetUserId: bots[0].id } });
    expect(dm.statusCode).toBe(403);
    expect(dm.json().message).toBe(`@${bots[0].username} doesn't allow messages from everyone`);

    // A bot seeded before this rule (or opened up by hand) is closed by --update.
    await getDb().prepare("UPDATE users SET allow_messages = 0, who_can_message = 'everyone' WHERE id = ?").run(bots[0].id);
    await seedPersonas(PERSONAS_JSON, { update: true });
    const again = await getDb()
      .prepare('SELECT allow_messages, who_can_message FROM users WHERE id = ?')
      .get<{ allow_messages: number; who_can_message: string }>(bots[0].id);
    expect(again).toEqual({ allow_messages: 1, who_can_message: 'following' });
  });
});

describe('R3 bot activity stays out of analytics', () => {
  it('dashboard likes / replies and top posts count real accounts only; the post counters still count bots (§15)', async () => {
    const owner = await signup(app);
    const postId = await createPost(owner, 'Measure my reach');
    await post(`/posts/${postId}/like`, other);
    await post(`/posts/${postId}/replies`, other, { content: 'Nice one' });
    await post(`/posts/${postId}/repost`, other);
    await post(`/posts/${postId}/like`, bot);
    await post(`/posts/${postId}/replies`, bot, { content: 'Well said' });

    const dash = await get('/analytics/dashboard', owner);
    expect(dash.overview).toMatchObject({ totalLikes: 1, totalReplies: 1, totalReposts: 1 });
    expect(dash.topPosts).toEqual([expect.objectContaining({ id: postId, likes: 1, replies: 1, reposts: 1 })]);

    // What everyone sees on the post is unchanged.
    expect((await get(`/posts/${postId}`, owner)).post).toMatchObject({ likes: 2, comments: 2, reposts: 1 });
  });

  it('best-time ignores bot likes', async () => {
    const owner = await signup(app);
    const postId = await createPost(owner, 'When do people show up?');
    await post(`/posts/${postId}/like`, bot);
    const onlyBot = await get('/analytics/best-time?days=30', owner);
    expect(onlyBot.sampleSize).toBe(0);
    expect(onlyBot.best).toBeNull();

    await post(`/posts/${postId}/like`, other);
    expect((await get('/analytics/best-time?days=30', owner)).sampleSize).toBe(1);
  });

  it('tool-viewers leaves bot viewers out', async () => {
    const owner = await signup(app);
    const toolId = (await post('/tools', owner, { name: `Tool ${Date.now()}`, tagline: 't', description: 'd', isPublished: true })).tool.id;
    await post(`/tools/${toolId}/view`, other);
    await post(`/tools/${toolId}/view`, bot);
    const ids = ((await get('/analytics/tool-viewers?days=30', owner)).viewers as Json[]).map((v) => v.id);
    expect(ids).toContain(other.user.id);
    expect(ids).not.toContain(bot.user.id);
  });

  it('no campaign ever targets a bot', async () => {
    const aged = Date.now() - 5 * DAY_MS;
    await getDb().prepare('UPDATE users SET created_at = ? WHERE id IN (?, ?)').run(aged, human.user.id, bot.user.id);
    const c = CAMPAIGNS.find((x) => x.id === 'generic_comeback')!;
    await runCampaign(c);
    const sent = await getDb()
      .prepare("SELECT user_id FROM notifications WHERE type = 'campaign' AND user_id IN (?, ?)")
      .all<{ user_id: string }>(human.user.id, bot.user.id);
    expect(sent.map((r) => r.user_id)).toEqual([human.user.id]);
    const ledger = await getDb().prepare('SELECT 1 FROM campaign_sends WHERE user_id = ?').all(bot.user.id);
    expect(ledger).toHaveLength(0);
  });

  it('the low-reach nudge skips bot posts', async () => {
    const at = Date.now() - 25 * 60 * 60 * 1000;
    const real = await insertPost(other.user.id, 'quiet real post', at);
    const fromBot = await insertPost(bot.user.id, 'quiet bot post', at);
    await runPostLowReachCheck();
    const nudged = await getDb()
      .prepare("SELECT post_id FROM notifications WHERE type = 'post_low_reach' AND post_id IN (?, ?)")
      .all<{ post_id: string }>(real, fromBot);
    expect(nudged.map((r) => r.post_id)).toEqual([real]);
  });

  it('bot requests never bump last_active_at', async () => {
    await getDb().prepare('UPDATE users SET last_active_at = NULL WHERE id IN (?, ?)').run(other.user.id, bot.user.id);
    await get('/auth/me', other);
    await get('/auth/me', bot);
    const lastActive = (id: string) =>
      getDb().prepare('SELECT last_active_at FROM users WHERE id = ?').get<{ last_active_at: number | null }>(id);
    // The bump is fire-and-forget; wait for the real account's to land.
    for (let i = 0; i < 50 && (await lastActive(other.user.id))!.last_active_at === null; i++) {
      await new Promise((r) => setTimeout(r, 20));
    }
    expect((await lastActive(other.user.id))!.last_active_at).not.toBeNull();
    expect((await lastActive(bot.user.id))!.last_active_at).toBeNull();
  });
});
