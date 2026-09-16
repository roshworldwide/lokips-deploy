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

/** Resumes are documents, not media — 10 MB is plenty and bounds parse cost. */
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

/** A skill with a proficiency, written by the resume parser and the iOS form. */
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

/**
 * "Published" (Bapu, 12 Sep 2026) means BOTH of these:
 *   - a resume is uploaded OR professional fields are saved
 *     (experience or education or skills), AND
 *   - the user explicitly turned Corporate View on.
 *
 * This is the first half — is there anything to publish? A draft in Edit
 * Profile is not a publication, so `currentRole` alone does not count.
 */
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

/**
 * Keep `users.cv_published` honest after a professional write: emptying the
 * record un-publishes it, so a profile can never advertise a Corporate View
 * with nothing behind it. Readers (`publicUser`) then trust the flag alone.
 */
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

/**
 * Structured professional details — the data behind each user's Corporate View
 * page, and the redesigned "Professional Details" section of Edit Profile.
 *
 * Routes (mounted at /professional):
 *   GET    /me                  — the viewer's own details (always readable)
 *   PUT    /me                  — replace the whole structured document
 *   POST   /me/resume           — upload a PDF resume, AI-parse it, and return
 *                                 the parsed data for review (does NOT save it)
 *   DELETE /me/resume           — drop the stored resume reference
 *   GET    /:username           — public read for Corporate View
 */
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
      // Corporate View opt-in: whether the profile currently advertises a CV,
      // and whether there is anything to advertise.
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

    // PUT replaces the document, but every field carries a Zod `.default()`, so
    // a client that simply doesn't KNOW about a field would send nothing and
    // have the default written over the user's real data. The web and Android
    // forms still post only the original 13 keys, so without this an edit on
    // web would silently erase the projects, languages, awards, skill levels
    // and extra links entered on iOS.
    //
    // Only keys actually present in the request body are applied; anything the
    // client omitted keeps its stored value. Clearing still works, because
    // clearing sends the key explicitly (`projects: []`).
    const sent = (req.body ?? {}) as Record<string, unknown>;
    const stored = readData(await loadRow(me));
    const data = { ...stored } as Record<string, unknown>;
    for (const key of Object.keys(parsed) as (keyof typeof parsed)[]) {
      if (Object.prototype.hasOwnProperty.call(sent, key)) data[key] = parsed[key];
    }

    await save(me, { data_json: JSON.stringify(data) });
    // Mirror the headline fields onto `users` so existing profile surfaces
    // (and the post serializer) keep working without a second fetch.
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
        // Only MIRROR a value the professional document actually carries.
        // Edit Profile writes these same three columns via PATCH /users/me, so
        // overwriting them unconditionally meant saving a professional profile
        // with an empty headline wiped the role, company and skills the user
        // had set over there. Clearing them stays the job of Edit Profile,
        // which is the authoritative surface for these columns.
        (data.currentRole as string) || null,
        (data.currentCompany as string) || null,
        Array.isArray(data.skills) && data.skills.length ? JSON.stringify(data.skills) : null,
        Date.now(),
        me,
      );
    // Clearing the record out un-publishes it (see syncPublishedFlag).
    await syncPublishedFlag(me);
    return { ok: true, data };
  });

  /**
   * The explicit Corporate View switch. Nothing on the Lokips profile shows a
   * Corporate View tag until this has been turned on — and it can only be
   * turned on once there is something to show.
   */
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

    // Truncate the STEM, not the whole name: slicing the full string to 80
    // characters cut the extension off a long filename, and the type check
    // below then rejected a perfectly good PDF as an unsupported format.
    const cleaned = basename(file.filename || 'resume.pdf').replace(/[^\w.\-]/g, '_');
    const ext = extname(cleaned).toLowerCase();
    const stem = ext ? cleaned.slice(0, -ext.length) : cleaned;
    const safeName = `${stem.slice(0, 80 - ext.length)}${ext}`;
    // PDF, Word, RTF, plain text and photos are all accepted: a resume exported
    // by a design tool, and every scan or phone photo, has no text layer, so the
    // file itself is what has to be read (see parseResumeFile).
    const kind = resumeKindForExtension(ext);
    if (!kind) throw BadRequest('resume must be a PDF, Word document, RTF, text file or image');

    const buf = await file.toBuffer();
    if (file.file.truncated || buf.length > RESUME_MAX_BYTES) throw BadRequest('resume exceeds the 10 MB limit');

    const id = `resume_${Date.now().toString(36)}_${randomBytes(6).toString('hex')}${ext}`;
    // Stored with a neutral type: the bucket is public, and a resume is never
    // something to render inline (mirrors the uploads route hardening).
    const url = await putObject(id, buf, 'application/octet-stream');

    const outcome = await parseResumeFile(buf, kind, file.mimetype);
    await save(me, { resume_url: url, resume_name: safeName, parsed_at: outcome.ok ? Date.now() : null });

    // The parsed data is RETURNED for review, not saved — the user edits it in
    // the form and an explicit PUT /me commits it (their manual edits must
    // never be clobbered by a re-parse).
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

  /** Re-run parsing on the already-uploaded resume ("Parse Resume Again"). */
  app.post('/me/resume/reparse', { preHandler: requireUser }, async (req) => {
    const me = currentUserId(req);
    const row = await loadRow(me);
    if (!row?.resume_url) throw NotFound('resume');
    const res = await fetch(row.resume_url);
    if (!res.ok) throw BadRequest('stored resume could not be read');
    // Re-read the stored file with the same dispatch as the original upload —
    // the reparse path used to assume PDF, which now would be wrong for every
    // Word document, text file and photo the upload route accepts.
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
    // Remove the FILE too, not just the reference. A resume is a pile of
    // personal data in a public bucket; clearing the row while leaving the
    // object fetchable at its original URL is not what "Remove" means.
    const row = await loadRow(me);
    if (row?.resume_url) await deleteObject(row.resume_url);
    await save(me, { resume_url: null, resume_name: null, parsed_at: null });
    return { ok: true, published: await syncPublishedFlag(me) };
  });

  /** Public read for Corporate View. Respects blocks. */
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
    // Checklist 5.4 (Corporate View Privacy). This endpoint honoured blocks and
    // account status but ignored `is_private`, so a locked account's whole
    // professional record — employer, role, salary expectations, education —
    // was readable by any outsider, and anonymously. Mirrors the gate that
    // GET /users/:username already applies.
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
