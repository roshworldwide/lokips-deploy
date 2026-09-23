import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { getDb } from '../db.js';
import { currentUserId, requireUser } from '../auth/middleware.js';
import { Forbidden, NotFound } from '../lib/errors.js';
import { parseBody, parseParams, IdParam } from '../lib/validate.js';
import { makeId } from '../lib/paginate.js';

const CreateCampaignBody = z
  .object({
    type: z.enum(['social_feed', 'web_network', 'videos', 'clubs', 'finance_office', 'profile']),
    subType: z.enum(['hotspots', 'spring_boost', 'recommendation']).optional(),
    contentId: z.string().min(1).max(128).optional(),
    amount: z.number().int().min(0).max(10_000_000),
    durationDays: z.number().int().min(1).max(365),
    goal: z.enum(['profile_visit', 'website_visit', 'message']).optional(),
    websiteUrl: z.string().url().nullable().optional(),
    billing: z
      .object({
        name: z.string().max(160).optional(),
        email: z.string().email().optional(),
        gst: z.string().max(40).optional(),
      })
      .partial()
      .default({}),
    status: z.enum(['active', 'paused', 'draft']).default('active'),
  })
  .strict();

const UpdateCampaignBody = z
  .object({
    status: z.enum(['active', 'paused', 'completed', 'draft']).optional(),
    amount: z.number().int().min(0).max(10_000_000).optional(),
    durationDays: z.number().int().min(1).max(365).optional(),
    websiteUrl: z.string().url().nullable().optional(),
  })
  .strict();

const EventBatchBody = z
  .object({
    events: z
      .array(
        z.object({
          campaignId: z.string().min(1).max(128),
          contentId: z.string().min(1).max(128).optional(),
          kind: z.enum(['impression', 'click']),
          action: z.string().max(60).optional(),
          ts: z.number().int().optional(),
        }),
      )
      .min(1)
      .max(200),
  })
  .strict();

type CampaignRow = {
  id: string;
  owner_id: string;
  type: string;
  sub_type: string | null;
  content_id: string | null;
  amount: number;
  duration_days: number;
  goal: string | null;
  website_url: string | null;
  billing_json: string;
  status: string;
  created_at: number;
};

function decorate(c: CampaignRow) {
  return {
    id: c.id,
    ownerId: c.owner_id,
    type: c.type,
    subType: c.sub_type,
    contentId: c.content_id,
    amount: c.amount,
    durationDays: c.duration_days,
    goal: c.goal,
    websiteUrl: c.website_url,
    billing: JSON.parse(c.billing_json),
    status: c.status,
    createdAt: c.created_at,
  };
}

const routes: FastifyPluginAsync = async (app) => {
  app.post('/campaigns', { preHandler: requireUser }, async (req, reply) => {
    const userId = currentUserId(req);
    const body = parseBody(req, CreateCampaignBody);
    const id = makeId('adc');
    await getDb()
      .prepare(
        `INSERT INTO ad_campaigns (id, owner_id, type, sub_type, content_id, amount, duration_days, goal, website_url, billing_json, status, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        id,
        userId,
        body.type,
        body.subType ?? null,
        body.contentId ?? null,
        body.amount,
        body.durationDays,
        body.goal ?? null,
        body.websiteUrl ?? null,
        JSON.stringify(body.billing),
        // Campaigns are always created as DRAFT; they go 'active' only when the
        // ads order is paid (POST /payments/orders { kind: 'ads' }).
        'draft',
        Date.now(),
      );
    const row = (await getDb().prepare('SELECT * FROM ad_campaigns WHERE id = ?').get(id)) as CampaignRow;
    reply.code(201);
    return { campaign: decorate(row) };
  });

  app.get('/campaigns', { preHandler: requireUser }, async (req) => {
    const userId = currentUserId(req);
    const rows = (await getDb()
      .prepare('SELECT * FROM ad_campaigns WHERE owner_id = ? ORDER BY created_at DESC LIMIT 200')
      .all(userId)) as CampaignRow[];
    return { campaigns: rows.map(decorate) };
  });

  app.patch('/campaigns/:id', { preHandler: requireUser }, async (req) => {
    const userId = currentUserId(req);
    const { id } = parseParams(req, IdParam);
    const body = parseBody(req, UpdateCampaignBody);
    const db = getDb();
    const row = (await db.prepare('SELECT owner_id FROM ad_campaigns WHERE id = ?').get(id)) as { owner_id: string } | undefined;
    if (!row) throw NotFound('campaign not found');
    if (row.owner_id !== userId) throw Forbidden('not your campaign');
    // A campaign can only be activated by paying for it (order fulfillment).
    if (body.status === 'active') throw Forbidden('activate a campaign by paying for it (POST /payments/orders)');
    const M: Record<string, string> = { status: 'status', amount: 'amount', durationDays: 'duration_days', websiteUrl: 'website_url' };
    const sets: string[] = [];
    const vals: unknown[] = [];
    for (const [k, v] of Object.entries(body)) {
      const col = M[k];
      if (!col) continue;
      sets.push(`${col} = ?`);
      vals.push(v);
    }
    if (sets.length) await db.prepare(`UPDATE ad_campaigns SET ${sets.join(', ')} WHERE id = ?`).run(...vals, id);
    const updated = (await db.prepare('SELECT * FROM ad_campaigns WHERE id = ?').get(id)) as CampaignRow;
    return { campaign: decorate(updated) };
  });

  app.post('/events', { config: { rateLimit: { max: 60, timeWindow: '1 minute' } } }, async (req) => {
    const body = parseBody(req, EventBatchBody);
    const db = getDb();
    const ins = db.prepare(
      'INSERT INTO ad_events (campaign_id, content_id, kind, action, ts) VALUES (?, ?, ?, ?, ?)',
    );
    await db.transaction(async () => {
      for (const e of body.events) {
        const exists = await db.prepare('SELECT 1 FROM ad_campaigns WHERE id = ?').get(e.campaignId);
        if (!exists) continue;
        await ins.run(e.campaignId, e.contentId ?? null, e.kind, e.action ?? null, e.ts ?? Date.now());
      }
    })();
    return { ok: true, count: body.events.length };
  });

  app.get('/campaigns/:id/summary', { preHandler: requireUser }, async (req) => {
    const userId = currentUserId(req);
    const { id } = parseParams(req, IdParam);
    const db = getDb();
    const row = (await db.prepare('SELECT owner_id FROM ad_campaigns WHERE id = ?').get(id)) as { owner_id: string } | undefined;
    if (!row) throw NotFound('campaign not found');
    if (row.owner_id !== userId) throw Forbidden('not your campaign');
    const impressions = ((await db.prepare("SELECT COUNT(*) AS c FROM ad_events WHERE campaign_id = ? AND kind = 'impression'").get(id)) as { c: number }).c;
    const clicks = ((await db.prepare("SELECT COUNT(*) AS c FROM ad_events WHERE campaign_id = ? AND kind = 'click'").get(id)) as { c: number }).c;
    const ctr = impressions ? clicks / impressions : 0;
    return { impressions, clicks, ctr };
  });
};

export default routes;
