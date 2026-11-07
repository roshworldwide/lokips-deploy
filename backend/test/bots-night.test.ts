/**
 * Spec §12: "An integration test runs one full night's schedule in dry-run."
 * All twelve personas are planned for a night, then the runner ticks once per
 * simulated minute from 17:55 to 00:05 IST. Every safety property that must
 * hold across a whole night is checked against the resulting log.
 */
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { planNight } from '../src/bots/planner.js';
import { injectPublisher } from '../src/bots/publisher.js';
import { seededRng } from '../src/bots/rng.js';
import { runTick } from '../src/bots/runner.js';
import { seedPersonas } from '../src/bots/seed.js';
import { DAY, HOUR, istTimeOnDate, MINUTE } from '../src/bots/time.js';
import { getDb } from '../src/db.js';
import { makeId } from '../src/lib/paginate.js';
import { makeApp } from './helpers.js';
import { FakeLlm, insertPost, insertRealUser, PERSONAS_JSON, setSettings } from './bots-helpers.js';

const NIGHT = '2026-10-01';
const T0 = istTimeOnDate(NIGHT, '17:50');
let app: FastifyInstance;
let llm: FakeLlm;
const db = () => getDb();
const ACTED = ['published', 'dry_run', 'pending_approval'];

beforeAll(async () => {
  app = await makeApp();
  await seedPersonas(PERSONAS_JSON);
  await setSettings({ enabled: 1, dry_run: 1 });
  llm = new FakeLlm();

  // 40 real users posting through the afternoon and evening.
  const topics = ['cricket match tonight', 'monsoon traffic in the city', 'new AI tool launch', 'quarterly results season', 'budget and economy', 'a great biryani place', 'science and rocket news', 'stock market move today'];
  for (let u = 0; u < 40; u++) {
    const id = await insertRealUser(`nightuser${u}`, T0 - DAY);
    for (let k = 0; k < 3; k++) {
      const at = T0 - 3 * HOUR + ((u * 3 + k) * 5 * MINUTE) % (9 * HOUR);
      await insertPost(id, `${llm.sentence(10)} ${topics[(u + k) % topics.length]}`, at);
    }
  }
  // A few earlier bot posts, so bot-to-bot rules are exercised.
  const bots = await db().prepare('SELECT user_id FROM bot_personas ORDER BY persona_name LIMIT 4').all<{ user_id: string }>();
  for (const [i, b] of bots.entries()) await insertPost(b.user_id, `${llm.sentence(10)} cricket and markets`, T0 + i * 40 * MINUTE);

  // Sources: one feed per persona; politics personas get the §7.13 mix.
  const personas = await db().prepare('SELECT id, persona_kind FROM bot_personas').all<{ id: string; persona_kind: string }>();
  for (const p of personas) {
    const leanings = p.persona_kind === 'politics' ? ['left', 'centre', 'right', 'official'] : [null];
    for (const lean of leanings) {
      const sid = makeId('bso');
      await db()
        .prepare('INSERT INTO bot_sources (id, persona_id, kind, url, label, leaning, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
        .run(sid, p.id, 'rss', `https://feeds.example/${p.id}/${lean ?? 'main'}.xml`, `Feed ${lean ?? 'main'}`, lean, T0);
      for (let k = 0; k < 6; k++) {
        await db()
          .prepare('INSERT INTO bot_source_items (id, source_id, external_id, title, summary, url, published_at, fetched_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
          .run(makeId('bsi'), sid, `${sid}-${k}`, `${llm.sentence(8)} headline`, llm.sentence(16), `https://news.example/${sid}/${k}`, T0 - k * 20 * MINUTE, T0 - k * 20 * MINUTE);
      }
    }
  }
}, 120_000);

afterAll(async () => {
  await app.close();
});

describe('one full night in dry-run', () => {
  it('plans, runs every row once and in time, publishes nothing, and holds every limit', async () => {
    const before = await db()
      .prepare(
        `SELECT (SELECT COUNT(*) FROM posts p JOIN users u ON u.id = p.user_id WHERE u.is_bot = 1) AS posts,
                (SELECT COUNT(*) FROM replies r JOIN users u ON u.id = r.user_id WHERE u.is_bot = 1) AS replies,
                (SELECT COUNT(*) FROM post_likes l JOIN users u ON u.id = l.user_id WHERE u.is_bot = 1) AS likes`,
      )
      .get();

    const plan = await planNight({ now: T0, runDate: NIGHT, rng: seededRng(99) });
    // personas.json v3: 10 accounts, and the pack's uniform 4 posts / 0
    // replies / 10 likes. A reply is never planned now, so `q(..., 'reply')`
    // is undefined rather than 0 — there is no row to count.
    expect(plan.planned).toHaveLength(10);
    for (const p of plan.planned) expect(p.dropped).toEqual({ post: 0, reply: 0, like: 0 });
    const counts = await db()
      .prepare(`SELECT bp.persona_name, s.action, COUNT(*) AS n FROM bot_schedule s JOIN bot_personas bp ON bp.id = s.persona_id WHERE s.run_date = ? GROUP BY 1, 2`)
      .all<{ persona_name: string; action: string; n: number }>(NIGHT);
    const q = (n: string, a: string) => counts.find((c) => c.persona_name === n && c.action === a)?.n;
    expect([q('cricket 1', 'post'), q('cricket 1', 'reply'), q('cricket 1', 'like')]).toEqual([4, undefined, 10]);
    expect([q('politics 1', 'post'), q('politics 1', 'reply'), q('politics 1', 'like')]).toEqual([4, undefined, 10]);
    expect(counts.some((c) => c.action === 'reply')).toBe(false);

    // Planning again is a no-op.
    expect((await planNight({ now: T0 + MINUTE, runDate: NIGHT })).alreadyPlanned).toBe(10);

    const publisher = injectPublisher(app);
    let stoppedByCap = 0;
    for (let t = istTimeOnDate(NIGHT, '17:55'); t <= istTimeOnDate(NIGHT, '23:59') + 6 * MINUTE; t += MINUTE) {
      const r = await runTick({ llm, publisher, now: () => t, rng: seededRng(t) });
      if (r.stopped === 'hourly_cap') stoppedByCap++;
    }

    // Every row ran exactly once, never early.
    const rows = await db().prepare('SELECT id, due_at, executed_at FROM bot_schedule WHERE run_date = ?').all<{ id: string; due_at: number; executed_at: number | null }>(NIGHT);
    // Derived from personas.json, not spelled out: this used to read
    // `10 * 65 + 2 * 35` for the old 12-persona spread, and a data change
    // turned it into a puzzle. One night is every persona's whole allowance.
    const d = PERSONAS_JSON.defaults;
    const perNight = PERSONAS_JSON.personas.reduce(
      (n: number, p: Record<string, number | undefined>) =>
        n + (p.posts_per_day ?? d.posts_per_day) + (p.replies_per_day ?? d.replies_per_day) + (p.likes_per_day ?? d.likes_per_day),
      0,
    );
    expect(rows.length).toBe(perNight);
    expect(rows.every((r) => r.executed_at !== null)).toBe(true);
    expect(rows.every((r) => r.executed_at! >= r.due_at)).toBe(true);
    const logs = await db()
      .prepare(`SELECT * FROM bot_activity_log WHERE schedule_id IS NOT NULL`)
      .all<Record<string, any>>();
    expect(new Set(logs.map((l) => l.schedule_id)).size).toBe(rows.length);
    expect(logs.length).toBe(rows.length);

    // R5: nothing published.
    expect(logs.some((l) => l.status === 'published')).toBe(false);
    expect(logs.filter((l) => l.status === 'failed')).toEqual([]);
    const after = await db()
      .prepare(
        `SELECT (SELECT COUNT(*) FROM posts p JOIN users u ON u.id = p.user_id WHERE u.is_bot = 1) AS posts,
                (SELECT COUNT(*) FROM replies r JOIN users u ON u.id = r.user_id WHERE u.is_bot = 1) AS replies,
                (SELECT COUNT(*) FROM post_likes l JOIN users u ON u.id = l.user_id WHERE u.is_bot = 1) AS likes`,
      )
      .get();
    expect(after).toEqual(before);

    const acted = logs.filter((l) => ACTED.includes(l.status));
    // A floor proportional to what was scheduled, not a bare 300: that number
    // was ~40% of the old 12-persona night and silently became unreachable
    // when v3 cut the allowance to 140. The point is "the night genuinely
    // ran", which is a ratio, not a constant.
    expect(acted.length).toBeGreaterThan(perNight * 0.4);

    // §6.3: global hourly cap over any rolling hour.
    for (const l of acted) {
      const inHour = acted.filter((o) => o.created_at > l.created_at - HOUR && o.created_at <= l.created_at).length;
      expect(inHour).toBeLessThanOrEqual(150);
    }

    // §6.5: per-post and per-user caps.
    const byPost = new Map<string, { reply: number; like: number }>();
    const byAuthor = new Map<string, number>();
    for (const l of acted.filter((x) => x.target_post_id)) {
      const e = byPost.get(l.target_post_id) ?? { reply: 0, like: 0 };
      e[l.action as 'reply' | 'like']++;
      byPost.set(l.target_post_id, e);
      byAuthor.set(l.target_author_id, (byAuthor.get(l.target_author_id) ?? 0) + 1);
    }
    for (const e of byPost.values()) {
      expect(e.reply).toBeLessThanOrEqual(2);
      expect(e.like).toBeLessThanOrEqual(3);
    }
    for (const n of byAuthor.values()) expect(n).toBeLessThanOrEqual(4);

    // §6.7: bot-to-bot share ≤ 15% per persona and kind; no reciprocal pair within 24h.
    const personaUser = new Map(
      (await db().prepare('SELECT id, user_id FROM bot_personas').all<{ id: string; user_id: string }>()).map((p) => [p.id, p.user_id]),
    );
    for (const pid of personaUser.keys()) {
      for (const kind of ['reply', 'like']) {
        const mine = acted.filter((l) => l.persona_id === pid && l.action === kind);
        const toBots = mine.filter((l) => l.target_is_bot === 1).length;
        if (mine.length) expect(toBots / mine.length).toBeLessThanOrEqual(0.15 + 1e-9);
      }
    }
    const b2b = acted.filter((l) => l.target_is_bot === 1).map((l) => ({ from: personaUser.get(l.persona_id)!, to: l.target_author_id as string, at: l.created_at as number }));
    for (const x of b2b) {
      const back = b2b.find((y) => y.from === x.to && y.to === x.from && Math.abs(y.at - x.at) < DAY);
      expect(back).toBeUndefined();
    }

    // R6: generated actions carry model, prompt and tokens.
    for (const l of acted.filter((x) => x.action !== 'like')) {
      expect(l.model).toBe('gpt-5-mini');
      expect(l.prompt).toBeTruthy();
      expect(l.input_tokens).toBeGreaterThan(0);
    }
    // Reported for the log, not asserted: how the night went.
    const tally = logs.reduce<Record<string, number>>((m, l) => ((m[`${l.action}:${l.status}`] = (m[`${l.action}:${l.status}`] ?? 0) + 1), m), {});
    console.log('night tally', JSON.stringify(tally), 'hourly-cap stops:', stoppedByCap, 'bot-to-bot acts:', b2b.length);
  }, 900_000);
});
