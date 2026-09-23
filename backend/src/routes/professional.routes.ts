import type { FastifyPluginAsync, FastifyReply, FastifyRequest } from 'fastify';
import { randomBytes } from 'node:crypto';
import { z } from 'zod';
import { getDb } from '../db.js';
import { currentUserId, optionalUser, requireUser, tryCurrentUserId } from '../auth/middleware.js';
import { BadRequest, NotFound } from '../lib/errors.js';
import { parseBody, parseParams } from '../lib/validate.js';
import { hasBlockedViewer } from '../lib/blocks.js';
import {
  EMPTY_PROFESSIONAL,
  parseResume,
  parseResumeSmart,
  resumeParsingEnabled,
  type ProfessionalData,
} from '../lib/resumeParse.js';
import { extractResumeText, resumeFileType, type ResumeFileType } from '../lib/resumeExtract.js';
import { makeId } from '../lib/paginate.js';
import { sanitizeFilename } from '../lib/filenames.js';
import { deletePrivateObject, isPrivateRef, privateRefId, putPrivateObject, readPrivateObject, signPrivateUrl } from '../lib/storage.js';
import { isCvPublished } from '../lib/cvPublished.js';

/**
 * Bounds the text payload for a single parse request — generous for even a
 * multi-page resume, and cheap to reject before it reaches the model.
 */
const RESUME_TEXT_MAX_CHARS = 40_000;

/**
 * Upload ceiling for `POST /me/resume`. Matches what both clients already
 * enforce before picking a file (web `MAX_RESUME_MB`, Android
 * `MAX_RESUME_BYTES`), so the limit a user hits is the one they were told.
 */
const RESUME_MAX_BYTES = 10 * 1024 * 1024;

const ExperienceSchema = z.object({
  company: z.string().max(160).default(''),
  title: z.string().max(160).default(''),
  employmentType: z.string().max(40).default(''),
  startDate: z.string().max(40).default(''),
  endDate: z.string().max(40).default(''),
  current: z.boolean().default(false),
  location: z.string().max(120).default(''),
  description: z.array(z.string().max(600)).max(30).default([]),
  achievements: z.array(z.string().max(600)).max(30).default([]),
  technologies: z.array(z.string().max(60)).max(30).default([]),
});

const EducationSchema = z.object({
  institution: z.string().max(200).default(''),
  degree: z.string().max(160).default(''),
  fieldOfStudy: z.string().max(160).default(''),
  startYear: z.string().max(20).default(''),
  endYear: z.string().max(20).default(''),
  grade: z.string().max(40).default(''),
  location: z.string().max(120).default(''),
  description: z.string().max(600).default(''),
});

const CertificationSchema = z.object({
  name: z.string().max(200).default(''),
  issuer: z.string().max(200).default(''),
  year: z.string().max(20).default(''),
  credentialId: z.string().max(120).default(''),
  credentialUrl: z.string().max(2048).default(''),
  expiryDate: z.string().max(40).default(''),
  noExpiry: z.boolean().default(true),
});

const SkillLevelSchema = z
  .object({
    skill: z.string().min(1).max(60),
    proficiency: z.enum(['Beginner', 'Intermediate', 'Advanced', 'Expert']).default('Intermediate'),
  })
  .strict();

const ProjectSchema = z
  .object({
    title: z.string().max(160).default(''),
    description: z.string().max(1000).default(''),
    technologies: z.array(z.string().max(60)).max(30).default([]),
    githubUrl: z.string().max(2048).default(''),
    liveUrl: z.string().max(2048).default(''),
    imageUrl: z.string().max(2048).default(''),
    featured: z.boolean().default(false),
  })
  .strict();

const LanguageSchema = z
  .object({
    language: z.string().max(80).default(''),
    proficiency: z.enum(['Native', 'Fluent', 'Professional', 'Intermediate', 'Beginner']).default('Professional'),
  })
  .strict();

const AwardSchema = z
  .object({
    title: z.string().max(200).default(''),
    organization: z.string().max(200).default(''),
    year: z.string().max(20).default(''),
    description: z.string().max(600).default(''),
  })
  .strict();

const ProfessionalSchema = z
  .object({
    fullName: z.string().max(160).default(''),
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
    languages: z.array(LanguageSchema).max(20).default([]),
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

const ResumeParseBody = z
  .object({
    // Plain text already extracted from the PDF/DOCX in the browser — the
    // file itself is never sent here. May be empty when client-side
    // extraction couldn't read the file (e.g. a scanned/image-only PDF);
    // `parseResume` turns that into an "unreadable" outcome, and the
    // filename is still saved so the section shows the upload happened.
    text: z.string().max(RESUME_TEXT_MAX_CHARS).default(''),
    fileName: z.string().max(160).optional(),
  })
  .strict();

interface ProRow {
  user_id: string;
  resume_name: string | null;
  parsed_at: number | null;
  data_json: string;
  updated_at: number;
  share_token: string | null;
  /** `private:<id>` reference to the original uploaded file — see lib/storage.ts. */
  resume_ref: string | null;
}

const RESUME_CONTENT_TYPES: Record<ResumeFileType, string> = {
  pdf: 'application/pdf',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  image: 'application/octet-stream',
  text: 'text/plain',
};

/**
 * Stores the uploaded resume as a PRIVATE object (never a public URL — see
 * checklist 4.4 and lib/storage.ts) and clears out whatever file was there
 * before, so a re-upload doesn't leak the previous one in the bucket forever.
 */
async function storeResumeFile(userId: string, type: ResumeFileType, buf: Buffer): Promise<string> {
  const existing = await loadRow(userId);
  if (existing?.resume_ref) await deletePrivateObject(existing.resume_ref);
  return putPrivateObject(makeId('resume'), buf, RESUME_CONTENT_TYPES[type]);
}

const SHARE_TOKEN_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
const SHARE_TOKEN_LENGTH = 20;

/** Unguessable 20-char token — see migration 041. */
function generateShareToken(): string {
  const bytes = randomBytes(SHARE_TOKEN_LENGTH);
  let out = '';
  for (let i = 0; i < SHARE_TOKEN_LENGTH; i++) out += SHARE_TOKEN_ALPHABET[bytes[i] % SHARE_TOKEN_ALPHABET.length];
  return out;
}

/** Returns the user's Corporate View share token, generating and persisting one on first use. */
async function ensureShareToken(userId: string): Promise<string> {
  const row = await loadRow(userId);
  if (row?.share_token) return row.share_token;
  const token = generateShareToken();
  await save(userId, { share_token: token });
  return token;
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

/** In-app-only (no push, per copy deck v2 §7) — resume parsing failed. */
async function notifyResumeParseFailed(userId: string): Promise<void> {
  await getDb()
    .prepare(
      `INSERT INTO notifications (id, user_id, type, payload_json, created_at)
       VALUES (?, ?, 'resume_parse_failed', ?, ?)`,
    )
    .run(
      makeId('ntf'),
      userId,
      JSON.stringify({ title: "Resume didn't parse 💀", body: 'PDF ya DOCX daal, image nahi. Ya manually fill kar, 3 min.' }),
      Date.now(),
    );
}

/**
 * Mirrors the headline fields (role, company, skills) onto `users` so
 * existing profile surfaces — including the post serializer — keep working
 * without a second fetch. Shared by every write path that saves a full
 * `ProfessionalData` document: an explicit `PUT /me` and a successful resume
 * parse alike.
 */
async function mirrorHeadlineFields(userId: string, data: ProfessionalData): Promise<void> {
  await getDb()
    .prepare('UPDATE users SET "current_role" = ?, professional_company = ?, skills_json = ?, updated_at = ? WHERE id = ?')
    .run(data.currentRole || null, data.currentCompany || null, JSON.stringify(data.skills), Date.now(), userId);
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
        'INSERT INTO user_professional (user_id, resume_name, parsed_at, data_json, updated_at, share_token, resume_ref) VALUES (?, ?, ?, ?, ?, ?, ?)',
      )
      .run(
        userId,
        patch.resume_name ?? null,
        patch.parsed_at ?? null,
        patch.data_json ?? JSON.stringify(EMPTY_PROFESSIONAL),
        now,
        patch.share_token ?? null,
        patch.resume_ref ?? null,
      );
  }
}

/**
 * Structured professional details — the data behind each user's Corporate View
 * page, and the redesigned "Professional Details" section of Edit Profile.
 *
 * Resume import comes in two shapes that return the SAME payload, so a client
 * can pick whichever suits it:
 *
 *   POST /me/resume        — send the file. One request in, filled-in form out.
 *   POST /me/resume/parse  — send text you extracted yourself. This is what the
 *                            shipped web and Android builds call, and it keeps
 *                            working unchanged.
 *
 * `POST /me/resume` exists because resumes arrive in three shapes and only one
 * of them can be handled by pulling text out of the file:
 *
 *   1. a document someone wrote and exported to PDF  → has a text layer
 *   2. a LaTeX build                                 → has a text layer
 *   3. an AI- or design-tool export, a scan, a photo → NO text layer
 *
 * (3) is now common and is why client-side extraction kept "failing" on
 * perfectly good resumes: there is no text in the file to extract, so every
 * parser returns nothing. The endpoint handles all three by extracting text
 * when there is text, and otherwise handing the file straight to the model,
 * which reads the page visually — see `parseResumeSmart`. Text-first because a
 * real text layer is the author's exact bytes: more faithful than reading
 * pixels, and far cheaper than billing a PDF per rendered page.
 *
 * In BOTH cases the resume file itself is also kept (migration 042) — as a
 * PRIVATE object (`lib/storage.ts` putPrivateObject: S3/Supabase with no
 * public-read policy on its prefix, never a bare fetchable URL), alongside
 * the filename label, a parsed-at timestamp, and (on a successful parse) the
 * extracted profile document. Checklist 4.4 ("private ... resumes not
 * publicly accessible") is why it's a private object rather than the public
 * one an earlier build used, which made every uploaded resume fetchable by
 * URL to anyone who had it — not why the file goes unsaved, which it no
 * longer does. `GET /me/resume/file` (owner) and `GET /:username/resume/file`
 * (public, same privacy gate as the rest of Corporate View) serve it back.
 *
 * A successful parse REPLACES the saved professional document wholesale —
 * it does not merge into whatever was there before. Earlier this only
 * returned data for client-side review, on the theory that an explicit
 * PUT /me should be the sole writer so a re-parse couldn't clobber manual
 * edits. In practice that pushed the "old resume vs. new resume" merge onto
 * each client's pre-filled edit form, which showed stale fields from the
 * previous resume that the new one didn't mention. Replacing on the server
 * makes "upload a resume" mean exactly that: the profile becomes what this
 * resume says, full stop.
 *
 * Routes (mounted at /professional):
 *   GET    /me                  — the viewer's own details (always readable)
 *   POST   /me/share-link       — regenerate the Corporate View magic link
 *   PUT    /me                  — replace the whole structured document
 *   POST   /me/resume           — upload the file (PDF/DOCX/image); parse; replace the profile
 *   POST   /me/resume/parse     — AI-parse already-extracted resume text; replace the profile
 *   POST   /me/resume/reparse   — retired path, kept as an alias of the two above for old
 *                                 clients still installed on users' devices
 *   DELETE /me/resume           — clear the resume label AND delete the stored file
 *   GET    /me/resume/file      — download the viewer's own uploaded resume file
 *   GET    /resolve/:token      — magic-link token → username, for the public routes below
 *   GET    /:username           — public read for Corporate View
 *   GET    /:username/resume/file — public download of the original uploaded resume file
 */
const routes: FastifyPluginAsync = async (app) => {
  app.get('/me', { preHandler: requireUser }, async (req) => {
    const me = currentUserId(req);
    const row = await loadRow(me);
    // Corporate View publishes itself the moment there is content to show
    // (see lib/cvPublished.ts) — there is no separate draft state here, so
    // `canPublish` and `published` are always the same value. This is what
    // lets the iOS "Publish Corporate View" switch (built for an explicit
    // publish step) work unchanged against this fork: it reads both fields
    // and shows the switch already on once there is content, with nothing
    // left to do.
    const published = await isCvPublished(me);
    return {
      data: readData(row),
      resumeName: row?.resume_name ?? null,
      parsedAt: row?.parsed_at ?? null,
      parsingAvailable: resumeParsingEnabled(),
      shareToken: await ensureShareToken(me),
      canPublish: published,
      published,
    };
  });

  /**
   * iOS's "Publish Corporate View" switch calls this. There is nothing to
   * flip — a save with content is already published — so this just confirms
   * that and 400s with the same "add content first" reason the switch's own
   * disabled-state hint already gives, for the case a stale client calls it
   * anyway with no content.
   */
  app.put('/me/publish', { preHandler: requireUser }, async (req) => {
    const me = currentUserId(req);
    const published = await isCvPublished(me);
    if (!published) throw BadRequest('add content first');
    return { ok: true, published: true };
  });

  /**
   * Regenerates the Corporate View share token, invalidating any link shared
   * before this call. Corporate View has one active link per user (see
   * `ensureShareToken`) — this is the only way to change it.
   */
  app.post('/me/share-link', { preHandler: requireUser }, async (req) => {
    const me = currentUserId(req);
    const token = generateShareToken();
    await save(me, { share_token: token });
    return { shareToken: token };
  });

  app.put('/me', { preHandler: requireUser }, async (req) => {
    const me = currentUserId(req);
    const data = parseBody(req, ProfessionalSchema);
    await save(me, { data_json: JSON.stringify(data) });
    await mirrorHeadlineFields(me, data);
    return { ok: true, data };
  });

  /**
   * Upload the resume itself: one request in, structured JSON out.
   *
   * The response is byte-for-byte the shape `/me/resume/parse` returns, because
   * both clients already model exactly that (`ResumeParseResult` in web's
   * `lib/api/professional.ts` and Android's `data/model/Professional.kt`) —
   * switching a client to this endpoint is a change to what it SENDS, and
   * nothing else.
   *
   * A parse failure is a 200 with `parsed: false` and a message, not an error
   * status: an unreadable scan is a normal outcome of a normal action, and the
   * form behind it stays perfectly usable by hand. Only a malformed request
   * (no file, wrong type, too big) is a 4xx.
   */
  async function handleResumeUpload(req: FastifyRequest) {
    const me = currentUserId(req);
    if (!req.isMultipart()) throw BadRequest('multipart/form-data expected');
    const file = await req.file();
    if (!file) throw BadRequest('no file uploaded');

    // Traversal-proof label: the basename only, and it is never used as a path
    // — nothing about this request touches the filesystem. The extension
    // survives the length cap, because `resumeFileType` below decides what
    // this file IS by reading it.
    const safeName = sanitizeFilename(file.filename, 'resume');

    const type = resumeFileType(safeName);
    if (!type) throw BadRequest('Please upload your resume as a PDF, DOCX, or an image.');

    const buf = await file.toBuffer();
    if (file.file.truncated || buf.length > RESUME_MAX_BYTES) {
      throw BadRequest(`Resumes are limited to ${RESUME_MAX_BYTES / (1024 * 1024)} MB.`);
    }

    // Try to lift a text layer out of the file. An image never has one, and
    // an image-only PDF — the shape an AI or design tool exports — doesn't
    // either; both come back not-ok here and are read by the model instead.
    const extracted = await extractResumeText(buf, type);
    const outcome = await parseResumeSmart({
      buf,
      filename: safeName,
      text: extracted.ok ? extracted.text : null,
      fileType: type === 'pdf' ? 'pdf' : type === 'image' ? 'image' : null,
    });

    // Keep the original file regardless of how parsing goes — a failed parse
    // still leaves something the user can download back (see migration 042).
    const resumeRef = await storeResumeFile(me, type, buf);

    // A DOCX with no readable text can't be handed to the model either, so
    // the extractor's own message is the accurate one to show.
    if (!outcome.ok && !extracted.ok && outcome.reason === 'unreadable') {
      await save(me, { resume_name: safeName, parsed_at: null, resume_ref: resumeRef });
      void notifyResumeParseFailed(me);
      return { ok: true, resumeName: safeName, parsed: false, data: null, message: extracted.message };
    }

    if (outcome.ok) {
      await save(me, { resume_name: safeName, parsed_at: Date.now(), data_json: JSON.stringify(outcome.data), resume_ref: resumeRef });
      await mirrorHeadlineFields(me, outcome.data);
    } else {
      await save(me, { resume_name: safeName, parsed_at: null, resume_ref: resumeRef });
      void notifyResumeParseFailed(me);
    }
    return {
      ok: true,
      resumeName: safeName,
      parsed: outcome.ok,
      data: outcome.ok ? outcome.data : null,
      message: outcome.ok
        ? "We've updated your profile from the resume. Please review and edit if needed."
        : outcome.message,
    };
  }

  app.post(
    '/me/resume',
    { preHandler: requireUser, config: { rateLimit: { max: 10, timeWindow: '1 minute' } } },
    handleResumeUpload,
  );

  /**
   * AI-parse resume text the caller extracted itself. This is what the shipped
   * web and Android builds call; `/me/resume` above is the same thing with the
   * extraction done here instead.
   */
  async function handleResumeTextParse(req: FastifyRequest) {
    const me = currentUserId(req);
    const { text, fileName } = parseBody(req, ResumeParseBody);

    const outcome = await parseResume(text);
    // Only overwrite the label if a filename came with this request — a
    // missing one shouldn't silently blank out an existing label.
    const existing = fileName === undefined ? await loadRow(me) : undefined;
    const resumeName = fileName ?? existing?.resume_name ?? null;

    if (outcome.ok) {
      await save(me, { resume_name: resumeName, parsed_at: Date.now(), data_json: JSON.stringify(outcome.data) });
      await mirrorHeadlineFields(me, outcome.data);
    } else {
      await save(me, { resume_name: resumeName, parsed_at: null });
      void notifyResumeParseFailed(me);
    }

    // A successful parse replaces the saved profile wholesale (see the doc
    // comment above this route group) — it is not merely returned for review.
    return {
      ok: true,
      resumeName,
      parsed: outcome.ok,
      data: outcome.ok ? outcome.data : null,
      message: outcome.ok
        ? "We've updated your profile from the resume. Please review and edit if needed."
        : outcome.message,
    };
  }

  app.post('/me/resume/parse', { preHandler: requireUser }, handleResumeTextParse);

  /**
   * Backward-compat alias for clients built before this endpoint was renamed
   * (see API_CHANGES.md — `POST .../resume/reparse` was retired, but old app
   * builds still installed on users' devices keep calling it and 404ing).
   * Dispatches on content type rather than assuming a shape, since the retired
   * route predates both the current file-upload and text-only forms.
   */
  app.post(
    '/me/resume/reparse',
    { preHandler: requireUser, config: { rateLimit: { max: 10, timeWindow: '1 minute' } } },
    async (req) => (req.isMultipart() ? handleResumeUpload(req) : handleResumeTextParse(req)),
  );

  app.delete('/me/resume', { preHandler: requireUser }, async (req) => {
    const me = currentUserId(req);
    const existing = await loadRow(me);
    if (existing?.resume_ref) await deletePrivateObject(existing.resume_ref);
    await save(me, { resume_name: null, parsed_at: null, resume_ref: null });
    return { ok: true };
  });

  /**
   * Sends the original uploaded resume file — the same private-object
   * pattern `tools.routes.ts` uses for library files: redirect to a
   * short-lived signed URL when the store can mint one (S3/Supabase), else
   * stream the bytes back directly (local-disk dev default).
   */
  async function sendResumeFile(row: ProRow | undefined, reply: FastifyReply) {
    if (!row?.resume_ref || !isPrivateRef(row.resume_ref)) throw NotFound('resume');

    const objectId = privateRefId(row.resume_ref);
    const signed = await signPrivateUrl(objectId, 300);
    if (signed) return reply.redirect(302, signed);

    const bytes = await readPrivateObject(objectId);
    if (!bytes) throw NotFound('resume');
    return reply
      .header('Content-Type', 'application/octet-stream')
      .header('Content-Disposition', `attachment; filename="${sanitizeFilename(row.resume_name ?? 'resume', 'resume')}"`)
      .header('Cache-Control', 'private, no-store')
      .send(bytes);
  }

  /** Owner-only download of their own uploaded resume file. */
  app.get('/me/resume/file', { preHandler: requireUser }, async (req, reply) => {
    const me = currentUserId(req);
    return sendResumeFile(await loadRow(me), reply);
  });

  /**
   * Owner lookup plus the full public-read gate: blocks, account status and
   * privacy. Shared by every public route below — the gate lives in one place
   * so a second reader cannot drift out of step with the first.
   *
   * Checklist 5.4 (Corporate View Privacy): `is_private` was once ignored
   * here, so a locked account's whole professional record — employer, role,
   * salary expectations, education — was readable by any outsider, and
   * anonymously. Mirrors the gate `GET /users/:username` applies to the
   * profile itself.
   */
  async function resolvePublicOwner(req: FastifyRequest, rawUsername: string) {
    const db = getDb();
    const owner = (await db
      .prepare(
        `SELECT id, is_private, name, location FROM users
          WHERE username = ? AND deleted_at IS NULL AND COALESCE(status, 'active') = 'active'`,
      )
      .get(rawUsername.replace(/^@/, ''))) as
      | { id: string; is_private: number; name: string | null; location: string | null }
      | undefined;
    if (!owner) throw NotFound('user');
    const viewer = tryCurrentUserId(req);
    if (await hasBlockedViewer(owner.id, viewer)) throw NotFound('user');
    let locked = false;
    if (owner.is_private && viewer !== owner.id) {
      const follows = viewer
        ? await db.prepare('SELECT 1 AS ok FROM follows WHERE follower_id = ? AND followed_id = ?').get(viewer, owner.id)
        : null;
      locked = !follows;
    }
    return { ...owner, locked };
  }

  const ShareTokenParam = z.object({ token: z.string().length(SHARE_TOKEN_LENGTH) }).strict();

  /**
   * Resolves a Corporate View magic link to the username behind it, so
   * `corporateview.lokips.com` can reuse the existing username-keyed fetch
   * (`GET /:username`, `GET /:username/resume/file`) without the link itself
   * ever exposing the username. Privacy/blocks are still enforced downstream
   * by `resolvePublicOwner`, same as any other visit to that username.
   */
  app.get('/resolve/:token', { preHandler: optionalUser }, async (req) => {
    const { token } = parseParams(req, ShareTokenParam);
    const row = (await getDb()
      .prepare(
        `SELECT u.username FROM user_professional p
           JOIN users u ON u.id = p.user_id
          WHERE p.share_token = ? AND u.deleted_at IS NULL AND COALESCE(u.status, 'active') = 'active'`,
      )
      .get(token)) as { username: string } | undefined;
    if (!row) throw NotFound('link');
    return { username: row.username };
  });

  /** Public read for Corporate View. Respects blocks, account status and privacy. */
  app.get('/:username', { preHandler: optionalUser }, async (req) => {
    const { username } = parseParams(req, UsernameParam);
    const owner = await resolvePublicOwner(req, username);
    if (owner.locked) return { data: { ...EMPTY_PROFESSIONAL }, updatedAt: null, isLocked: true };
    const row = await loadRow(owner.id);
    return { data: readData(row), updatedAt: row?.updated_at ?? null };
  });

  /**
   * The member's ORIGINAL uploaded resume file (see migration 042 — kept as a
   * private S3/Supabase object, never a public URL). 404s for a profile that
   * filled in Corporate View by hand rather than uploading a file.
   */
  app.get('/:username/resume/file', { preHandler: optionalUser }, async (req, reply) => {
    const { username } = parseParams(req, UsernameParam);
    const owner = await resolvePublicOwner(req, username);
    if (owner.locked) throw NotFound('user');
    return sendResumeFile(await loadRow(owner.id), reply);
  });
};

export default routes;
