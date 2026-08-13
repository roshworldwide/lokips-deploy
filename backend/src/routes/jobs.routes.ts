import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { getDb } from '../db.js';
import { currentUserId, optionalUser, requireUser, tryCurrentUserId } from '../auth/middleware.js';
import { BadRequest, Conflict, Forbidden, NotFound } from '../lib/errors.js';
import { parseBody, parseParams, parseQuery, IdParam } from '../lib/validate.js';
import { makeId } from '../lib/paginate.js';
import { createOrder, publicOrder } from '../lib/orders.js';

const HOT_JOB_PRICE = 499; // matches Work.tsx
const HOT_APP_PRICE = 199;

const CreateJobBody = z
  .object({
    title: z.string().trim().min(1).max(200),
    company: z.string().max(160).optional(),
    location: z.string().max(160).optional(),
    mode: z.enum(['remote', 'hybrid', 'onsite']).optional(),
    type: z.enum(['full_time', 'part_time', 'contract', 'internship']).optional(),
    salary: z.string().max(80).optional(),
    experience: z.string().max(80).optional(),
    description: z.string().max(8000).default(''),
    skills: z.array(z.string().min(1).max(60)).max(30).default([]),
    tags: z.array(z.string().min(1).max(40)).max(20).default([]),
  })
  .strict();

const UpdateJobBody = CreateJobBody.partial();

const ListQuery = z
  .object({
    q: z.string().max(80).optional(),
    mode: z.enum(['remote', 'hybrid', 'onsite']).optional(),
    type: z.enum(['full_time', 'part_time', 'contract', 'internship']).optional(),
    publisherId: z.string().max(128).optional(),
    limit: z.coerce.number().int().min(1).max(100).default(50),
  })
  .strict();

const BuyCreditsBody = z.object({ kind: z.enum(['hot_job', 'hot_app']), quantity: z.number().int().min(1).max(50) }).strict();

type JobRow = {
  id: string;
  publisher_id: string;
  title: string;
  company: string | null;
  location: string | null;
  mode: string | null;
  type: string | null;
  salary: string | null;
  experience: string | null;
  skills_json: string;
  tags_json: string;
  description: string;
  is_hot: number;
  hot_until: number | null;
  created_at: number;
};

/**
 * @param viewerId  When set, the payload carries this viewer's own application
 *   state (`hasApplied` / `applicationStatus`). Without it every client had to
 *   guess, so the Apply button stayed enabled on a job the user had already
 *   applied to and the second submit died on the server's duplicate guard
 *   (client 2026-08-11: "it's allowing user to apply multiple times").
 */
async function decorateJob(row: JobRow, viewerId?: string | null) {
  const db = getDb();
  const pub = (await db
    .prepare('SELECT id, name, username, avatar_url FROM users WHERE id = ?')
    .get(row.publisher_id)) as { id: string; name: string; username: string; avatar_url: string | null } | undefined;
  const mine = viewerId
    ? ((await db
        .prepare('SELECT status FROM job_applications WHERE job_id = ? AND applicant_id = ?')
        .get(row.id, viewerId)) as { status: string } | undefined)
    : undefined;
  return {
    hasApplied: !!mine,
    applicationStatus: mine?.status ?? null,
    id: row.id,
    title: row.title,
    company: row.company,
    location: row.location,
    mode: row.mode,
    type: row.type,
    salary: row.salary,
    experience: row.experience,
    description: row.description,
    skills: JSON.parse(row.skills_json) as string[],
    tags: JSON.parse(row.tags_json) as string[],
    isHot: !!row.is_hot,
    hotUntil: row.hot_until,
    publisherId: row.publisher_id,
    publisherName: pub?.name ?? null,
    publisherHandle: pub?.username ?? null,
    publisherAvatar: pub?.avatar_url ?? null,
    createdAt: row.created_at,
  };
}

async function getCredits(userId: string) {
  const db = getDb();
  let row = (await db.prepare('SELECT hot_jobs_remaining, hot_apps_remaining FROM job_credits WHERE user_id = ?').get(userId)) as
    | { hot_jobs_remaining: number; hot_apps_remaining: number }
    | undefined;
  if (!row) {
    await db.prepare('INSERT INTO job_credits (user_id, hot_jobs_remaining, hot_apps_remaining, updated_at) VALUES (?, 0, 0, ?)').run(
      userId,
      Date.now(),
    );
    row = { hot_jobs_remaining: 0, hot_apps_remaining: 0 };
  }
  return row;
}

const routes: FastifyPluginAsync = async (app) => {
  app.post('/jobs', { preHandler: requireUser }, async (req, reply) => {
    const userId = currentUserId(req);
    const body = parseBody(req, CreateJobBody);
    const id = makeId('job');
    const now = Date.now();
    await getDb()
      .prepare(
        `INSERT INTO jobs (id, publisher_id, title, company, location, mode, type, salary, experience, skills_json, tags_json, description, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        id,
        userId,
        body.title,
        body.company ?? null,
        body.location ?? null,
        body.mode ?? null,
        body.type ?? null,
        body.salary ?? null,
        body.experience ?? null,
        JSON.stringify(body.skills),
        JSON.stringify(body.tags),
        body.description,
        now,
      );
    const row = (await getDb().prepare('SELECT * FROM jobs WHERE id = ?').get(id)) as JobRow;
    reply.code(201);
    return { job: await decorateJob(row) };
  });

  app.get('/jobs', { preHandler: optionalUser }, async (req) => {
    const q = parseQuery(req, ListQuery);
    const params: unknown[] = [];
    let where = '1=1';
    if (q.publisherId) {
      where += ' AND publisher_id = ?';
      params.push(q.publisherId);
    }
    if (q.mode) {
      where += ' AND mode = ?';
      params.push(q.mode);
    }
    if (q.type) {
      where += ' AND type = ?';
      params.push(q.type);
    }
    if (q.q) {
      where += ' AND (title ILIKE ? OR company ILIKE ? OR description ILIKE ?)';
      const like = `%${q.q.replace(/[%_]/g, '')}%`;
      params.push(like, like, like);
    }
    const rows = (await getDb()
      .prepare(`SELECT * FROM jobs WHERE ${where} ORDER BY is_hot DESC, created_at DESC LIMIT ?`)
      .all(...params, q.limit)) as JobRow[];
    const viewerId = tryCurrentUserId(req);
    return { jobs: await Promise.all(rows.map((r) => decorateJob(r, viewerId))) };
  });

  app.get('/jobs/:id', { preHandler: optionalUser }, async (req) => {
    const { id } = parseParams(req, IdParam);
    const row = (await getDb().prepare('SELECT * FROM jobs WHERE id = ?').get(id)) as JobRow | undefined;
    if (!row) throw NotFound('job not found');
    return { job: await decorateJob(row, tryCurrentUserId(req)) };
  });

  app.patch('/jobs/:id', { preHandler: requireUser }, async (req) => {
    const userId = currentUserId(req);
    const { id } = parseParams(req, IdParam);
    const body = parseBody(req, UpdateJobBody);
    const db = getDb();
    const row = (await db.prepare('SELECT publisher_id FROM jobs WHERE id = ?').get(id)) as { publisher_id: string } | undefined;
    if (!row) throw NotFound('job not found');
    if (row.publisher_id !== userId) throw Forbidden('not your job');
    const M: Record<string, string> = {
      title: 'title',
      company: 'company',
      location: 'location',
      mode: 'mode',
      type: 'type',
      salary: 'salary',
      experience: 'experience',
      description: 'description',
    };
    const sets: string[] = [];
    const vals: unknown[] = [];
    for (const [k, v] of Object.entries(body)) {
      if (k === 'skills' || k === 'tags') {
        sets.push(k === 'skills' ? 'skills_json = ?' : 'tags_json = ?');
        vals.push(JSON.stringify(v));
        continue;
      }
      const col = M[k];
      if (!col) continue;
      sets.push(`${col} = ?`);
      vals.push(v);
    }
    if (sets.length) await db.prepare(`UPDATE jobs SET ${sets.join(', ')} WHERE id = ?`).run(...vals, id);
    const updated = (await db.prepare('SELECT * FROM jobs WHERE id = ?').get(id)) as JobRow;
    return { job: await decorateJob(updated) };
  });

  app.delete('/jobs/:id', { preHandler: requireUser }, async (req) => {
    const userId = currentUserId(req);
    const { id } = parseParams(req, IdParam);
    const db = getDb();
    const row = (await db.prepare('SELECT publisher_id FROM jobs WHERE id = ?').get(id)) as { publisher_id: string } | undefined;
    if (!row) throw NotFound('job not found');
    if (row.publisher_id !== userId) throw Forbidden('not your job');
    await db.prepare('DELETE FROM jobs WHERE id = ?').run(id);
    return { ok: true };
  });

  app.post('/jobs/:id/promote', { preHandler: requireUser }, async (req) => {
    const userId = currentUserId(req);
    const { id } = parseParams(req, IdParam);
    const db = getDb();
    const row = (await db.prepare('SELECT publisher_id FROM jobs WHERE id = ?').get(id)) as { publisher_id: string } | undefined;
    if (!row) throw NotFound('job not found');
    if (row.publisher_id !== userId) throw Forbidden('not your job');
    const credits = await getCredits(userId);
    if (credits.hot_jobs_remaining <= 0) throw BadRequest('no hot job credits — buy more first');
    await db.transaction(async () => {
      await db.prepare('UPDATE jobs SET is_hot = 1, hot_until = ? WHERE id = ?').run(Date.now() + 1000 * 60 * 60 * 24 * 7, id);
      await db.prepare('UPDATE job_credits SET hot_jobs_remaining = hot_jobs_remaining - 1, updated_at = ? WHERE user_id = ?').run(
        Date.now(),
        userId,
      );
    })();
    return { ok: true };
  });

  app.get('/me/job-credits', { preHandler: requireUser }, async (req) => {
    const userId = currentUserId(req);
    const c = await getCredits(userId);
    return { hotJobs: c.hot_jobs_remaining, hotApps: c.hot_apps_remaining, prices: { hotJob: HOT_JOB_PRICE, hotApp: HOT_APP_PRICE } };
  });

  app.post('/me/job-credits/buy', { preHandler: requireUser }, async (req, reply) => {
    // Credits are now PAID: create an order. Credits are added only when the
    // order is paid (auto in dev / via verified webhook in production).
    const userId = currentUserId(req);
    const body = parseBody(req, BuyCreditsBody);
    const { order, keyId } = await createOrder(userId, 'job_credits', {
      creditKind: body.kind,
      quantity: body.quantity,
    });
    reply.code(201);
    return {
      order: publicOrder(order),
      razorpay:
        order.status === 'paid'
          ? null
          : { keyId, orderId: order.provider_order_id, amount: order.amount_inr * 100, currency: order.currency },
      ok: order.status === 'paid',
    };
  });

  // ── Job Applications ────────────────────────────────────────────────────────

  // The whole apply form. Everything past `coverNote`/`isHot` used to be
  // collected by the clients and silently dropped (migration 025 gave them
  // columns) — the publisher's application view had nothing to show.
  const ApplyBody = z
    .object({
      coverNote: z.string().max(2000).optional(),
      isHot: z.boolean().default(false),
      phone: z.string().max(40).optional(),
      currentRole: z.string().max(160).optional(),
      experience: z.string().max(80).optional(),
      expectedSalary: z.string().max(80).optional(),
      noticePeriod: z.string().max(80).optional(),
      whyInterested: z.string().max(2000).optional(),
    })
    .strict();

  app.post('/jobs/:id/apply', { preHandler: requireUser }, async (req, reply) => {
    const userId = currentUserId(req);
    const { id } = parseParams(req, IdParam);
    const body = parseBody(req, ApplyBody);
    const db = getDb();
    const job = (await db.prepare('SELECT id, publisher_id FROM jobs WHERE id = ?').get(id)) as { id: string; publisher_id: string } | undefined;
    if (!job) throw NotFound('job not found');
    if (job.publisher_id === userId) throw BadRequest('cannot apply to your own job');
    // One application per person per job, permanently. This was already a 400,
    // but a 400 is indistinguishable from a validation failure, so clients
    // couldn't render honest copy — it's a 409 `Conflict` now.
    const existing = await db.prepare('SELECT 1 FROM job_applications WHERE job_id = ? AND applicant_id = ?').get(id, userId);
    if (existing) throw Conflict('You have already applied to this job.');
    const now = Date.now();
    const insert = `INSERT INTO job_applications
        (job_id, applicant_id, cover_note, is_hot, applied_at,
         phone, applicant_role, experience, expected_salary, notice_period, why_interested)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`;
    const values = (isHot: 0 | 1) => [
      id,
      userId,
      body.coverNote ?? null,
      isHot,
      now,
      body.phone ?? null,
      body.currentRole ?? null,
      body.experience ?? null,
      body.expectedSalary ?? null,
      body.noticePeriod ?? null,
      body.whyInterested ?? null,
    ];
    if (body.isHot) {
      const credits = await getCredits(userId);
      if (credits.hot_apps_remaining <= 0) throw BadRequest('no hot application credits — buy more first');
      await db.transaction(async () => {
        await db.prepare(insert).run(...values(1));
        await db.prepare('UPDATE job_credits SET hot_apps_remaining = hot_apps_remaining - 1, updated_at = ? WHERE user_id = ?').run(now, userId);
      })();
    } else {
      await db.prepare(insert).run(...values(0));
    }
    reply.code(201);
    return { ok: true, status: 'pending' };
  });

  /**
   * Withdrawal is refused (client 2026-08-11: a user must never be able to
   * apply to the same job twice "at no condition"). Deleting the row was the
   * loophole — withdraw, then apply again. Kept as a route rather than removed
   * so already-shipped clients get this explanation instead of a 404.
   */
  app.delete('/jobs/:id/apply', { preHandler: requireUser }, async (req) => {
    const userId = currentUserId(req);
    const { id } = parseParams(req, IdParam);
    const existing = await getDb()
      .prepare('SELECT 1 FROM job_applications WHERE job_id = ? AND applicant_id = ?')
      .get(id, userId);
    if (!existing) throw NotFound('you have not applied to this job');
    throw Conflict('Applications cannot be withdrawn once submitted.');
  });

  app.get('/jobs/:id/applications', { preHandler: requireUser }, async (req) => {
    const userId = currentUserId(req);
    const { id } = parseParams(req, IdParam);
    const db = getDb();
    const job = (await db.prepare('SELECT publisher_id FROM jobs WHERE id = ?').get(id)) as { publisher_id: string } | undefined;
    if (!job) throw NotFound('job not found');
    if (job.publisher_id !== userId) throw Forbidden('not your job');
    const rows = (await db.prepare(`
      SELECT ja.applicant_id, ja.status, ja.is_hot, ja.applied_at, ja.cover_note,
             ja.phone, ja.applicant_role, ja.experience, ja.expected_salary,
             ja.notice_period, ja.why_interested,
             u.name, u.username, u.avatar_url, u.email, u.tagline, u.location
      FROM job_applications ja
      JOIN users u ON u.id = ja.applicant_id
      WHERE ja.job_id = ?
      ORDER BY ja.is_hot DESC, ja.applied_at ASC
    `).all(id)) as any[];
    return {
      applications: rows.map((r) => ({
        applicantId: r.applicant_id,
        name: r.name,
        username: r.username,
        avatar: r.avatar_url,
        status: r.status,
        isHot: !!r.is_hot,
        coverNote: r.cover_note,
        appliedAt: r.applied_at,
        // The rest of the submitted form — the publisher opens this as the
        // application itself, so it has to carry the answers.
        email: r.email,
        phone: r.phone,
        currentRole: r.applicant_role,
        experience: r.experience,
        expectedSalary: r.expected_salary,
        noticePeriod: r.notice_period,
        whyInterested: r.why_interested,
        applicantTagline: r.tagline,
        applicantLocation: r.location,
      })),
    };
  });

  const ApplicationStatusBody = z
    .object({ status: z.enum(['pending', 'shortlisted', 'accepted', 'rejected']) })
    .strict();
  const ApplicantParam = z.object({ id: z.string().min(1), applicantId: z.string().min(1) }).strict();

  app.patch('/jobs/:id/applications/:applicantId', { preHandler: requireUser }, async (req) => {
    const userId = currentUserId(req);
    const { id, applicantId } = parseParams(req, ApplicantParam);
    const { status } = parseBody(req, ApplicationStatusBody);
    const db = getDb();
    const job = (await db.prepare('SELECT publisher_id FROM jobs WHERE id = ?').get(id)) as { publisher_id: string } | undefined;
    if (!job) throw NotFound('job not found');
    if (job.publisher_id !== userId) throw Forbidden('not your job');
    const existing = await db
      .prepare('SELECT 1 FROM job_applications WHERE job_id = ? AND applicant_id = ?')
      .get(id, applicantId);
    if (!existing) throw NotFound('application not found');
    await db.prepare('UPDATE job_applications SET status = ? WHERE job_id = ? AND applicant_id = ?').run(status, id, applicantId);
    return { ok: true, status };
  });

  app.get('/me/applications', { preHandler: requireUser }, async (req) => {
    const userId = currentUserId(req);
    const rows = (await getDb().prepare(`
      SELECT job_id, status, is_hot, applied_at
      FROM job_applications
      WHERE applicant_id = ?
      ORDER BY applied_at DESC
    `).all(userId)) as any[];
    return {
      applications: rows.map((r) => ({
        jobId: r.job_id,
        status: r.status,
        isHot: !!r.is_hot,
        appliedAt: r.applied_at,
      })),
    };
  });
};

export default routes;
