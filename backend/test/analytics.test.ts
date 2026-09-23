import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { makeApp, signup, type TestUser } from './helpers.js';

const BASE = '/api/v1';

const publishTool = async (app: FastifyInstance, who: TestUser, name: string) => {
  const res = await app.inject({
    method: 'POST',
    url: `${BASE}/tools`,
    headers: who.auth,
    payload: { name, tagline: 'a tool', description: 'does things', isPublished: true },
  });
  expect(res.statusCode).toBe(201);
  return res.json().tool.id as string;
};

/**
 * Analytics Pro and Revenue Analytics rendered permanent empty states for
 * whole sections because the metrics behind them were never served: Android's
 * `RevenueAnalyticsScreen.kt` hardcodes `val toolImpr = 0 // tool impressions
 * not exposed by backend`, and `AnalyticsProScreen.kt` lists "impression
 * time-series, best-time-to-post, company tool viewers" as unavailable.
 */
describe('analytics', () => {
  let app: FastifyInstance;
  beforeAll(async () => {
    app = await makeApp();
  });
  afterAll(async () => {
    await app.close();
  });

  it('counts tool views in the dashboard overview and revenue split', async () => {
    const owner = await signup(app);
    const viewer = await signup(app);
    const toolId = await publishTool(app, owner, `Tool ${Date.now()}`);

    const view = await app.inject({ method: 'POST', url: `${BASE}/tools/${toolId}/view`, headers: viewer.auth });
    expect(view.statusCode).toBe(200);

    const dash = await app.inject({ method: 'GET', url: `${BASE}/analytics/dashboard`, headers: owner.auth });
    expect(dash.statusCode).toBe(200);
    expect(dash.json().overview.toolImpressions).toBe(1);
    expect(dash.json().topTools[0]).toMatchObject({ id: toolId, views: 1 });

    const rev = await app.inject({ method: 'GET', url: `${BASE}/analytics/revenue`, headers: owner.auth });
    expect(rev.statusCode).toBe(200);
    expect(rev.json().tools.impressions).toBe(1);
    // Video vs photo/text is split server-side now instead of each client
    // re-fetching every post to work it out.
    expect(rev.json().posts).toHaveProperty('videoImpressions');
    expect(rev.json().posts).toHaveProperty('photoTextImpressions');
  });

  it('serves a zero-filled per-day impression series', async () => {
    const owner = await signup(app);
    const viewer = await signup(app);
    const post = await app.inject({
      method: 'POST',
      url: `${BASE}/posts`,
      headers: owner.auth,
      payload: { content: 'measure me' },
    });
    const postId = post.json().post.id as string;
    await app.inject({ method: 'POST', url: `${BASE}/posts/${postId}/impression`, headers: viewer.auth });

    const res = await app.inject({ method: 'GET', url: `${BASE}/analytics/impressions?days=7`, headers: owner.auth });
    expect(res.statusCode).toBe(200);
    const { days, series } = res.json();
    expect(days).toBe(7);
    expect(series).toHaveLength(7); // every day present, gaps zero-filled
    expect(series.every((d: { date: string }) => /^\d{4}-\d{2}-\d{2}$/.test(d.date))).toBe(true);
    const today = series[series.length - 1];
    expect(today.posts).toBe(1);
    expect(today.total).toBe(today.posts + today.tools);
  });

  it('reports best-time-to-post with an honest sample size', async () => {
    const owner = await signup(app);
    const empty = await app.inject({ method: 'GET', url: `${BASE}/analytics/best-time`, headers: owner.auth });
    expect(empty.statusCode).toBe(200);
    // A brand-new account has nothing to recommend, and says so rather than
    // presenting noise — the client keeps its "Not enough data yet" state.
    expect(empty.json().sampleSize).toBe(0);
    expect(empty.json().best).toBeNull();

    const viewer = await signup(app);
    const postId = (
      await app.inject({ method: 'POST', url: `${BASE}/posts`, headers: owner.auth, payload: { content: 'hi' } })
    ).json().post.id as string;
    await app.inject({ method: 'POST', url: `${BASE}/posts/${postId}/impression`, headers: viewer.auth });
    await app.inject({ method: 'POST', url: `${BASE}/posts/${postId}/like`, headers: viewer.auth });

    const res = await app.inject({ method: 'GET', url: `${BASE}/analytics/best-time?days=30`, headers: owner.auth });
    expect(res.statusCode).toBe(200);
    expect(res.json().sampleSize).toBeGreaterThan(0);
    expect(res.json().best).not.toBeNull();
    expect(res.json().best.hour).toBeGreaterThanOrEqual(0);
    expect(res.json().best.hour).toBeLessThanOrEqual(23);
    // A like is weighted above a bare impression.
    expect(res.json().best.score).toBeGreaterThan(1);
  });

  it('lists company accounts that viewed the owner\'s tools, excluding self and anonymous', async () => {
    const owner = await signup(app);
    const company = await signup(app, { type: 'company', name: 'BigCo' });
    const person = await signup(app);
    const toolId = await publishTool(app, owner, `Tool ${Date.now()}_b`);

    await app.inject({ method: 'POST', url: `${BASE}/tools/${toolId}/view`, headers: company.auth });
    await app.inject({ method: 'POST', url: `${BASE}/tools/${toolId}/view`, headers: person.auth });
    await app.inject({ method: 'POST', url: `${BASE}/tools/${toolId}/view`, headers: owner.auth }); // self
    await app.inject({ method: 'POST', url: `${BASE}/tools/${toolId}/view` }); // anonymous

    const res = await app.inject({ method: 'GET', url: `${BASE}/analytics/tool-viewers?days=30`, headers: owner.auth });
    expect(res.statusCode).toBe(200);
    const { companies, viewers } = res.json();
    const viewerIds = viewers.map((v: { id: string }) => v.id);
    expect(viewerIds).toContain(company.user.id);
    expect(viewerIds).toContain(person.user.id);
    expect(viewerIds).not.toContain(owner.user.id);
    expect(companies.map((c: { id: string }) => c.id)).toEqual([company.user.id]);
    expect(companies[0]).toMatchObject({ name: 'BigCo', views: 1, toolsViewed: 1 });
  });
});
