import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { getDb } from '../db.js';
import { currentUserId, requireUser } from '../auth/middleware.js';
import { Conflict, Forbidden, NotFound } from '../lib/errors.js';
import { parseBody, parseParams, IdParam } from '../lib/validate.js';
import { makeId } from '../lib/paginate.js';

const CreateCompanyBody = z
  .object({
    name: z.string().trim().min(1).max(160),
    industry: z.string().max(80).optional(),
    size: z.string().max(40).optional(),
    website: z.string().url().nullable().optional(),
    country: z.string().max(80).optional(),
    city: z.string().max(80).optional(),
    address: z.string().max(400).optional(),
    // Public contact address for the company — deliberately separate from the
    // owner account's email (an identity field tied to verification).
    contactEmail: z.string().email().max(320).nullable().optional(),
    description: z.string().max(4000).default(''),
    tagline: z.string().max(200).optional(),
    avatar: z.string().url().nullable().optional(),
    banner: z.string().url().nullable().optional(),
  })
  .strict();

const UpdateCompanyBody = CreateCompanyBody.partial();

type CompanyRow = {
  id: string;
  owner_id: string;
  name: string;
  industry: string | null;
  size: string | null;
  website: string | null;
  country: string | null;
  city: string | null;
  address: string | null;
  contact_email: string | null;
  description: string;
  tagline: string | null;
  avatar_url: string | null;
  banner_url: string | null;
  verified: number;
  created_at: number;
};

function decorate(c: CompanyRow) {
  return {
    id: c.id,
    ownerId: c.owner_id,
    name: c.name,
    industry: c.industry,
    size: c.size,
    website: c.website,
    country: c.country,
    city: c.city,
    address: c.address,
    contactEmail: c.contact_email,
    description: c.description,
    tagline: c.tagline,
    avatar: c.avatar_url,
    banner: c.banner_url,
    verified: !!c.verified,
    createdAt: c.created_at,
  };
}

const routes: FastifyPluginAsync = async (app) => {
  app.post('/', { preHandler: requireUser }, async (req, reply) => {
    const userId = currentUserId(req);
    const body = parseBody(req, CreateCompanyBody);
    const db = getDb();
    if (await db.prepare('SELECT 1 FROM companies WHERE name = ?').get(body.name)) throw Conflict('company name already taken');
    const id = makeId('cmp');
    const now = Date.now();
    await db.prepare(
      `INSERT INTO companies (id, owner_id, name, industry, size, website, country, city, address, contact_email, description, tagline, avatar_url, banner_url, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      id,
      userId,
      body.name,
      body.industry ?? null,
      body.size ?? null,
      body.website ?? null,
      body.country ?? null,
      body.city ?? null,
      body.address ?? null,
      body.contactEmail ?? null,
      body.description,
      body.tagline ?? null,
      body.avatar ?? null,
      body.banner ?? null,
      now,
    );
    const row = (await db.prepare('SELECT * FROM companies WHERE id = ?').get(id)) as CompanyRow;
    reply.code(201);
    return { company: decorate(row) };
  });

  // GET /mine — viewer's owned companies. MUST be declared before /:id
  // below, otherwise Fastify routes /mine → /:id with id="mine".
  app.get('/mine', { preHandler: requireUser }, async (req) => {
    const userId = currentUserId(req);
    const rows = (await getDb()
      .prepare(
        `SELECT * FROM companies WHERE owner_id = ? ORDER BY created_at DESC LIMIT 200`,
      )
      .all(userId)) as CompanyRow[];
    return { companies: rows.map((r) => decorate(r)) };
  });

  app.get('/:id', async (req) => {
    const { id } = parseParams(req, IdParam);
    const row = (await getDb().prepare('SELECT * FROM companies WHERE id = ?').get(id)) as CompanyRow | undefined;
    if (!row) throw NotFound('company not found');
    return { company: decorate(row) };
  });

  app.patch('/:id', { preHandler: requireUser }, async (req) => {
    const userId = currentUserId(req);
    const { id } = parseParams(req, IdParam);
    const body = parseBody(req, UpdateCompanyBody);
    const db = getDb();
    const row = (await db.prepare('SELECT owner_id FROM companies WHERE id = ?').get(id)) as { owner_id: string } | undefined;
    if (!row) throw NotFound('company not found');
    if (row.owner_id !== userId) throw Forbidden('not your company');
    const M: Record<string, string> = {
      name: 'name',
      industry: 'industry',
      size: 'size',
      website: 'website',
      country: 'country',
      city: 'city',
      address: 'address',
      contactEmail: 'contact_email',
      description: 'description',
      tagline: 'tagline',
      avatar: 'avatar_url',
      banner: 'banner_url',
    };
    const sets: string[] = [];
    const vals: unknown[] = [];
    for (const [k, v] of Object.entries(body)) {
      const col = M[k];
      if (!col) continue;
      sets.push(`${col} = ?`);
      vals.push(v);
    }
    if (sets.length) await db.prepare(`UPDATE companies SET ${sets.join(', ')} WHERE id = ?`).run(...vals, id);
    const updated = (await db.prepare('SELECT * FROM companies WHERE id = ?').get(id)) as CompanyRow;
    return { company: decorate(updated) };
  });
};

export default routes;
