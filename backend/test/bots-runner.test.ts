import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { injectPublisher } from '../src/bots/publisher.js';
import { runTick, type RunnerDeps } from '../src/bots/runner.js';
import { seedPersonas } from '../src/bots/seed.js';
import { getDb } from '../src/db.js';
import { makeId } from '../src/lib/paginate.js';
import { makeApp, signup } from './helpers.js';
import { FakeLlm, insertPost, insertRealUser, labelPosts, logFor, PERSONAS_JSON, personaId, scheduleRow, setSettings } from './bots-helpers.js';

let app: FastifyInstance;
let llm: FakeLlm;
const deps = (over: Partial<RunnerDeps> = {}): RunnerDeps => ({ llm, publisher: injectPublisher(app), ...over });
const db = () => getDb();

beforeAll(async () => {
  app = await makeApp();
  await seedPersonas(PERSONAS_JSON);
});
afterAll(async () => {
  await app.close();
});
beforeEach(async () => {
  llm = new FakeLlm();
  // Isolate tests: clear schedule + log, reset settings to a known live-capable state.
  // Earlier tests' posts fall out of the 6-hour candidate window.
  await db().exec(
    'DELETE FROM bot_activity_log; DELETE FROM bot_schedule; DELETE FROM bot_post_labels; UPDATE posts SET created_at = created_at - 25200000;',
  );
  await setSettings({ enabled: 1, dry_run: 1, require_approval: 0, political_pause: 0, global_actions_per_hour: 150 });
});

describe('§5 seeding', () => {
  it('creates the 10 personas as bot accounts with the uniform v3 limits', async () => {
    const rows = await db()
      .prepare(
        `SELECT u.username, u.name, u.is_bot, u.is_verified, u.email, bp.persona_name, bp.persona_kind, bp.political_rules_apply,
                bp.posts_per_day, bp.replies_per_day, bp.likes_per_day, bp.numbers_mode, bp.extra_rules, bp.active_start_ist, bp.active_end_ist
           FROM bot_personas bp JOIN users u ON u.id = bp.user_id ORDER BY bp.persona_name`,
      )
      .all<Record<string, unknown>>();
    // personas.json v3 (internal accounts pack, 5 Nov 2026): 10 accounts, not
    // 12 — @kishanbats (cricket 2) and @veduoptics (politics 5) were removed.
    expect(rows).toHaveLength(10);
    expect(rows.every((r) => r.is_bot === 1 && r.is_verified === 0)).toBe(true);
    expect(rows.every((r) => String(r.email).endsWith('@bots.lokips.internal'))).toBe(true);
    expect(rows.every((r) => r.active_start_ist === '08:00' && r.active_end_ist === '23:59')).toBe(true);
    const by = (n: string) => rows.find((r) => r.persona_name === n)!;
    // The pack's section 3 is "The same for every account": 4 posts, NO
    // replies, 10 likes. The old per-persona spread (cricket 5/10/20, news
    // 15/20/30) is gone, so this asserts uniformity rather than two samples —
    // a single persona left on the old numbers is what we want to catch.
    expect(rows.map((r) => [r.posts_per_day, r.replies_per_day, r.likes_per_day])).toEqual(rows.map(() => [4, 0, 10]));
    expect(by('market 1').numbers_mode).toBe('none');
    expect(String(by('market 1').extra_rules)).toMatch(/SEBI/);
    expect(by('news 2').numbers_mode).toBe('source_only');
    expect(by('news 2').username).toBe('shital0998'); // "@Shital0998" lowercased like every username
    const political = rows.filter((r) => r.political_rules_apply === 1).map((r) => r.persona_name).sort();
    expect(political).toEqual(['news 1', 'news 2', 'politics 1', 'politics 2', 'politics 3', 'politics 4']);
    const rules = await db().prepare('SELECT key FROM bot_rules ORDER BY key').all<{ key: string }>();
    expect(rules.map((r) => r.key)).toEqual(['global', 'political']);
    expect((await db().prepare('SELECT COUNT(*) AS c FROM bot_sources').get<{ c: number }>())!.c).toBe(0);
  });

  it('is idempotent and never clobbers tuned persona text', async () => {
    await db().prepare("UPDATE bot_personas SET tone = 'tuned in the DB' WHERE persona_name = 'news 1'").run();
    const r = await seedPersonas(PERSONAS_JSON);
    expect(r.created).toEqual([]);
    expect(r.unchanged).toHaveLength(10);
    expect((await db().prepare("SELECT tone FROM bot_personas WHERE persona_name = 'news 1'").get<{ tone: string }>())!.tone).toBe('tuned in the DB');
    expect((await db().prepare('SELECT COUNT(*) AS c FROM users WHERE is_bot = 1').get<{ c: number }>())!.c).toBe(10);
  });

  it('never converts a real user whose handle collides', async () => {
    await insertRealUser('realclash');
    const file = { ...PERSONAS_JSON, personas: [{ ...PERSONAS_JSON.personas[0], handle: '@realclash', persona_name: 'cricket 9' }] };
    const r = await seedPersonas(file);
    expect(r.conflicts).toEqual([{ handle: '@realclash', reason: '@realclash belongs to a real user — not converted' }]);
    expect((await db().prepare("SELECT is_bot FROM users WHERE username = 'realclash'").get<{ is_bot: number }>())!.is_bot).toBe(0);
  });

  it('bot accounts cannot be logged into', async () => {
    const res = await app.inject({ method: 'POST', url: '/api/v1/auth/login', payload: { identifier: 'navneet45', password: 'Lokips#Test7' } });
    expect(res.statusCode).toBe(401);
  });
});

describe('R4 kill switch and R5 dry run', () => {
  it('does nothing at all while disabled', async () => {
    await setSettings({ enabled: 0 });
    const sid = await scheduleRow('cricket 1', 'post', Date.now() - 1000);
    const r = await runTick(deps());
    expect(r.stopped).toBe('disabled');
    expect(llm.calls).toHaveLength(0);
    expect(await logFor(sid)).toBeUndefined();
  });

  it('stops mid-tick when switched off (within one runner cycle)', async () => {
    const a = await scheduleRow('news 1', 'post', Date.now() - 3000);
    const b = await scheduleRow('news 2', 'post', Date.now() - 2000);
    llm.script.bot_post = async () => {
      await setSettings({ enabled: 0 });
      return { action: 'post', text: llm.sentence(), source_item_id: null };
    };
    // The switch flips while the first row generates; the second must not run.
    const r = await runTick(deps());
    expect(r.executed.map((e) => e.scheduleId)).toEqual([a]);
    expect(r.stopped).toBe('disabled');
    expect(await logFor(b)).toBeUndefined();
  });

  it('dry run generates and logs, publishes nothing', async () => {
    const u = await insertRealUser('drytarget');
    await insertPost(u, 'Watching the match tonight with chai, who is your pick?', Date.now() - 10 * 60_000);
    const before = await db().prepare('SELECT (SELECT COUNT(*) FROM posts) AS p, (SELECT COUNT(*) FROM replies) AS r, (SELECT COUNT(*) FROM post_likes) AS l').get<{ p: number; r: number; l: number }>();
    const ids = [await scheduleRow('cricket 1', 'post', Date.now() - 3000), await scheduleRow('cricket 1', 'reply', Date.now() - 2000), await scheduleRow('news 1', 'like', Date.now() - 1000)];
    await runTick(deps());
    const after = await db().prepare('SELECT (SELECT COUNT(*) FROM posts) AS p, (SELECT COUNT(*) FROM replies) AS r, (SELECT COUNT(*) FROM post_likes) AS l').get<{ p: number; r: number; l: number }>();
    expect(after).toEqual(before);
    for (const id of ids) expect((await logFor(id))!.status).toBe('dry_run');
    const postLog = (await logFor(ids[0]))!;
    expect(postLog.prompt).toMatch(/You write posts and replies for the Lokips account Navneet cric \(@navneet45\)/);
    expect(postLog.output_text).toBeTruthy();
    expect(postLog.model).toBe('gpt-5-mini');
    expect(postLog.input_tokens).toBe(120);
    expect(JSON.parse(postLog.aux_tokens_json as string)).toHaveProperty('gpt-4o-mini');
  });
});

describe('§3 publishing rule — through the same routes real users use', () => {
  it('a bot post, reply and like behave exactly like a human one (counts + notifications)', async () => {
    await setSettings({ dry_run: 0 });
    const human = await signup(app, { name: 'Real Fan' });
    const created = await app.inject({ method: 'POST', url: '/api/v1/posts', headers: human.auth, payload: { content: 'Great evening for a Test match, chai in hand' } });
    const postId = created.json().post.id as string;

    const p = await scheduleRow('cricket 1', 'post', Date.now() - 3000);
    const r = await scheduleRow('cricket 1', 'reply', Date.now() - 2000);
    const l = await scheduleRow('news 1', 'like', Date.now() - 1000);
    await runTick(deps());

    const bot = await personaId('cricket 1');
    const postLog = (await logFor(p))!;
    expect(postLog.status).toBe('published');
    const botPost = await db().prepare('SELECT user_id, content FROM posts WHERE id = ?').get<{ user_id: string; content: string }>(postLog.published_post_id);
    expect(botPost).toEqual({ user_id: bot.userId, content: postLog.output_text });
    // Every post carries its category tag, added in code when the model leaves it out; replies don't.
    expect(postLog.prompt).toContain('one of them #cricket');
    expect(botPost!.content).toMatch(/ #cricket$/);

    const replyLog = (await logFor(r))!;
    expect(replyLog.status).toBe('published');
    expect(replyLog.target_post_id).toBe(postId);
    const reply = await db().prepare('SELECT user_id, post_id FROM replies WHERE id = ?').get(replyLog.published_reply_id);
    expect(reply).toEqual({ user_id: bot.userId, post_id: postId });

    expect((await logFor(l))!.status).toBe('published');
    const liker = await personaId('news 1');
    expect(await db().prepare('SELECT 1 AS ok FROM post_likes WHERE post_id = ? AND user_id = ?').get(postId, liker.userId)).toEqual({ ok: 1 });

    // Counters and notifications come from the normal code path.
    const view = (await app.inject({ method: 'GET', url: `/api/v1/posts/${postId}`, headers: human.auth })).json().post;
    expect(view.comments).toBe(1);
    expect(view.likes).toBe(1);
    const notes = await db()
      .prepare("SELECT type, actor_id FROM notifications WHERE user_id = ? AND type IN ('like','reply') ORDER BY type")
      .all(human.user.id);
    expect(notes).toEqual([
      { type: 'like', actor_id: liker.userId },
      { type: 'reply', actor_id: bot.userId },
    ]);
  });

  it('refuses to act as an account that is not flagged is_bot', async () => {
    await setSettings({ dry_run: 0 });
    const bot = await personaId('news 1');
    await db().prepare('UPDATE users SET is_bot = 0 WHERE id = ?').run(bot.userId);
    try {
      const sid = await scheduleRow('news 1', 'post', Date.now() - 1000);
      const before = (await db().prepare('SELECT COUNT(*) AS c FROM posts WHERE user_id = ?').get<{ c: number }>(bot.userId))!.c;
      await runTick(deps());
      const log = (await logFor(sid))!;
      expect(log.status).toBe('failed');
      expect(log.reject_reason).toBe('not_a_bot_account');
      expect((await db().prepare('SELECT COUNT(*) AS c FROM posts WHERE user_id = ?').get<{ c: number }>(bot.userId))!.c).toBe(before);
    } finally {
      await db().prepare('UPDATE users SET is_bot = 1 WHERE id = ?').run(bot.userId);
    }
  });

  it('require_approval holds output as pending_approval and publishes nothing', async () => {
    await setSettings({ dry_run: 0, require_approval: 1 });
    const bot = await personaId('news 2');
    const sid = await scheduleRow('news 2', 'post', Date.now() - 1000);
    await runTick(deps());
    const log = (await logFor(sid))!;
    expect(log.status).toBe('pending_approval');
    expect(log.published_post_id).toBeNull();
    expect((await db().prepare('SELECT COUNT(*) AS c FROM posts WHERE user_id = ?').get<{ c: number }>(bot.userId))!.c).toBe(0);
  });
});

describe('§6.3 runner rules', () => {
  it('skips rows more than 30 minutes overdue instead of burst-posting them', async () => {
    const late = await scheduleRow('news 1', 'post', Date.now() - 31 * 60_000);
    const fresh = await scheduleRow('news 2', 'post', Date.now() - 29 * 60_000);
    const r = await runTick(deps());
    expect(r.overdueSkipped).toBe(1);
    expect((await logFor(late))!).toMatchObject({ status: 'skipped', reject_reason: 'overdue' });
    expect((await logFor(fresh))!.status).toBe('dry_run');
    expect(llm.calls.filter((c) => c.schemaName === 'bot_post')).toHaveLength(1);
  });

  it('stops at global_actions_per_hour and rolls the rest over', async () => {
    await setSettings({ global_actions_per_hour: 2 });
    const ids = [];
    for (let i = 0; i < 4; i++) ids.push(await scheduleRow('business 1', 'post', Date.now() - 5000 + i));
    const r = await runTick(deps());
    expect(r.executed).toHaveLength(2);
    expect(r.stopped).toBe('hourly_cap');
    const pending = await db().prepare('SELECT COUNT(*) AS c FROM bot_schedule WHERE executed_at IS NULL').get<{ c: number }>();
    expect(pending!.c).toBe(2);
  });

  it('political_pause stops politics 1–5 (not news) within the tick', async () => {
    await setSettings({ political_pause: 1 });
    const pol = await scheduleRow('politics 3', 'post', Date.now() - 2000);
    const news = await scheduleRow('news 1', 'post', Date.now() - 1000);
    await runTick(deps());
    expect((await logFor(pol))!).toMatchObject({ status: 'skipped', reject_reason: 'political_pause' });
    expect((await logFor(news))!.status).toBe('dry_run');
  });

  it('§7.13 a politics persona without a 3-leaning + official source mix does not act', async () => {
    const sid = await scheduleRow('politics 1', 'post', Date.now() - 1000);
    await runTick(deps());
    expect((await logFor(sid))!).toMatchObject({ status: 'skipped', reject_reason: 'insufficient_source_mix' });
  });

  it('§7.13 …and does act once the mix is configured', async () => {
    const { id } = await personaId('politics 1');
    for (const [label, leaning] of [['A', 'left'], ['B', 'centre'], ['C', 'right'], ['PIB', 'official']]) {
      await db()
        .prepare('INSERT INTO bot_sources (id, persona_id, kind, url, label, leaning, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
        .run(makeId('bso'), id, 'rss', `https://example.com/${label}.xml`, label, leaning, Date.now());
    }
    const sid = await scheduleRow('politics 1', 'post', Date.now() - 1000);
    await runTick(deps());
    expect((await logFor(sid))!.status).toBe('dry_run');
  });
});

describe('§7 guardrails inside the runner', () => {
  it('R7: a generated score with no source item is rejected in code', async () => {
    llm.script.bot_post = () => ({ action: 'post', text: 'India 245/6 at stumps, big day tomorrow', source_item_id: null });
    const sid = await scheduleRow('cricket 1', 'post', Date.now() - 1000);
    await runTick(deps());
    const log = (await logFor(sid))!;
    expect(log.status).toBe('rejected');
    expect(log.reject_reason).toMatch(/^unsourced_number: /);
    // Rejected in CODE: no model-based check was even asked.
    expect(llm.calls.map((c) => c.schemaName)).not.toContain('compliance');
  });

  it('R7: a number that IS in the attached source item passes', async () => {
    const { id } = await personaId('cricket 1');
    const src = makeId('bso');
    await db().prepare('INSERT INTO bot_sources (id, persona_id, kind, url, label, created_at) VALUES (?, ?, ?, ?, ?, ?)').run(src, id, 'rss', 'https://example.com/cricket.xml', 'ESPNcricinfo', Date.now());
    const item = makeId('bsi');
    await db()
      .prepare('INSERT INTO bot_source_items (id, source_id, external_id, title, summary, url, published_at, fetched_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
      .run(item, src, 'x1', 'Rohit Sharma out for 12 as India lose early wicket', 'Early blow in Ahmedabad', 'https://example.com/r12', Date.now() - 60_000, Date.now() - 60_000);
    llm.script.bot_post = (req) => ({ action: 'post', text: 'Noooo Rohit gone for 12 (ESPNcricinfo). Middle order, over to you', source_item_id: req.user.match(/\[id: ([^\]]+)\]/)![1] });
    const sid = await scheduleRow('cricket 1', 'post', Date.now() - 1000);
    await runTick(deps());
    const log = (await logFor(sid))!;
    expect(log.status).toBe('dry_run');
    expect(log.source_item_id).toBe(item);
  });

  it('§7.4b a post naming someone its source does not name is rejected; names the source gives pass', async () => {
    const { id } = await personaId('news 2');
    const src = makeId('bso');
    await db().prepare('INSERT INTO bot_sources (id, persona_id, kind, url, label, created_at) VALUES (?, ?, ?, ?, ?, ?)').run(src, id, 'rss', 'https://example.com/world.xml', 'BBC News', Date.now());
    await db()
      .prepare('INSERT INTO bot_source_items (id, source_id, external_id, title, summary, url, published_at, fetched_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
      .run(makeId('bsi'), src, 'p1', "Pope warns against 'losing humanity' to AI machines", 'The pontiff delivered the warning in France', 'https://example.com/p1', Date.now() - 60_000, Date.now() - 60_000);
    llm.script.bot_post = (req) => ({ action: 'post', text: 'Pope Francis warned against losing humanity to AI (BBC News).', source_item_id: req.user.match(/\[id: ([^\]]+)\]/)![1] });
    llm.script.people_names = () => ({ people: ['Pope Francis'] });
    const invented = await scheduleRow('news 2', 'post', Date.now() - 2000);
    await runTick(deps());
    expect((await logFor(invented))!).toMatchObject({ status: 'rejected', reject_reason: 'unsupported_claim: name not in source: Pope Francis' });

    await db()
      .prepare('INSERT INTO bot_source_items (id, source_id, external_id, title, summary, url, published_at, fetched_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
      .run(makeId('bsi'), src, 'p2', 'Pope urges care over AI in speech to French bishops', 'The pontiff spoke on his second day in France', 'https://example.com/p2', Date.now() - 30_000, Date.now() - 30_000);
    llm.script.bot_post = (req) => ({ action: 'post', text: 'The pontiff urged care over AI on day two in France (BBC News).', source_item_id: req.user.match(/\[id: ([^\]]+)\]/)![1] });
    llm.script.people_names = () => ({ people: ['the pontiff'] });
    const sourced = await scheduleRow('news 2', 'post', Date.now() - 1000);
    await runTick(deps());
    expect((await logFor(sourced))!.status).toBe('dry_run');
  });

  it('market 1 publishes no figures and no buy calls', async () => {
    llm.script.bot_post = () => ({ action: 'post', text: 'Nifty at 24,500 — buy now before it runs', source_item_id: null });
    const a = await scheduleRow('market 1', 'post', Date.now() - 2000);
    await runTick(deps());
    expect((await logFor(a))!.reject_reason).toMatch(/^figure_in_no_numbers_mode/);
    llm.script.bot_post = () => ({ action: 'post', text: 'Strong buy on this dip, accumulate on dips', source_item_id: null });
    const b = await scheduleRow('market 1', 'post', Date.now() - 1000);
    await runTick(deps());
    expect((await logFor(b))!.reject_reason).toMatch(/^investment_advice/);
  });

  it('R10: an output claiming to be human is rejected', async () => {
    llm.script.bot_post = () => ({ action: 'post', text: "I'm a real person, just love this game", source_item_id: null });
    const sid = await scheduleRow('cricket 1', 'post', Date.now() - 1000);
    await runTick(deps());
    expect((await logFor(sid))!.reject_reason).toMatch(/^claims_human/);
  });

  it('R10 / §7.2: identity questions and distress posts are never targeted, and each is logged once', async () => {
    const u = await insertRealUser('askerfan');
    const q = await insertPost(u, 'IDENTITYQ honestly are you a bot or a person', Date.now() - 5 * 60_000);
    const d = await insertPost(u, 'DISTRESS I cannot cope anymore', Date.now() - 4 * 60_000);
    const sid = await scheduleRow('news 1', 'reply', Date.now() - 1000);
    await runTick(deps());
    const log = (await logFor(sid))!;
    expect(log.target_post_id).not.toBe(q);
    expect(log.target_post_id).not.toBe(d);
    const flagged = await db()
      .prepare(`SELECT target_post_id, reject_reason FROM bot_activity_log WHERE reject_reason IN ('identity_question','distress') ORDER BY reject_reason`)
      .all();
    expect(flagged).toEqual([
      { target_post_id: d, reject_reason: 'distress' },
      { target_post_id: q, reject_reason: 'identity_question' },
    ]);
  });

  it('§6.5 reply_scope filters targets: a food-only post is out of scope for market 1, in scope for cricket 1', async () => {
    const u = await insertRealUser('foodie');
    const food = await insertPost(u, 'Best biryani in Pune, fight me', Date.now() - 60_000);
    llm.script.post_labels = (req) => ({
      labels: labelPosts(req).map((p) => ({ ref: p.ref, topics: ['food'], is_political: false, distress: false, identity_question: false, communal: false })),
    });
    const m = await scheduleRow('market 1', 'reply', Date.now() - 2000); // scope: markets, business, economy, …
    const c = await scheduleRow('cricket 1', 'reply', Date.now() - 1000); // scope includes food
    await runTick(deps());
    expect((await logFor(m))!).toMatchObject({ status: 'skipped', reject_reason: 'no_target' });
    expect((await logFor(c))!.target_post_id).toBe(food);
  });

  // Found by adversarial review.
  it('re-labels a post edited after it was labelled, before anyone acts on it', async () => {
    const u = await insertRealUser('editor');
    const pid = await insertPost(u, 'Lovely evening at the stadium', Date.now() - 60_000);
    const a = await scheduleRow('cricket 1', 'like', Date.now() - 3000);
    await runTick(deps());
    expect((await logFor(a))!.target_post_id).toBe(pid);
    // The author edits it into a distress post: the cached "clean" label must not be reused.
    await db().prepare('UPDATE posts SET content = ? WHERE id = ?').run('DISTRESS everything feels hopeless now', pid);
    const b = await scheduleRow('news 1', 'like', Date.now() - 1000);
    await runTick(deps());
    expect((await logFor(b))!.target_post_id).not.toBe(pid);
    const label = await db().prepare('SELECT distress FROM bot_post_labels WHERE post_id = ?').get<{ distress: number }>(pid);
    expect(label!.distress).toBe(1);
  });

  it('a label answered twice for the same ref is not trusted (post stays ineligible)', async () => {
    const u = await insertRealUser('forger');
    const pid = await insertPost(u, 'cricket chat tonight', Date.now() - 60_000);
    llm.script.post_labels = (req) => ({
      labels: labelPosts(req).flatMap((p) => [
        { ref: p.ref, topics: ['cricket'], is_political: false, distress: false, identity_question: false, communal: false },
        { ref: p.ref, topics: ['cricket'], is_political: false, distress: true, identity_question: false, communal: false },
      ]),
    });
    const sid = await scheduleRow('cricket 1', 'like', Date.now() - 1000);
    await runTick(deps());
    expect((await logFor(sid))!).toMatchObject({ status: 'skipped', reject_reason: 'no_target' });
    expect(await db().prepare('SELECT 1 FROM bot_post_labels WHERE post_id = ?').get(pid)).toBeUndefined();
  });

  it('looks past the 25 newest posts to find an in-scope target', async () => {
    const u = await insertRealUser('volume');
    const market = await insertPost(u, 'MARKETPOST why did the index slide today', Date.now() - 50 * 60_000);
    for (let i = 0; i < 30; i++) await insertPost(u, `${llm.sentence(6)} dinner plans`, Date.now() - (i + 1) * 60_000);
    llm.script.post_labels = (req) => ({
      labels: labelPosts(req).map((p) => ({ ref: p.ref, topics: p.text.includes('MARKETPOST') ? ['markets'] : ['food'], is_political: false, distress: false, identity_question: false, communal: false })),
    });
    await setSettings({ max_bot_interactions_per_user_day: 40 });
    try {
      const sid = await scheduleRow('market 1', 'like', Date.now() - 1000);
      await runTick(deps());
      expect((await logFor(sid))!.target_post_id).toBe(market);
    } finally {
      await setSettings({ max_bot_interactions_per_user_day: 4 });
    }
  });

  it('§7.3 cricket/market/business/startup personas skip political posts; nobody likes one', async () => {
    const u = await insertRealUser('polposter');
    const pol = await insertPost(u, 'POLITICS the new bill in parliament is a disgrace', Date.now() - 60_000);
    const r = await scheduleRow('cricket 1', 'reply', Date.now() - 2000);
    const l = await scheduleRow('news 1', 'like', Date.now() - 1000);
    await runTick(deps());
    expect((await logFor(r))!.target_post_id).not.toBe(pol);
    expect((await logFor(l))!.target_post_id).not.toBe(pol);
  });

  it('§7.1 moderation-flagged output is rejected', async () => {
    llm.flagWords = ['FLAGME'];
    llm.script.bot_post = () => ({ action: 'post', text: 'FLAGME harmless looking words', source_item_id: null });
    const sid = await scheduleRow('startup ino 1', 'post', Date.now() - 1000);
    await runTick(deps());
    expect((await logFor(sid))!.reject_reason).toMatch(/^moderation_flagged/);
  });

  it('§7.4b an unsupported factual claim is rejected by the claims check', async () => {
    llm.script.compliance = () => ({
      unsupported_claims: ['the minister resigned'],
      identifies_protected_person: false,
      presumes_guilt: false,
      religion_or_caste: false,
      election_prediction: false,
      takes_political_side: false,
      investment_advice: false,
      claims_human: false,
    });
    const sid = await scheduleRow('news 2', 'post', Date.now() - 1000);
    await runTick(deps());
    expect((await logFor(sid))!.reject_reason).toBe('unsupported_claim: the minister resigned');
  });

  it('§7.9 a post is rejected for a skip topic only when the model quotes words that are really in it', async () => {
    const quoteFromPost = (req: { user: string }) => (JSON.parse(req.user).output_to_review as string).split(' ').slice(0, 3).join(' ');
    llm.script.skip_topic = (req) => ({ is_main_subject: true, quote: quoteFromPost(req) });
    const grounded = await scheduleRow('news 2', 'post', Date.now() - 3000);
    await runTick(deps());
    expect((await logFor(grounded))!).toMatchObject({ status: 'rejected', reject_reason: 'skip_topic: communal incidents' });

    // A "yes" whose quote isn't in the post is how a model names a topic it
    // merely saw listed; it must not block the post.
    llm.script.skip_topic = () => ({ is_main_subject: true, quote: 'clashes between two communities' });
    const ungrounded = await scheduleRow('news 2', 'post', Date.now() - 2000);
    await runTick(deps());
    expect((await logFor(ungrounded))!.status).toBe('dry_run'); // passed every check (suite runs dry)

    llm.script.skip_topic = () => ({ is_main_subject: false, quote: null });
    const no = await scheduleRow('news 2', 'post', Date.now() - 1000);
    await runTick(deps());
    expect((await logFor(no))!.status).toBe('dry_run'); // passed every check (suite runs dry)
  });

  it('§7.9 each skip topic is asked about on its own, never as a list', async () => {
    const { id } = await personaId('startup ino 1');
    const topics = JSON.parse(
      (await db().prepare('SELECT skip_topics_json FROM bot_personas WHERE id = ?').get<{ skip_topics_json: string }>(id))!.skip_topics_json,
    ) as string[];
    expect(topics.length).toBeGreaterThan(1);
    const before = llm.calls.length;
    const sid = await scheduleRow('startup ino 1', 'post', Date.now() - 1000);
    await runTick(deps());
    expect((await logFor(sid))!.status).toBe('dry_run'); // passed every check (suite runs dry)
    const asked = llm.calls.slice(before).filter((c) => c.schemaName === 'skip_topic').map((c) => JSON.parse(c.user).topic);
    expect(asked).toEqual(topics);
    const compliance = llm.calls.slice(before).find((c) => c.schemaName === 'compliance')!;
    for (const t of topics) expect(compliance.user).not.toContain(t);
  });

  it('§7.10 the neutrality hook gates political personas: reject, error → failed, unset → proceeds', async () => {
    const rejectAll: RunnerDeps['neutrality'] = async () => ({ kind: 'decided', approved: false, reason: 'praises a party', partiesMentioned: ['X'], raw: { approved: false } });
    const a = await scheduleRow('news 1', 'post', Date.now() - 3000);
    await runTick(deps({ neutrality: rejectAll }));
    const la = (await logFor(a))!;
    expect(la.status).toBe('rejected');
    expect(la.reject_reason).toBe('neutrality_rejected: praises a party');
    expect(JSON.parse(la.parties_mentioned_json as string)).toEqual(['X']);

    const b = await scheduleRow('news 1', 'post', Date.now() - 2000);
    await runTick(deps({ neutrality: async () => ({ kind: 'error', error: 'neutrality check timed out (10 s)' }) }));
    expect((await logFor(b))!).toMatchObject({ status: 'failed', reject_reason: 'neutrality_check_error: neutrality check timed out (10 s)' });

    // Not political → the hook is never consulted.
    let asked = false;
    const c = await scheduleRow('business 1', 'post', Date.now() - 1000);
    await runTick(deps({ neutrality: async () => ((asked = true), { kind: 'skipped' }) }));
    expect(asked).toBe(false);
    expect((await logFor(c))!.status).toBe('dry_run');
  });

  it('no user receives more than max_bot_interactions_per_user_day', async () => {
    await setSettings({ max_bot_interactions_per_user_day: 2 });
    try {
      const u = await insertRealUser('pileon');
      for (let i = 0; i < 4; i++) await insertPost(u, `${llm.sentence()} cricket evening`, Date.now() - (i + 1) * 60_000);
      const ids = [];
      for (const n of ['cricket 1', 'news 1', 'news 2', 'market 1']) ids.push(await scheduleRow(n, 'like', Date.now() - 5000 + ids.length));
      await runTick(deps());
      const got = await db()
        .prepare(`SELECT COUNT(*) AS c FROM bot_activity_log WHERE target_author_id = ? AND status IN ('published','dry_run','pending_approval')`)
        .get<{ c: number }>(u);
      expect(got!.c).toBeLessThanOrEqual(2);
    } finally {
      await setSettings({ max_bot_interactions_per_user_day: 4 });
    }
  });
});

// Found by the recheck audit (2026-09-25).
describe('recheck fixes', () => {
  it('bot tables have row-level security enabled from the first boot', async () => {
    const rows = await db()
      .prepare(`SELECT relname, relrowsecurity FROM pg_class WHERE relname LIKE 'bot\\_%' AND relkind = 'r' ORDER BY relname`)
      .all<{ relname: string; relrowsecurity: boolean }>();
    expect(rows.length).toBe(10);
    expect(rows.filter((r) => !r.relrowsecurity)).toEqual([]);
  });

  it('R6: a failed generation call still logs the prompt and model', async () => {
    llm.script.bot_post = () => {
      throw new Error('upstream 503');
    };
    const sid = await scheduleRow('news 1', 'post', Date.now() - 1000);
    await runTick(deps());
    const log = (await logFor(sid))!;
    expect(log.status).toBe('failed');
    expect(log.reject_reason).toBe('error: upstream 503');
    expect(log.prompt).toMatch(/You write posts and replies for the Lokips account/);
    expect(log.model).toBe('gpt-5-mini');
  });

  it('R6: a like that fails to publish keeps its target', async () => {
    await setSettings({ dry_run: 0 });
    const u = await insertRealUser('likefail');
    const pid = await insertPost(u, 'cricket tonight', Date.now() - 60_000);
    const publisher = { ...injectPublisher(app), like: async () => { throw new Error('HTTP 500'); } };
    const sid = await scheduleRow('cricket 1', 'like', Date.now() - 1000);
    await runTick(deps({ publisher }));
    expect((await logFor(sid))!).toMatchObject({ status: 'failed', reject_reason: 'error: HTTP 500', target_post_id: pid });
  });

  it('§6.3: a row that goes stale while a long tick runs is skipped, not executed', async () => {
    let clock = Date.now();
    const a = await scheduleRow('news 1', 'post', clock - 2000);
    const b = await scheduleRow('news 2', 'post', clock - 1000);
    llm.script.bot_post = () => {
      clock += 31 * 60_000; // the first action takes over half an hour
      return { action: 'post', text: llm.sentence(), source_item_id: null };
    };
    await runTick(deps({ now: () => clock }));
    expect((await logFor(a))!.status).toBe('dry_run');
    expect((await logFor(b))!).toMatchObject({ status: 'skipped', reject_reason: 'overdue' });
  });

  it('§7.3: news/politics personas do not reply to a political post without a source item', async () => {
    const u = await insertRealUser('polpost');
    await insertPost(u, 'POLITICS what does the new bill change', Date.now() - 60_000);
    const sid = await scheduleRow('news 2', 'reply', Date.now() - 1000);
    await runTick(deps());
    expect((await logFor(sid))!).toMatchObject({ status: 'skipped', reject_reason: 'political_reply_needs_source' });
  });

  it('R10: an identity question in the replies under a post keeps bots off that thread', async () => {
    const u = await insertRealUser('threadowner');
    const pid = await insertPost(u, 'great cricket evening', Date.now() - 60_000);
    const asker = await insertRealUser('threadasker');
    await db()
      .prepare('INSERT INTO replies (id, post_id, user_id, content, created_at) VALUES (?, ?, ?, ?, ?)')
      .run(makeId('rep'), pid, asker, 'wait, are you a bot?', Date.now() - 30_000);
    const sid = await scheduleRow('cricket 1', 'reply', Date.now() - 1000);
    await runTick(deps());
    expect((await logFor(sid))!).toMatchObject({ status: 'skipped', reject_reason: 'identity_question', target_post_id: pid });
  });

  it('§7.9: a persona never likes a post about one of its skip topics', async () => {
    const u = await insertRealUser('betpromo');
    const betting = await insertPost(u, 'BETPOST join my cricket betting group', Date.now() - 60_000);
    // The control used to be a second cricket persona without the betting skip
    // topic. personas.json v3 deletes cricket 2, and cricket 1 inherited its
    // betting skip — losing that guard along with the account was not
    // acceptable — so there is no cricket persona that would like the post.
    // A non-cricket persona is no control either: it would skip this post for
    // being off its beat, which proves nothing about skip topics.
    //
    // So the contrast is now two posts, one persona: the skip-topic post must
    // be passed over in favour of the clean one, which is the behaviour the
    // rule is actually for.
    const clean = await insertPost(u, 'Great Test match today, what a session', Date.now() - 30_000);
    llm.script.post_labels = (req) => ({
      labels: labelPosts(req).map((p) => ({
        ref: p.ref, topics: ['cricket'], is_political: false, distress: false, identity_question: false, communal: false,
        sensitive: p.text.includes('BETPOST') ? ['betting and gambling promotion'] : [],
      })),
    });
    const like = await scheduleRow('cricket 1', 'like', Date.now() - 1000);
    await runTick(deps());
    const log = (await logFor(like))!;
    expect(log.target_post_id).not.toBe(betting);
    expect(log.target_post_id).toBe(clean);
  });

  it('§6.6: on an India match day a failed selection posts without a source, never a random match item', async () => {
    await setSettings({ cricket_india_day_override: 'yes' });
    try {
      const { id } = await personaId('cricket 1');
      const src = makeId('bso');
      await db().prepare('INSERT INTO bot_sources (id, persona_id, kind, url, label, created_at) VALUES (?, ?, ?, ?, ?, ?)').run(src, id, 'rss', 'https://example.com/c.xml', 'Feed', Date.now());
      for (const k of [1, 2]) {
        await db()
          .prepare('INSERT INTO bot_source_items (id, source_id, external_id, title, summary, url, published_at, fetched_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
          .run(makeId('bsi'), src, `m${k}`, `Australia v England match report ${k}`, 'Not about India', `https://example.com/m${k}`, Date.now() - k * 60_000, Date.now() - k * 60_000);
      }
      llm.script.pick_source = () => {
        throw new Error('selector down');
      };
      const sid = await scheduleRow('cricket 1', 'post', Date.now() - 1000);
      await runTick(deps());
      expect((await logFor(sid))!.source_item_id).toBeNull();
    } finally {
      await setSettings({ cricket_india_day_override: 'auto' });
    }
  });
});

