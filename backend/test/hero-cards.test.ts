import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { makeApp, signup } from './helpers.js';
import { getDb } from '../src/db.js';

const BASE = '/api/v1';
// Matches ADMIN_TOKENS / ADMIN_ALLOWED_ORIGINS in vitest.config.ts.
const ADMIN = { authorization: `Bearer ${'a'.repeat(64)}` };
const PANEL = 'https://admin.lokips.com';

const topic = (over: Record<string, unknown> = {}) => ({
  slot: 'trending_hero',
  kind: 'topic_broadcast',
  badge_label: 'Live · Delhi',
  badge_color: 'blue',
  headline: 'Paper leak protest turns violent outside CBSE HQ.',
  hashtag: 'PaperLeak',
  chips: ['#PaperLeak', 'Politics'],
  post_count: 19200,
  cta_label: 'View →',
  ...over,
});
const article = (over: Record<string, unknown> = {}) => ({
  slot: 'news_feature_1',
  kind: 'external_article',
  badge_label: 'Mint · 3h',
  headline: 'Nifty ends 220 pts down.',
  article_url: 'https://www.livemint.com/markets/x',
  article_source: 'Mint',
  cta_label: 'Read Now →',
  ...over,
});

describe('curated Search cards (admin handoff)', () => {
  let app: FastifyInstance;
  const publish = (payload: unknown, headers: Record<string, string> = ADMIN) =>
    app.inject({ method: 'POST', url: `${BASE}/admin/hero-cards`, headers, payload: payload as object });

  beforeAll(async () => {
    app = await makeApp();
  });
  afterAll(async () => {
    await app.close();
  });

  it('auth: no token 401, unknown or short token 403, wrong browser origin 403', async () => {
    expect((await app.inject({ method: 'GET', url: `${BASE}/admin/me` })).json()).toEqual(
      expect.objectContaining({ error: 'missing_token' }),
    );
    const bad = await app.inject({ method: 'GET', url: `${BASE}/admin/me`, headers: { authorization: `Bearer ${'b'.repeat(64)}` } });
    expect([bad.statusCode, bad.json().error]).toEqual([403, 'invalid_token']);
    const short = await app.inject({ method: 'GET', url: `${BASE}/admin/me`, headers: { authorization: 'Bearer short' } });
    expect(short.statusCode).toBe(403);
    // A user's JWT is not an admin token.
    const user = await signup(app);
    expect((await app.inject({ method: 'GET', url: `${BASE}/admin/me`, headers: user.auth })).statusCode).toBe(403);
    // The web app's origin can't use the admin routes, even with a valid token.
    const web = await app.inject({ method: 'GET', url: `${BASE}/admin/me`, headers: { ...ADMIN, origin: 'https://lokips.com' } });
    expect([web.statusCode, web.json().error]).toEqual([403, 'cors_blocked']);

    const me = await app.inject({ method: 'GET', url: `${BASE}/admin/me`, headers: { ...ADMIN, origin: PANEL } });
    expect([me.statusCode, me.json()]).toEqual([200, { email: 'admin@lokips.com' }]);
  });

  it('CORS preflight from the panel is allowed', async () => {
    const res = await app.inject({
      method: 'OPTIONS',
      url: `${BASE}/admin/hero-cards`,
      headers: { origin: PANEL, 'access-control-request-method': 'POST', 'access-control-request-headers': 'authorization,content-type' },
    });
    expect(res.statusCode).toBeLessThan(300);
    expect(res.headers['access-control-allow-origin']).toBe(PANEL);
  });

  it('validation lists every problem; javascript: URLs and wrong kinds are refused', async () => {
    const res = await publish(article({ article_url: 'javascript:alert(1)', article_source: '', headline: '' }));
    expect(res.statusCode).toBe(400);
    expect(res.json().error).toBe('validation_failed');
    expect(res.json().details).toEqual(
      expect.arrayContaining([
        'headline is required',
        'article_url must start with https:// or http://',
        'article_source is required for external_article',
      ]),
    );
    const wrongKind = await publish(topic({ slot: 'news_feature_2' }));
    expect(wrongKind.json().details).toContain('slot news_feature_2 accepts kind: external_article');
    const past = await publish(topic({ expires_at: '2020-01-01T00:00:00Z' }));
    expect(past.json().details).toContain('expires_at must be in the future');
    expect((await publish({ ...topic(), slot: 'sidebar' })).statusCode).toBe(400);
  });

  it('publish → live in the app; a second card in the slot replaces the first; take down empties it', async () => {
    const first = await publish(topic({ created_by: 'spoofed@evil.com' }));
    expect(first.statusCode).toBe(201);
    const { id: firstId } = first.json();
    expect(typeof first.json().created_at).toBe('string');

    // created_by comes from the token, never the body; the '#' is added.
    const row = await getDb().prepare('SELECT created_by, hashtag FROM curated_hero_cards WHERE id = ?').get(firstId);
    expect(row).toEqual({ created_by: 'admin@lokips.com', hashtag: '#PaperLeak' });

    const trending = (await app.inject({ method: 'GET', url: `${BASE}/trending` })).json();
    expect(trending.hero).toEqual(
      expect.objectContaining({ id: firstId, kind: 'topic_broadcast', hashtag: '#PaperLeak', chips: ['#PaperLeak', 'Politics'], post_count: 19200 }),
    );
    expect(Array.isArray(trending.list)).toBe(true);

    const second = (await publish(topic({ headline: 'Newer headline' }))).json();
    const active = (await app.inject({ method: 'GET', url: `${BASE}/admin/hero-cards/active`, headers: ADMIN })).json().cards;
    expect(active.filter((c: { slot: string }) => c.slot === 'trending_hero').map((c: { id: number }) => c.id)).toEqual([second.id]);

    // History keeps both, newest first, with the retired one expired.
    const history = (await app.inject({ method: 'GET', url: `${BASE}/admin/hero-cards`, headers: ADMIN })).json().cards;
    expect(history.slice(0, 2).map((c: { id: number }) => c.id)).toEqual([second.id, firstId]);
    expect(history[1].expires_at).not.toBeNull();

    const down = await app.inject({ method: 'DELETE', url: `${BASE}/admin/hero-cards/${second.id}`, headers: ADMIN });
    expect(down.json()).toEqual({ ok: true, id: second.id });
    expect((await app.inject({ method: 'GET', url: `${BASE}/trending` })).json().hero).toBeNull();

    expect((await app.inject({ method: 'DELETE', url: `${BASE}/admin/hero-cards/999999`, headers: ADMIN })).statusCode).toBe(404);
    expect((await app.inject({ method: 'DELETE', url: `${BASE}/admin/hero-cards/abc`, headers: ADMIN })).json().error).toBe('bad_id');
  });

  it('GET /news splits heroes and features, in slot order, article fields only on articles', async () => {
    await publish(topic({ slot: 'news_hero_1', hashtag: '#CBSE' }));
    await publish(article({ slot: 'news_hero_2', hashtag: '#ignored' }));
    await publish(article({ slot: 'news_feature_3' }));
    await publish(article({ slot: 'news_feature_1' }));

    const res = await app.inject({ method: 'GET', url: `${BASE}/news` });
    expect(res.headers['cache-control']).toBe('public, max-age=60');
    const { heroes, features } = res.json();
    expect(heroes.map((c: { slot: string }) => c.slot)).toEqual(['news_hero_1', 'news_hero_2']);
    expect(heroes[1].hashtag).toBeNull();
    expect(features.map((c: { slot: string }) => c.slot)).toEqual(['news_feature_1', 'news_feature_3']);
  });

  it('the Trending list carries categories from topic_categories, General otherwise', async () => {
    const a = await signup(app);
    await app.inject({ method: 'POST', url: `${BASE}/posts`, headers: a.auth, payload: { content: 'big day #INDvsAUS' } });
    await app.inject({ method: 'POST', url: `${BASE}/posts`, headers: a.auth, payload: { content: 'just #vibes' } });
    await getDb()
      .prepare(`INSERT INTO topic_categories (hashtag, category, confidence, source) VALUES ('indvsaus', 'Sports', 1, 'manual')`)
      .run();
    const list = (await app.inject({ method: 'GET', url: `${BASE}/trending` })).json().list as { hashtag: string; category: string; rank: number }[];
    expect(list.find((r) => r.hashtag === '#INDvsAUS')).toEqual(expect.objectContaining({ category: 'Sports', post_count: 1 }));
    expect(list.find((r) => r.hashtag === '#vibes')?.category).toBe('General');
    expect(list.map((r) => r.rank)).toEqual(list.map((_, i) => i + 1));
  });

  it('each Trending row carries a 7-day sparkline, today last', async () => {
    const a = await signup(app);
    await app.inject({ method: 'POST', url: `${BASE}/posts`, headers: a.auth, payload: { content: 'first #sparktest' } });
    await app.inject({ method: 'POST', url: `${BASE}/posts`, headers: a.auth, payload: { content: 'second #sparktest' } });
    const list = (await app.inject({ method: 'GET', url: `${BASE}/trending` })).json().list as { hashtag: string; spark: number[] }[];
    expect(list.find((r) => r.hashtag === '#sparktest')?.spark).toEqual([0, 0, 0, 0, 0, 0, 2]);
  });

  it('a Trending row shows its tag as people write it, the commonest spelling', async () => {
    const a = await signup(app);
    for (const content of ['protest grows #PaperLeak2026', 'again #PaperLeak2026!', 'lower #paperleak2026', 'not #PaperLeak2026x']) {
      await app.inject({ method: 'POST', url: `${BASE}/posts`, headers: a.auth, payload: { content } });
    }
    // One of each spelling: the capitalised one wins the tie.
    for (const content of ['tie #casetie', 'tie #CaseTie']) {
      await app.inject({ method: 'POST', url: `${BASE}/posts`, headers: a.auth, payload: { content } });
    }
    const list = (await app.inject({ method: 'GET', url: `${BASE}/trending` })).json().list as { hashtag: string; post_count: number }[];
    expect(list.find((r) => r.hashtag.toLowerCase() === '#paperleak2026')).toEqual(
      expect.objectContaining({ hashtag: '#PaperLeak2026', post_count: 3 }),
    );
    expect(list.find((r) => r.hashtag.toLowerCase() === '#casetie')?.hashtag).toBe('#CaseTie');
    // Opening it still finds the posts: lookups lowercase.
    const found = (await app.inject({ method: 'GET', url: `${BASE}/search?q=${encodeURIComponent('#PaperLeak2026')}&type=hashtags` })).json();
    expect(found.hashtagPosts).toHaveLength(3);
  });
});
