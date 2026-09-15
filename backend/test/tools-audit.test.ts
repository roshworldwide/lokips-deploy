import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { makeApp, signup } from './helpers.js';
import { getDb } from '../src/db.js';

const BASE = '/api/v1';

/**
 * The plan the AI planner would return — swapped per test so the tier gate
 * can be exercised without an OpenAI key. `tiersFor` stays real.
 */
const plan = vi.hoisted(() => ({
  current: null as null | { categories: string[]; audience: string; insight: string; guidance: never[] },
}));
vi.mock('../src/lib/searchInsight.js', async (importOriginal) => {
  const real = await importOriginal<typeof import('../src/lib/searchInsight.js')>();
  return { ...real, planSearchInsight: async () => plan.current };
});

/**
 * Tool-database overhaul (migration 037 + backend/scripts/audit): the audience
 * tier gate on AI-Insight sections, deprecated tools staying out of every
 * public read, and the seed publisher fallback.
 */
describe('tools: audit tiers, status and publisher', () => {
  let app: FastifyInstance;
  let auth: Record<string, string>;
  let ownerId: string;
  let username: string;
  const ids: Record<string, string> = {};

  async function publish(name: string, category = 'Image Generation'): Promise<string> {
    const r = await app.inject({
      method: 'POST',
      url: `${BASE}/tools`,
      headers: auth,
      payload: { name, tagline: `${name} tagline`, description: `${name} does things.`, category, tags: [], isPublished: true },
    });
    expect(r.statusCode).toBe(201);
    return r.json().tool.id as string;
  }

  beforeAll(async () => {
    app = await makeApp();
    const u = await signup(app);
    auth = u.auth;
    ownerId = u.user.id;
    username = u.user.username;

    ids.consumer = await publish('Consumer Cam');
    ids.pro = await publish('Pro Studio');
    ids.enterprise = await publish('Enterprise Vault');
    ids.untagged = await publish('Untagged Brush');
    ids.deprecated = await publish('Dead Tool');
    ids.unverified = await publish('Maybe Tool');

    const db = getDb();
    const set = (id: string, tier: string | null, status: string) =>
      db.prepare('UPDATE tools SET tier = ?, status = ? WHERE id = ?').run(tier, status, id);
    await set(ids.consumer, 'consumer', 'live');
    await set(ids.pro, 'professional', 'live');
    await set(ids.enterprise, 'enterprise', 'live');
    await set(ids.untagged, null, 'live');
    await set(ids.deprecated, 'consumer', 'deprecated');
    await set(ids.unverified, 'consumer', 'unverified');
  });

  afterAll(async () => {
    await app.close();
  });

  it('migration 037 added the audit columns with the spec defaults', async () => {
    const cols = (await getDb()
      .prepare(
        `SELECT column_name FROM information_schema.columns
         WHERE table_schema = 'public' AND table_name = 'tools'`,
      )
      .all()) as { column_name: string }[];
    const names = new Set(cols.map((c) => c.column_name));
    for (const c of [
      'tier', 'pricing_model', 'sub_category', 'languages', 'country_focus', 'skill_floor',
      'status', 'verified_at', 'features', 'source', 'publisher_name', 'publisher_handle',
    ]) {
      expect(names.has(c), c).toBe(true);
    }
    // A freshly published tool is live by default.
    const row = (await getDb().prepare('SELECT status, tier FROM tools WHERE id = ?').get(ids.untagged)) as {
      status: string;
      tier: string | null;
    };
    expect(row).toEqual({ status: 'live', tier: null });
    // The CHECK constraints from Section 1 hold.
    await expect(getDb().prepare("UPDATE tools SET tier = 'vip' WHERE id = ?").run(ids.untagged)).rejects.toThrow();
  });

  it('deprecated tools never surface publicly; unverified ones still browse', async () => {
    const browse = await app.inject({ method: 'GET', url: `${BASE}/tools?limit=50` });
    const browsed = new Set((browse.json().tools as { id: string }[]).map((t) => t.id));
    expect(browsed.has(ids.deprecated)).toBe(false);
    expect(browsed.has(ids.unverified)).toBe(true);
    expect(browsed.has(ids.enterprise)).toBe(true);

    plan.current = null; // plain relevance search
    const search = await app.inject({ method: 'GET', url: `${BASE}/tools?q=${encodeURIComponent('Dead Tool')}` });
    expect((search.json().tools as { id: string }[]).some((t) => t.id === ids.deprecated)).toBe(false);

    const global = await app.inject({ method: 'GET', url: `${BASE}/search?q=Dead&type=tools`, headers: auth });
    expect((global.json().tools as { id: string }[]).some((t) => t.id === ids.deprecated)).toBe(false);

    // The owner still sees their own deprecated tool (review, not deletion).
    const own = await app.inject({ method: 'GET', url: `${BASE}/tools?ownerId=${ownerId}&limit=50`, headers: auth });
    expect((own.json().tools as { id: string }[]).some((t) => t.id === ids.deprecated)).toBe(true);
  });

  it('AI-Insight sections respect the audience tier and only show live tools', async () => {
    const section = async (audience: string) => {
      plan.current = { categories: ['Image Generation'], audience, insight: 'x', guidance: [] };
      const r = await app.inject({ method: 'GET', url: `${BASE}/tools?q=${encodeURIComponent(`photo ${audience}`)}` });
      expect(r.statusCode).toBe(200);
      const meta = r.json().searchMeta.aiInsight;
      expect(meta).toBeTruthy();
      return new Set(meta.sections[0].toolIds as string[]);
    };

    const consumer = await section('consumer');
    expect(consumer.has(ids.consumer)).toBe(true);
    expect(consumer.has(ids.untagged)).toBe(true); // user-published, untagged: visible to all
    expect(consumer.has(ids.pro)).toBe(false);
    expect(consumer.has(ids.enterprise)).toBe(false); // the whole point of the exercise
    expect(consumer.has(ids.deprecated)).toBe(false);
    expect(consumer.has(ids.unverified)).toBe(false); // only status = 'live' in the guide

    const pro = await section('professional');
    expect(pro.has(ids.pro)).toBe(true);
    expect(pro.has(ids.enterprise)).toBe(false);

    const ent = await section('enterprise');
    expect(ent.has(ids.enterprise)).toBe(true);
    expect(ent.has(ids.consumer)).toBe(true);
  });

  it('exposes tier / pricing / status; the owner remains the publisher', async () => {
    await getDb()
      .prepare("UPDATE tools SET pricing_model = 'freemium', sub_category = 'Room Redesign', publisher_name = 'Lokips Official', publisher_handle = 'lokips' WHERE id = ?")
      .run(ids.consumer);
    const r = await app.inject({ method: 'GET', url: `${BASE}/tools/${ids.consumer}` });
    const tool = r.json().tool;
    expect(tool.tier).toBe('consumer');
    expect(tool.pricingModel).toBe('freemium');
    expect(tool.subCategory).toBe('Room Redesign');
    expect(tool.status).toBe('live');
    // The row-level publisher (Section 4) is a fallback: with an owner on the
    // row, the owner is the publisher exactly as before the overhaul.
    expect(tool.publisherHandle).toBe(username);
    expect(tool.publisherName).toBe('Test User');
  });
});
