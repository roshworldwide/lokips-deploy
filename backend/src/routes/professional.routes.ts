import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { basename, extname } from 'node:path';
import { randomBytes } from 'node:crypto';
import { getDb } from '../db.js';
import { currentUserId, optionalUser, requireUser, tryCurrentUserId } from '../auth/middleware.js';
import { BadRequest, NotFound } from '../lib/errors.js';
import { parseBody, parseParams } from '../lib/validate.js';
import { putObject, deleteObject } from '../lib/storage.js';
import { hasBlockedViewer } from '../lib/blocks.js';
import {
  EMPTY_PROFESSIONAL,
  parseResumeFile,
  resumeKindForExtension,
  resumeParsingEnabled,
  type ProfessionalData,
} from '../lib/resumeParse.js';

const RESUME_MAX_BYTES = 10 * 1024 * 1024;

const ExperienceSchema = z.object({
  company: z.string().max(160).default(''),
  title: z.string().max(160).default(''),
  employmentType: z.string().max(60).default(''),
  startDate: z.string().max(40).default(''),
  endDate: z.string().max(40).default(''),
  current: z.boolean().default(false),
  location: z.string().max(120).default(''),
  description: z.array(z.string().max(600)).max(30).default([]),
  achievements: z.array(z.string().max(600)).max(30).default([]),
  technologies: z.array(z.string().max(60)).max(40).default([]),
});

const EducationSchema = z.object({
  institution: z.string().max(200).default(''),
  degree: z.string().max(160).default(''),
  fieldOfStudy: z.string().max(160).default(''),
  startYear: z.string().max(20).default(''),
  endYear: z.string().max(20).default(''),
  grade: z.string().max(40).default(''),
  location: z.string().max(120).default(''),
  description: z.string().max(2000).default(''),
});

const CertificationSchema = z.object({
  name: z.string().max(200).default(''),
  issuer: z.string().max(200).default(''),
  year: z.string().max(20).default(''),
  credentialId: z.string().max(200).default(''),
  credentialUrl: z.string().max(2048).default(''),
  expiryDate: z.string().max(40).default(''),
  noExpiry: z.boolean().default(true),
});

const SkillLevelSchema = z.object({
  skill: z.string().min(1).max(60),
  proficiency: z.enum(['Beginner', 'Intermediate', 'Advanced', 'Expert']).default('Intermediate'),
});

const ProjectSchema = z.object({
  title: z.string().max(200).default(''),
  description: z.string().max(2000).default(''),
  technologies: z.array(z.string().max(60)).max(40).default([]),
  githubUrl: z.string().max(2048).default(''),
  liveUrl: z.string().max(2048).default(''),
  imageUrl: z.string().max(2048).default(''),
  featured: z.boolean().default(false),
});

const LanguageSchema = z.object({
  language: z.string().min(1).max(80),
  proficiency: z
    .enum(['Native', 'Fluent', 'Professional', 'Intermediate', 'Beginner'])
    .default('Professional'),
});

const AwardSchema = z.object({
  title: z.string().max(200).default(''),
  organization: z.string().max(200).default(''),
  year: z.string().max(20).default(''),
  description: z.string().max(2000).default(''),
});

const ProfessionalSchema = z
  .object({
    currentRole: z.string().max(160).default(''),
    currentCompany: z.string().max(160).default(''),
    industry: z.string().max(120).default(''),
    yearsOfExperience: z.string().max(20).default(''),
    summary: z.string().max(2000).default(''),
    experiences: z.array(ExperienceSchema).max(25).default([]),
    education: z.array(EducationSchema).max(15).default([]),
    skills: z.array(z.string().min(1).max(60)).max(80).default([]),
    skillLevels: z.array(SkillLevelSchema).max(80).default([]),
    certifications: z.array(CertificationSchema).max(30).default([]),
    projects: z.array(ProjectSchema).max(30).default([]),
    languages: z.array(LanguageSchema).max(30).default([]),
    awards: z.array(AwardSchema).max(30).default([]),
    achievements: z.array(z.string().max(600)).max(30).default([]),
    portfolioUrl: z.string().max(2048).default(''),
    linkedinUrl: z.string().max(2048).default(''),
    githubUrl: z.string().max(2048).default(''),
    websiteUrl: z.string().max(2048).default(''),
    twitterUrl: z.string().max(2048).default(''),
    leetcodeUrl: z.string().max(2048).default(''),
    codeforcesUrl: z.string().max(2048).default(''),
    hackerrankUrl: z.string().max(2048).default(''),
    behanceUrl: z.string().max(2048).default(''),
    dribbbleUrl: z.string().max(2048).default(''),
  })
  .strict();

const UsernameParam = z.object({ username: z.string().min(1).max(60) }).strict();

const PublishBody = z.object({ published: z.boolean() }).strict();

function hasPublishableContent(row: ProRow | undefined): boolean {
  if (!row) return false;
  if (row.resume_url) return true;
  const data = readData(row);
  return (
    (data.experiences?.length ?? 0) > 0 ||
    (data.education?.length ?? 0) > 0 ||
    (data.skills?.length ?? 0) > 0
  );
}

async function syncPublishedFlag(userId: string): Promise<boolean> {
  const stillHasContent = hasPublishableContent(await loadRow(userId));
  if (stillHasContent) return true;
  await getDb().prepare('UPDATE users SET cv_published = 0, updated_at = ? WHERE id = ?').run(Date.now(), userId);
  return false;
}

interface ProRow {
  user_id: string;
  resume_url: string | null;
  resume_name: string | null;
  parsed_at: number | null;
  data_json: string;
  updated_at: number;
}

function readData(row: ProRow | undefined): ProfessionalData {
  if (!row) return { ...EMPTY_PROFESSIONAL };
  try {
    return { ...EMPTY_PROFESSIONAL, ...(JSON.parse(row.data_json) as ProfessionalData) };
  } catch {
    return { ...EMPTY_PROFESSIONAL };
  }
}

async function loadRow(userId: string): Promise<ProRow | undefined> {
  return (await getDb().prepare('SELECT * FROM user_professional WHERE user_id = ?').get(userId)) as ProRow | undefined;
}

async function save(userId: string, patch: Partial<ProRow>): Promise<void> {
  const db = getDb();
  const now = Date.now();
  const existing = await loadRow(userId);
  if (existing) {
    const sets: string[] = [];
    const vals: unknown[] = [];
    for (const [k, v] of Object.entries(patch)) {
      sets.push(`${k} = ?`);
      vals.push(v);
    }
    sets.push('updated_at = ?');
    vals.push(now);
    await db.prepare(`UPDATE user_professional SET ${sets.join(', ')} WHERE user_id = ?`).run(...vals, userId);
  } else {
    await db
      .prepare(
        'INSERT INTO user_professional (user_id, resume_url, resume_name, parsed_at, data_json, updated_at) VALUES (?, ?, ?, ?, ?, ?)',
      )
      .run(
        userId,
        patch.resume_url ?? null,
        patch.resume_name ?? null,
        patch.parsed_at ?? null,
        patch.data_json ?? JSON.stringify(EMPTY_PROFESSIONAL),
        now,
      );
  }
}

const routes: FastifyPluginAsync = async (app) => {
  app.get('/me', { preHandler: requireUser }, async (req) => {
    const me = currentUserId(req);
    const row = await loadRow(me);
    return {
      data: readData(row),
      resumeUrl: row?.resume_url ?? null,
      resumeName: row?.resume_name ?? null,
      parsedAt: row?.parsed_at ?? null,
      parsingAvailable: resumeParsingEnabled(),
      published: !!(
        (await getDb().prepare('SELECT cv_published FROM users WHERE id = ?').get(me)) as
          { cv_published?: number } | undefined
      )?.cv_published,
      canPublish: hasPublishableContent(row),
    };
  });

  app.put('/me', { preHandler: requireUser }, async (req) => {
    const me = currentUserId(req);
    const parsed = parseBody(req, ProfessionalSchema);

    const sent = (req.body ?? {}) as Record<string, unknown>;
    const stored = readData(await loadRow(me));
    const data = { ...stored } as Record<string, unknown>;
    for (const key of Object.keys(parsed) as (keyof typeof parsed)[]) {
      if (Object.prototype.hasOwnProperty.call(sent, key)) data[key] = parsed[key];
    }

    await save(me, { data_json: JSON.stringify(data) });
    await getDb()
      .prepare(
        `UPDATE users SET
           "current_role"       = COALESCE(?, "current_role"),
           professional_company = COALESCE(?, professional_company),
           skills_json          = COALESCE(?, skills_json),
           updated_at           = ?
         WHERE id = ?`,
      )
      .run(
        (data.currentRole as string) || null,
        (data.currentCompany as string) || null,
        Array.isArray(data.skills) && data.skills.length ? JSON.stringify(data.skills) : null,
        Date.now(),
        me,
      );
    await syncPublishedFlag(me);
    return { ok: true, data };
  });

  app.put('/me/publish', { preHandler: requireUser }, async (req) => {
    const me = currentUserId(req);
    const { published } = parseBody(req, PublishBody);
    if (published && !hasPublishableContent(await loadRow(me))) {
      throw BadRequest('Add a resume, experience, education or skills before publishing your Corporate View.');
    }
    await getDb()
      .prepare('UPDATE users SET cv_published = ?, updated_at = ? WHERE id = ?')
      .run(published ? 1 : 0, Date.now(), me);
    return { ok: true, published };
  });

  app.post('/me/resume', { preHandler: requireUser }, async (req) => {
    const me = currentUserId(req);
    if (!req.isMultipart()) throw BadRequest('multipart/form-data expected');
    const file = await req.file();
    if (!file) throw BadRequest('no file uploaded');

    const cleaned = basename(file.filename || 'resume.pdf').replace(/[^\w.\-]/g, '_');
    const ext = extname(cleaned).toLowerCase();
    const stem = ext ? cleaned.slice(0, -ext.length) : cleaned;
    const safeName = `${stem.slice(0, 80 - ext.length)}${ext}`;
    const kind = resumeKindForExtension(ext);
    if (!kind) throw BadRequest('resume must be a PDF, Word document, RTF, text file or image');

    const buf = await file.toBuffer();
    if (file.file.truncated || buf.length > RESUME_MAX_BYTES) throw BadRequest('resume exceeds the 10 MB limit');

    const id = `resume_${Date.now().toString(36)}_${randomBytes(6).toString('hex')}${ext}`;
    const url = await putObject(id, buf, 'application/octet-stream');

    const outcome = await parseResumeFile(buf, kind, file.mimetype);
    await save(me, { resume_url: url, resume_name: safeName, parsed_at: outcome.ok ? Date.now() : null });

    return {
      ok: true,
      resumeUrl: url,
      resumeName: safeName,
      parsed: outcome.ok,
      data: outcome.ok ? outcome.data : null,
      message: outcome.ok
        ? "We've auto-filled your details from the resume. Please review and edit if needed."
        : outcome.message,
    };
  });

  app.post('/me/resume/reparse', { preHandler: requireUser }, async (req) => {
    const me = currentUserId(req);
    const row = await loadRow(me);
    if (!row?.resume_url) throw NotFound('resume');
    const res = await fetch(row.resume_url);
    if (!res.ok) throw BadRequest('stored resume could not be read');
    const storedExt = extname(new URL(row.resume_url).pathname).toLowerCase();
    const storedKind = resumeKindForExtension(storedExt) ?? 'pdf';
    const outcome = await parseResumeFile(
      Buffer.from(await res.arrayBuffer()),
      storedKind,
      res.headers.get('content-type') ?? '',
    );
    if (outcome.ok) await save(me, { parsed_at: Date.now() });
    return {
      ok: true,
      parsed: outcome.ok,
      data: outcome.ok ? outcome.data : null,
      message: outcome.ok
        ? "We've re-parsed your resume. Please review and edit if needed."
        : outcome.message,
    };
  });

  app.delete('/me/resume', { preHandler: requireUser }, async (req) => {
    const me = currentUserId(req);
    const row = await loadRow(me);
    if (row?.resume_url) await deleteObject(row.resume_url);
    await save(me, { resume_url: null, resume_name: null, parsed_at: null });
    return { ok: true, published: await syncPublishedFlag(me) };
  });

  app.get('/:username', { preHandler: optionalUser }, async (req) => {
    const { username } = parseParams(req, UsernameParam);
    const db = getDb();
    const owner = (await db
      .prepare(
        "SELECT id, is_private FROM users WHERE username = ? AND deleted_at IS NULL AND COALESCE(status, 'active') = 'active'",
      )
      .get(username.replace(/^@/, ''))) as { id: string; is_private?: number } | undefined;
    if (!owner) throw NotFound('user');
    const viewer = tryCurrentUserId(req);
    if (await hasBlockedViewer(owner.id, viewer)) throw NotFound('user');
    if (owner.is_private && viewer !== owner.id) {
      const follows = viewer
        ? await db.prepare('SELECT 1 AS ok FROM follows WHERE follower_id = ? AND followed_id = ?').get(viewer, owner.id)
        : null;
      if (!follows) return { data: EMPTY_PROFESSIONAL, updatedAt: null, isLocked: true };
    }
    const row = await loadRow(owner.id);
    return { data: readData(row), updatedAt: row?.updated_at ?? null };
  });
};

export default routes;
