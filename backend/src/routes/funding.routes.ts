import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { getDb } from '../db.js';
import { currentUserId, optionalUser, requireUser, tryCurrentUserId } from '../auth/middleware.js';
import { BadRequest, Forbidden, NotFound } from '../lib/errors.js';
import { parseBody, parseParams, parseQuery, IdParam } from '../lib/validate.js';
import { makeId } from '../lib/paginate.js';

const FundingBody = z
  .object({
    companyName: z.string().trim().min(1).max(200),
    tagline: z.string().max(200).optional(),
    description: z.string().max(8000).default(''),
    fundingType: z.string().min(1).max(40),
    fundingStage: z.string().max(60).optional(),
    fundingAmount: z.string().max(60).default(''),
    businessStage: z.string().max(60).default('MVP'),
    industry: z.string().max(80).optional(),
    revenue: z.string().max(60).optional(),
    ebitda: z.string().max(60).optional(),
    valuation: z.string().max(60).optional(),
    numberOfDirectors: z.string().max(20).optional(),
    teamSize: z.string().max(20).optional(),
    foundedYear: z.string().max(10).optional(),
    website: z.string().max(2048).optional(),
    pitchDeck: z.string().max(2048).optional(),
    address: z.string().max(400).optional(),
    contactEmail: z.string().max(254).optional(),
    contactPhone: z.string().max(40).optional(),
    tags: z.array(z.string().min(1).max(40)).max(20).default([]),
  })
  .strict();
const UpdateFundingBody = FundingBody.partial();
const ListQuery = z
  .object({
    q: z.string().max(80).optional(),
    fundingType: z.string().max(40).optional(),
    publisherId: z.string().max(128).optional(),
    limit: z.coerce.number().int().min(1).max(100).default(50),
  })
  .strict();
const InterestBody = z.object({ message: z.string().max(2000).optional() }).strict();

type Row = Record<string, unknown> & {
  id: string;
  publisher_id: string;
  tags_json: string;
  interested_users_json: string;
};

const COLS: Record<string, string> = {
  companyName: 'company_name', tagline: 'tagline', description: 'description', fundingType: 'funding_type',
  fundingStage: 'funding_stage', fundingAmount: 'funding_amount', businessStage: 'business_stage', industry: 'industry',
  revenue: 'revenue', ebitda: 'ebitda', valuation: 'valuation', numberOfDirectors: 'number_of_directors',
  teamSize: 'team_size', foundedYear: 'founded_year', website: 'website', pitchDeck: 'pitch_deck', address: 'address',
  contactEmail: 'contact_email', contactPhone: 'contact_phone',
};

async function decorate(r: Row, viewerId: string | null) {
  const pub = (await getDb().prepare('SELECT id, name, username, avatar_url FROM users WHERE id = ?').get(r.publisher_id)) as
    | { id: string; name: string; username: string; avatar_url: string | null }
    | undefined;
  const interested = JSON.parse(r.interested_users_json) as string[];
  return {
    id: r.id,
    companyName: r.company_name,
    tagline: r.tagline,
    description: r.description,
    fundingType: r.funding_type,
    fundingStage: r.funding_stage,
    fundingAmount: r.funding_amount,
    businessStage: r.business_stage,
    industry: r.industry,
    revenue: r.revenue,
    ebitda: r.ebitda,
    valuation: r.valuation,
    numberOfDirectors: r.number_of_directors,
    teamSize: r.team_size,
    foundedYear: r.founded_year,
    website: r.website,
    pitchDeck: r.pitch_deck,
    address: r.address,
    contactEmail: r.contact_email,
    contactPhone: r.contact_phone,
    tags: JSON.parse(r.tags_json) as string[],
    views: r.views,
    status: r.status,
    createdAt: r.created_at,
    publisherId: r.publisher_id,
    publisherName: pub?.name ?? null,
    publisherHandle: pub?.username ?? null,
    publisherAvatar: pub?.avatar_url ?? null,
    interestedCount: interested.length,
    isInterested: viewerId ? interested.includes(viewerId) : false,
  };
}

const routes: FastifyPluginAsync = async (app) => {
  app.post('/', { preHandler: requireUser }, async (req, reply) => {
    const userId = currentUserId(req);
    const body = parseBody(req, FundingBody);
    const id = makeId('fnd');
    const db = getDb();
    await db.prepare(
      `INSERT INTO fund_listings
        (id, publisher_id, company_name, tagline, description, funding_type, funding_stage, funding_amount,
         business_stage, industry, revenue, ebitda, valuation, number_of_directors, team_size, founded_year,
         website, pitch_deck, address, contact_email, contact_phone, tags_json, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      id, userId, body.companyName, body.tagline ?? null, body.description, body.fundingType, body.fundingStage ?? null,
      body.fundingAmount, body.businessStage, body.industry ?? null, body.revenue ?? null, body.ebitda ?? null,
      body.valuation ?? null, body.numberOfDirectors ?? null, body.teamSize ?? null, body.foundedYear ?? null,
      body.website ?? null, body.pitchDeck ?? null, body.address ?? null, body.contactEmail ?? null, body.contactPhone ?? null,
      JSON.stringify(body.tags), Date.now(),
    );
    const row = (await db.prepare('SELECT * FROM fund_listings WHERE id = ?').get(id)) as Row;
    reply.code(201);
    return { listing: await decorate(row, userId) };
  });

  app.get('/', { preHandler: optionalUser }, async (req) => {
    const q = parseQuery(req, ListQuery);
    const params: unknown[] = [];
    let where = "status = 'active'";
    if (q.publisherId) {
      where = 'publisher_id = ?';
      params.push(q.publisherId);
    }
    if (q.fundingType) {
      where += ' AND funding_type = ?';
      params.push(q.fundingType);
    }
    if (q.q) {
      where += ' AND (company_name ILIKE ? OR description ILIKE ?)';
      const like = `%${q.q.replace(/[%_]/g, '')}%`;
      params.push(like, like);
    }
    const rows = (await getDb()
      .prepare(`SELECT * FROM fund_listings WHERE ${where} ORDER BY created_at DESC LIMIT ?`)
      .all(...params, q.limit)) as Row[];
    const viewerId = tryCurrentUserId(req);
    return { listings: await Promise.all(rows.map((r) => decorate(r, viewerId))) };
  });

  app.get('/:id', { preHandler: optionalUser }, async (req) => {
    const { id } = parseParams(req, IdParam);
    const db = getDb();
    const row = (await db.prepare('SELECT * FROM fund_listings WHERE id = ?').get(id)) as Row | undefined;
    if (!row) throw NotFound('listing not found');
    await db.prepare('UPDATE fund_listings SET views = views + 1 WHERE id = ?').run(id);
    return { listing: await decorate(row, tryCurrentUserId(req)) };
  });

  app.patch('/:id', { preHandler: requireUser }, async (req) => {
    const userId = currentUserId(req);
    const { id } = parseParams(req, IdParam);
    const body = parseBody(req, UpdateFundingBody);
    const db = getDb();
    const row = (await db.prepare('SELECT publisher_id FROM fund_listings WHERE id = ?').get(id)) as { publisher_id: string } | undefined;
    if (!row) throw NotFound('listing not found');
    if (row.publisher_id !== userId) throw Forbidden('not your listing');
    const sets: string[] = [];
    const vals: unknown[] = [];
    for (const [k, v] of Object.entries(body)) {
      if (k === 'tags') {
        sets.push('tags_json = ?');
        vals.push(JSON.stringify(v));
        continue;
      }
      const col = COLS[k];
      if (!col) continue;
      sets.push(`${col} = ?`);
      vals.push(v);
    }
    if (sets.length) await db.prepare(`UPDATE fund_listings SET ${sets.join(', ')} WHERE id = ?`).run(...vals, id);
    const updated = (await db.prepare('SELECT * FROM fund_listings WHERE id = ?').get(id)) as Row;
    return { listing: await decorate(updated, userId) };
  });

  app.delete('/:id', { preHandler: requireUser }, async (req) => {
    const userId = currentUserId(req);
    const { id } = parseParams(req, IdParam);
    const db = getDb();
    const row = (await db.prepare('SELECT publisher_id FROM fund_listings WHERE id = ?').get(id)) as { publisher_id: string } | undefined;
    if (!row) throw NotFound('listing not found');
    if (row.publisher_id !== userId) throw Forbidden('not your listing');
    await db.prepare('DELETE FROM fund_listings WHERE id = ?').run(id);
    return { ok: true };
  });

  // Express interest → records the viewer + opens a DM with the publisher.
  app.post('/:id/interest', { preHandler: requireUser }, async (req) => {
    const userId = currentUserId(req);
    const { id } = parseParams(req, IdParam);
    parseBody(req, InterestBody);
    const db = getDb();
    const row = (await db.prepare('SELECT publisher_id, interested_users_json, company_name FROM fund_listings WHERE id = ?').get(id)) as
      | { publisher_id: string; interested_users_json: string; company_name: string }
      | undefined;
    if (!row) throw NotFound('listing not found');
    if (row.publisher_id === userId) throw BadRequest('cannot express interest in your own listing');

    const interested = new Set(JSON.parse(row.interested_users_json) as string[]);
    interested.add(userId);
    await db.prepare('UPDATE fund_listings SET interested_users_json = ? WHERE id = ?').run(JSON.stringify([...interested]), id);

    // Find-or-create a 1:1 conversation with the publisher (mirrors messages route).
    const existing = (await db
      .prepare(
        `SELECT c.id FROM conversations c
         JOIN conversation_participants a ON a.conversation_id = c.id AND a.user_id = ?
         JOIN conversation_participants b ON b.conversation_id = c.id AND b.user_id = ?
         WHERE (SELECT COUNT(*) FROM conversation_participants WHERE conversation_id = c.id) = 2
         LIMIT 1`,
      )
      .get(userId, row.publisher_id)) as { id: string } | undefined;
    if (existing) return { conversationId: existing.id, created: false };

    const cid = makeId('cnv');
    const now = Date.now();
    await db.transaction(async () => {
      await db.prepare('INSERT INTO conversations (id, created_at, last_message_at) VALUES (?, ?, ?)').run(cid, now, now);
      const ins = db.prepare('INSERT INTO conversation_participants (conversation_id, user_id, joined_at) VALUES (?, ?, ?)');
      await ins.run(cid, userId, now);
      await ins.run(cid, row.publisher_id, now);
    })();
    return { conversationId: cid, created: true };
  });
};

export default routes;
