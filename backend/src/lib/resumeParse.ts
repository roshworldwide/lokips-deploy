/**
 * Resume text → structured professional details, via the OpenAI API.
 *
 * The resume file itself never reaches the server: it's read and parsed
 * into plain text entirely in the user's browser (PDF via pdfjs-dist, DOCX
 * via mammoth's browser build) and kept only in their IndexedDB. This module
 * takes that already-extracted text — sent for a single request and never
 * persisted — and asks the model to return STRICT JSON matching
 * {@link ProfessionalData}, the shape that powers each user's Corporate View
 * page. Everything is best-effort by design: a field the model can't find
 * confidently is left empty for the user to fill in, and any failure (no API
 * key, model error, timeout) surfaces as a typed result rather than an
 * exception, so the request never fails hard.
 */
import { createHash } from 'node:crypto';
import OpenAI from 'openai';
import type { ChatCompletionContentPart, ChatCompletionMessageParam } from 'openai/resources/chat/completions';
import { env } from '../env.js';
import { getDb } from '../db.js';

type ChatMessage = ChatCompletionMessageParam;
type ChatContentPart = ChatCompletionContentPart;

export interface WorkExperience {
  company: string;
  title: string;
  employmentType: string; // "Full-time", "Part-time", "Contract", "Internship", "Freelance"
  startDate: string;   // "Jan 2022" — free text, as printed on the resume
  endDate: string;     // "Present" when current
  current: boolean;
  location: string;
  description: string[];
  achievements: string[];
  technologies: string[];
}

export interface Education {
  institution: string;
  degree: string;
  fieldOfStudy: string;
  startYear: string;
  endYear: string;
  grade: string;
  location: string;
  description: string;
}

export interface Certification {
  name: string;
  issuer: string;
  year: string;
  credentialId: string;
  credentialUrl: string;
  expiryDate: string;
  noExpiry: boolean;
}

export type SkillProficiency = 'Beginner' | 'Intermediate' | 'Advanced' | 'Expert';
export interface SkillLevel {
  skill: string;
  proficiency: SkillProficiency;
}

export interface ProjectEntry {
  title: string;
  description: string;
  technologies: string[];
  githubUrl: string;
  liveUrl: string;
  imageUrl: string;
  featured: boolean;
}

export type LanguageProficiency = 'Native' | 'Fluent' | 'Professional' | 'Intermediate' | 'Beginner';
export interface LanguageEntry {
  language: string;
  proficiency: LanguageProficiency;
}

export interface AwardEntry {
  title: string;
  organization: string;
  year: string;
  description: string;
}

export interface ProfessionalData {
  /** The person's name as written on the resume — Corporate View shows this, not the Lokips display name. */
  fullName: string;
  currentRole: string;
  currentCompany: string;
  industry: string;
  yearsOfExperience: string;
  summary: string;
  experiences: WorkExperience[];
  education: Education[];
  skills: string[];
  skillLevels: SkillLevel[];
  certifications: Certification[];
  projects: ProjectEntry[];
  languages: LanguageEntry[];
  awards: AwardEntry[];
  achievements: string[];
  portfolioUrl: string;
  linkedinUrl: string;
  githubUrl: string;
  websiteUrl: string;
  twitterUrl: string;
  leetcodeUrl: string;
  codeforcesUrl: string;
  hackerrankUrl: string;
  behanceUrl: string;
  dribbbleUrl: string;
}

export const EMPTY_PROFESSIONAL: ProfessionalData = {
  fullName: '',
  currentRole: '',
  currentCompany: '',
  industry: '',
  yearsOfExperience: '',
  summary: '',
  experiences: [],
  education: [],
  skills: [],
  skillLevels: [],
  certifications: [],
  projects: [],
  languages: [],
  awards: [],
  achievements: [],
  portfolioUrl: '',
  linkedinUrl: '',
  githubUrl: '',
  websiteUrl: '',
  twitterUrl: '',
  leetcodeUrl: '',
  codeforcesUrl: '',
  hackerrankUrl: '',
  behanceUrl: '',
  dribbbleUrl: '',
};

export function resumeParsingEnabled(): boolean {
  return Boolean(env.OPENAI_API_KEY);
}

let client: OpenAI | null = null;
function getClient(): OpenAI {
  if (!client) {
    client = new OpenAI({ apiKey: env.OPENAI_API_KEY, timeout: 90_000, maxRetries: 1 });
  }
  return client;
}

/** Bump when SYSTEM_PROMPT, SCHEMA or the derivation rules change — it is part of the cache key. */
const PARSE_VERSION = 'v3';

const SYSTEM_PROMPT = `You are a deterministic resume extractor. Copy what the resume says into JSON. Do not summarise, infer, rewrite, rank or guess. The same resume must always produce the same JSON, so follow these rules exactly.

READING
1. Read the whole document: header, every page, margins and footer. Flatten multi-column layouts in reading order (left column top to bottom, then right column).
2. Every string is copied from the document with its original wording, spelling and capitalisation. Only trim whitespace and re-join a line that was broken mid-sentence. Never paraphrase.
3. If a value is not printed, use "" (or [] for a list). Never invent or infer employers, dates, schools, skills, projects, awards or links. Never compute anything (no totals of years, no "current role").
4. Keep entries and list items in the order they are printed. Never sort or reorder. One output entry per printed entry: never merge two, never split one.

FIELDS
- fullName: the name at the top of the document, exactly as printed.
- industry: one value from the allowed list, taken from the employer and role of the FIRST experience entry printed. "" when there is no experience or the text does not make it clear.
- summary: the body of a section headed Summary, Profile, About or Objective, copied verbatim. "" when there is no such section. Never write one.
- experiences: every job, internship or freelance engagement in a Work / Experience / Employment section.
  - title, company, location: as printed ("" when absent).
  - startDate, endDate: as printed ("Jan 2022", "2020", "03/2021"). If the range ends in Present, Current, Now, Till date or Ongoing, endDate is "Present" and current is true; otherwise current is false.
  - employmentType: only when Full-time, Part-time, Contract, Internship or Freelance is printed for that entry, or the title contains "Intern" (then Internship). Otherwise "".
  - description: every bullet or sentence under the entry, one string each, in order.
  - achievements: only bullets printed under a sub-heading literally named Achievements, Key Achievements or Accomplishments inside that entry. Otherwise [].
  - technologies: technology, tool and framework names literally written in that entry's text, in order of first appearance, no duplicates.
- education: every degree or programme printed, one entry each. Split a line such as "B.Tech, Computer Science, IIT Bombay (2016-2020)" into institution, degree, fieldOfStudy, startYear, endYear. grade is the GPA, percentage or honours exactly as printed. description is any extra text printed under the entry, "" if none.
- skills: items from sections headed Skills, Technical Skills, Tools, Tech Stack, Technologies or Core Competencies only. One short tag per item, no sentences, no duplicates, printed order. Do NOT add skills mentioned in job or project bullets.
- skillLevels: an entry only when the document itself prints a level for that skill. Expert or Master => Expert; Advanced, Proficient or Strong => Advanced; Intermediate or Working knowledge => Intermediate; Beginner, Basic, Familiar or Learning => Beginner. No printed level => no entry.
- certifications: every certification or licence printed. year is the four-digit year printed, credentialId and credentialUrl only when printed.
- projects: entries from a Projects / Personal Projects / Side Projects section only, never jobs. description is that entry's printed text joined with single spaces. technologies are literal mentions in that entry. githubUrl and liveUrl only when printed for that project.
- languages: spoken or written human languages only, never programming languages. Native or Mother tongue => Native; Fluent or Full professional => Fluent; Professional, Working or Business => Professional; Intermediate or Conversational => Intermediate; Beginner, Basic or Elementary => Beginner; no level printed => Professional.
- awards: every award, honour or scholarship printed. year is the four-digit year printed.
- achievements: bullets under a top-level section headed Achievements or Accomplishments only. Otherwise [].
- Links: every URL or handle printed anywhere (header, contact block, Links section, body text), as a full "https://..." URL, routed by domain: linkedin.com => linkedinUrl; github.com => githubUrl; twitter.com or x.com => twitterUrl; leetcode.com => leetcodeUrl; codeforces.com => codeforcesUrl; hackerrank.com => hackerrankUrl; behance.net => behanceUrl; dribbble.com => dribbbleUrl. Any other personal domain or bio-link URL => websiteUrl, unless the resume labels it "Portfolio", then portfolioUrl. Never invent a link, never put an email address in a link field. If two URLs fit one field, keep the first one printed.

Return only the JSON object.`;

const INDUSTRIES = [
  'Software', 'Finance', 'Healthcare', 'Education', 'Manufacturing', 'Retail', 'Consulting',
  'Media', 'Telecom', 'Government', 'Other', '',
] as const;
const EMPLOYMENT_TYPES = ['Full-time', 'Part-time', 'Contract', 'Internship', 'Freelance', ''] as const;

// Strict structured output: the API rejects anything off-schema, so the shape
// and every enum value can no longer vary between runs.
const S = { type: 'string' } as const;
const B = { type: 'boolean' } as const;
const list = (items: object) => ({ type: 'array', items });
const enumOf = (values: readonly string[]) => ({ type: 'string', enum: [...values] });
const obj = (props: Record<string, object>) => ({
  type: 'object',
  properties: props,
  required: Object.keys(props),
  additionalProperties: false,
});
const SCHEMA = obj({
  fullName: S,
  industry: enumOf(INDUSTRIES),
  summary: S,
  experiences: list(obj({
    company: S, title: S, employmentType: enumOf(EMPLOYMENT_TYPES), startDate: S, endDate: S, current: B, location: S,
    description: list(S), achievements: list(S), technologies: list(S),
  })),
  education: list(obj({
    institution: S, degree: S, fieldOfStudy: S, startYear: S, endYear: S, grade: S, location: S, description: S,
  })),
  skills: list(S),
  skillLevels: list(obj({ skill: S, proficiency: enumOf(['Beginner', 'Intermediate', 'Advanced', 'Expert']) })),
  certifications: list(obj({ name: S, issuer: S, year: S, credentialId: S, credentialUrl: S })),
  projects: list(obj({ title: S, description: S, technologies: list(S), githubUrl: S, liveUrl: S })),
  languages: list(obj({ language: S, proficiency: enumOf(['Native', 'Fluent', 'Professional', 'Intermediate', 'Beginner']) })),
  awards: list(obj({ title: S, organization: S, year: S, description: S })),
  achievements: list(S),
  portfolioUrl: S, linkedinUrl: S, githubUrl: S, websiteUrl: S, twitterUrl: S,
  leetcodeUrl: S, codeforcesUrl: S, hackerrankUrl: S, behanceUrl: S, dribbbleUrl: S,
});

export type ParseOutcome =
  | { ok: true; data: ProfessionalData }
  | { ok: false; reason: 'disabled' | 'unreadable' | 'failed'; message: string };

/**
 * The instruction that accompanies a file the model reads itself, rather than
 * text we extracted for it. Spelled out because a resume that arrives this way
 * is precisely the one with no text layer — a design export, a scan, a photo —
 * so the model is doing the reading, and it should be told that plainly.
 */
const FILE_USER_PROMPT =
  'Read this resume in full and return the JSON object described in your instructions. ' +
  'The document may be an image, a scan, or a design-tool export with no text layer — ' +
  'read the text off the page visually in that case. Preserve reading order across ' +
  'multi-column layouts, and read every page.';

/** Coerce whatever the model returned into a complete, well-typed object. */
function normalize(raw: unknown): ProfessionalData {
  const o = (raw ?? {}) as Record<string, unknown>;
  const str = (v: unknown): string => (typeof v === 'string' ? v.trim() : '');
  const strList = (v: unknown): string[] =>
    Array.isArray(v) ? v.map(str).filter(Boolean).slice(0, 60) : [];

  return {
    fullName: str(o.fullName),
    currentRole: str(o.currentRole),
    currentCompany: str(o.currentCompany),
    industry: str(o.industry),
    yearsOfExperience: str(o.yearsOfExperience),
    summary: str(o.summary),
    experiences: Array.isArray(o.experiences)
      ? (o.experiences as Record<string, unknown>[]).slice(0, 25).map((e) => ({
          company: str(e?.company),
          title: str(e?.title),
          employmentType: str(e?.employmentType),
          startDate: str(e?.startDate),
          endDate: str(e?.endDate),
          current: Boolean(e?.current) || str(e?.endDate).toLowerCase() === 'present',
          location: str(e?.location),
          description: strList(e?.description),
          achievements: strList(e?.achievements),
          technologies: strList(e?.technologies),
        }))
      : [],
    education: Array.isArray(o.education)
      ? (o.education as Record<string, unknown>[]).slice(0, 15).map((e) => ({
          institution: str(e?.institution),
          degree: str(e?.degree),
          fieldOfStudy: str(e?.fieldOfStudy),
          startYear: str(e?.startYear),
          endYear: str(e?.endYear),
          grade: str(e?.grade),
          location: str(e?.location),
          description: str(e?.description),
        }))
      : [],
    skills: strList(o.skills),
    skillLevels: Array.isArray(o.skillLevels)
      ? (o.skillLevels as Record<string, unknown>[])
          .slice(0, 80)
          .map((s) => ({
            skill: str(s?.skill),
            proficiency: (SKILL_PROFICIENCIES as readonly string[]).includes(str(s?.proficiency))
              ? (str(s?.proficiency) as SkillProficiency)
              : 'Intermediate' as SkillProficiency,
          }))
          .filter((s) => s.skill)
      : [],
    certifications: Array.isArray(o.certifications)
      ? (o.certifications as Record<string, unknown>[]).slice(0, 30).map((c) => ({
          name: str(c?.name),
          issuer: str(c?.issuer),
          year: str(c?.year),
          credentialId: str(c?.credentialId),
          credentialUrl: str(c?.credentialUrl),
          expiryDate: '',
          noExpiry: true,
        }))
      : [],
    projects: Array.isArray(o.projects)
      ? (o.projects as Record<string, unknown>[]).slice(0, 30).map((p) => ({
          title: str(p?.title),
          description: str(p?.description),
          technologies: strList(p?.technologies),
          githubUrl: str(p?.githubUrl),
          liveUrl: str(p?.liveUrl),
          imageUrl: '',
          featured: false,
        }))
      : [],
    languages: Array.isArray(o.languages)
      ? (o.languages as Record<string, unknown>[]).slice(0, 20).map((l) => ({
          language: str(l?.language),
          proficiency: (LANGUAGE_PROFICIENCIES as readonly string[]).includes(str(l?.proficiency))
            ? (str(l?.proficiency) as LanguageProficiency)
            : 'Professional',
        }))
      : [],
    awards: Array.isArray(o.awards)
      ? (o.awards as Record<string, unknown>[]).slice(0, 30).map((a) => ({
          title: str(a?.title),
          organization: str(a?.organization),
          year: str(a?.year),
          description: str(a?.description),
        }))
      : [],
    achievements: strList(o.achievements),
    portfolioUrl: str(o.portfolioUrl),
    linkedinUrl: str(o.linkedinUrl),
    githubUrl: str(o.githubUrl),
    websiteUrl: str(o.websiteUrl),
    twitterUrl: str(o.twitterUrl),
    leetcodeUrl: str(o.leetcodeUrl),
    codeforcesUrl: str(o.codeforcesUrl),
    hackerrankUrl: str(o.hackerrankUrl),
    behanceUrl: str(o.behanceUrl),
    dribbbleUrl: str(o.dribbbleUrl),
  };
}

const LANGUAGE_PROFICIENCIES = ['Native', 'Fluent', 'Professional', 'Intermediate', 'Beginner'] as const;
const SKILL_PROFICIENCIES = ['Beginner', 'Intermediate', 'Advanced', 'Expert'] as const;

// ─── deterministic post-processing ───────────────────────────────────────────
// Everything below is computed in code from what the model copied, so it can
// never disagree between two runs.

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

/** "Jan 2022" / "January 2022" / "03/2021" / "2020" / "Present" → months since year 0, or null. */
function monthIndex(raw: string, isEnd: boolean, now: Date): number | null {
  const t = raw.toLowerCase().trim();
  if (!t) return null;
  if (/\b(present|current|now|till date|to date|ongoing)\b/.test(t)) return now.getFullYear() * 12 + now.getMonth();
  const named = /([a-z]{3})[a-z]*\.?,?\s*'?(\d{4})/.exec(t);
  if (named && MONTHS.includes(named[1])) return Number(named[2]) * 12 + MONTHS.indexOf(named[1]);
  const numeric = /\b(\d{1,2})\s*[/.-]\s*(\d{4})\b/.exec(t);
  if (numeric && Number(numeric[1]) >= 1 && Number(numeric[1]) <= 12) return Number(numeric[2]) * 12 + Number(numeric[1]) - 1;
  const year = /\b(?:19|20)\d{2}\b/.exec(t);
  return year ? Number(year[0]) * 12 + (isEnd ? 11 : 0) : null;
}

/** Whole years covered by the experience entries; overlapping roles count once. */
export function yearsOfExperience(experiences: WorkExperience[], now = new Date()): string {
  const spans: [number, number][] = [];
  for (const e of experiences) {
    const a = monthIndex(e.startDate, false, now);
    const b = monthIndex(e.current ? 'Present' : e.endDate, true, now);
    if (a !== null && b !== null && b >= a) spans.push([a, b]);
  }
  spans.sort((x, y) => x[0] - y[0]);
  let months = 0;
  let end = -Infinity;
  for (const [a, b] of spans) {
    months += Math.max(0, b - Math.max(a, end));
    end = Math.max(end, b);
  }
  const years = Math.round(months / 12);
  return years > 0 ? String(years) : '';
}

const dedupe = (items: string[]) => {
  const seen = new Set<string>();
  return items.filter((i) => {
    const k = i.toLowerCase();
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
};

/** Fields the model is no longer asked to judge, filled from the copied ones. */
export function derive(data: ProfessionalData, now = new Date()): ProfessionalData {
  const current = data.experiences.find((e) => e.current);
  const skills = dedupe([
    ...data.skills,
    ...data.experiences.flatMap((e) => e.technologies),
    ...data.projects.flatMap((p) => p.technologies),
  ]).slice(0, 60);
  const printed = new Map(data.skillLevels.map((s) => [s.skill.toLowerCase(), s.proficiency]));
  return {
    ...data,
    currentRole: current?.title ?? '',
    currentCompany: current?.company ?? '',
    yearsOfExperience: yearsOfExperience(data.experiences, now),
    skills,
    // A level is only known when the resume printed one; every other skill gets the neutral default.
    skillLevels: skills.map((skill) => ({ skill, proficiency: printed.get(skill.toLowerCase()) ?? 'Intermediate' })),
  };
}

// ─── same input → same output ────────────────────────────────────────────────
// Even a constrained model can wobble on an ambiguous layout. The first result
// for a given document is stored and every later parse of it returns that
// exact JSON. The key includes PARSE_VERSION and the model, so a prompt or
// model change re-parses instead of serving stale output.

const cacheKey = (input: string | Buffer) =>
  createHash('sha256').update(`${PARSE_VERSION}\0${env.SEARCH_ANSWER_MODEL}\0`).update(input).digest('hex');

async function cacheGet(key: string): Promise<string | null> {
  try {
    const row = (await getDb().prepare('SELECT data_json FROM resume_parse_cache WHERE hash = ?').get(key)) as
      | { data_json: string }
      | undefined;
    return row?.data_json ?? null;
  } catch (err) {
    console.error('[resumeParse] cache read failed', err instanceof Error ? err.message : err);
    return null;
  }
}

async function cachePut(key: string, json: string): Promise<void> {
  try {
    await getDb()
      .prepare('INSERT INTO resume_parse_cache (hash, data_json, created_at) VALUES (?, ?, ?) ON CONFLICT (hash) DO NOTHING')
      .run(key, json, Date.now());
  } catch (err) {
    console.error('[resumeParse] cache write failed', err instanceof Error ? err.message : err);
  }
}

/** Stable input: identical resumes that differ only in line endings or spacing hash the same. */
const canonicalText = (text: string) =>
  text.replace(/\r\n?/g, '\n').replace(/[ \t]+/g, ' ').replace(/ ?\n ?/g, '\n').replace(/\n{3,}/g, '\n\n').trim();

/**
 * Turn already-extracted resume text (pulled from the PDF/DOCX client-side,
 * in the browser) into structured professional data. Never throws. The text
 * is used for this one request only — it's never written to disk or the
 * database.
 */
export async function parseResume(text: string): Promise<ParseOutcome> {
  if (!resumeParsingEnabled()) {
    return { ok: false, reason: 'disabled', message: 'Resume parsing is not configured on this server.' };
  }

  if (text.trim().length < 120) {
    return {
      ok: false,
      reason: 'unreadable',
      message: "We couldn't read enough text from this resume. Fill the fields in manually, or try a different file.",
    };
  }

  try {
    // Cap the payload: resumes are short, and this bounds cost on a
    // pathological upload.
    const input = canonicalText(text).slice(0, 24_000);
    return await runParse(
      [
        { role: 'system', content: SYSTEM_PROMPT },
        { role: 'user', content: input },
      ],
      'text',
      cacheKey(input),
    );
  } catch (err) {
    console.error('[resumeParse]', err instanceof Error ? err.message : err);
    return {
      ok: false,
      reason: 'failed',
      message: "We couldn't parse this resume automatically. Please fill the fields in manually.",
    };
  }
}

/**
 * Shared tail of both parse paths: run the request, then turn whatever came
 * back into a ParseOutcome. Every failure mode below produced an identical
 * "we couldn't parse this" before, which made the difference between "the model
 * refused", "the answer was truncated" and "the key is wrong" invisible in
 * production.
 */
async function runParse(messages: ChatMessage[], label: string, key: string): Promise<ParseOutcome> {
  const hit = await cacheGet(key);
  if (hit) return { ok: true, data: derive(normalize(JSON.parse(hit))) };

  const model = env.SEARCH_ANSWER_MODEL;
  const isReasoning = /^(gpt-5|o\d)/.test(model);
  const res = await getClient().chat.completions.create({
    model,
    // Reasoning models (gpt-5*, o*) spend part of this same budget on hidden
    // reasoning tokens before they ever emit visible JSON — 8000 left too
    // little room for a resume with a long work history, so the response got
    // cut off mid-object, JSON.parse threw, and every one of those requests
    // silently fell back to the much cruder client-side heuristic parser. That
    // was the actual "bad quality parsing" people were seeing.
    max_completion_tokens: 16000,
    response_format: { type: 'json_schema', json_schema: { name: 'resume', strict: true, schema: SCHEMA } },
    // Extraction, not writing: same resume in, same JSON out. temperature 0 is
    // rejected by reasoning models, so they only get the best-effort seed.
    seed: 42,
    ...(isReasoning ? { reasoning_effort: 'low' as const } : { temperature: 0 }),
    messages,
  });

  const choice = res.choices[0];
  if (!choice || choice.message.refusal) {
    return { ok: false, reason: 'failed', message: 'Automatic parsing was declined. Please fill the fields manually.' };
  }
  if (choice.finish_reason === 'length') {
    console.error(`[resumeParse:${label}] truncated: hit max_completion_tokens before finishing JSON`);
    return {
      ok: false,
      reason: 'failed',
      message: 'This resume was too long for automatic parsing to finish. Please fill the fields in manually.',
    };
  }
  const content = (choice.message.content ?? '').trim();
  if (!content) return { ok: false, reason: 'failed', message: 'Parsing returned nothing. Please fill the fields manually.' };
  const data = normalize(JSON.parse(content));
  await cachePut(key, content);
  return { ok: true, data: derive(data) };
}

/** What the model can be handed directly, as opposed to text we extracted. */
export type ParsableFileType = 'pdf' | 'image';

const IMAGE_MIME: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
};

/** The MIME type to declare for `filename`, or null if it isn't one we send. */
export function parsableMimeType(filename: string): string | null {
  const dot = filename.lastIndexOf('.');
  const ext = dot === -1 ? '' : filename.slice(dot).toLowerCase();
  if (ext === '.pdf') return 'application/pdf';
  return IMAGE_MIME[ext] ?? null;
}

/**
 * Parse a resume by handing the FILE to the model instead of text.
 *
 * This is what makes image-only documents work at all. Resumes arrive in three
 * shapes: a word processor document exported to PDF, a LaTeX build, and — very
 * commonly now — a PDF generated by an AI tool or a design tool, which is often
 * a rendered image with no text layer behind it. The first two extract cleanly;
 * the third extracts to nothing, and no amount of parser work changes that,
 * because there is no text in the file to find. Sending the file itself lets
 * the model read the page the way a person would.
 *
 * Deliberately the FALLBACK, not the default: when a text layer exists it is
 * the exact bytes the author typed, so extracting it is both more faithful than
 * reading pixels and much cheaper — a PDF handed over as a file is billed per
 * rendered page. `parseResumeSmart` picks between them.
 */
export async function parseResumeFile(
  buf: Buffer,
  filename: string,
  type: ParsableFileType,
): Promise<ParseOutcome> {
  if (!resumeParsingEnabled()) {
    return { ok: false, reason: 'disabled', message: 'Resume parsing is not configured on this server.' };
  }
  const mimeType = parsableMimeType(filename) ?? (type === 'pdf' ? 'application/pdf' : 'image/png');
  const dataUri = `data:${mimeType};base64,${buf.toString('base64')}`;

  try {
    const filePart: ChatContentPart =
      type === 'pdf'
        ? { type: 'file', file: { filename, file_data: dataUri } }
        : { type: 'image_url', image_url: { url: dataUri } };

    return await runParse(
      [
        { role: 'system', content: SYSTEM_PROMPT },
        { role: 'user', content: [filePart, { type: 'text', text: FILE_USER_PROMPT }] },
      ],
      'file',
      cacheKey(buf),
    );
  } catch (err) {
    console.error('[resumeParse:file]', err instanceof Error ? err.message : err);
    return {
      ok: false,
      reason: 'failed',
      message: "We couldn't read this resume automatically. Please fill the fields in manually.",
    };
  }
}

/**
 * Parse a resume file whichever way suits it, so all three kinds of resume work
 * through one call:
 *
 *   1. a written document exported to PDF   → has a text layer → parsed as text
 *   2. a LaTeX build                        → has a text layer → parsed as text
 *   3. an AI/design-tool export, scan, photo → no text layer   → sent to the model
 *
 * `extractText` is injected rather than imported so this module stays free of
 * the pdf.js dependency — callers that already extracted text pass a closure.
 */
export async function parseResumeSmart(opts: {
  buf: Buffer;
  filename: string;
  /** Text already extracted from the file, if any was recoverable. */
  text: string | null;
  /** Whether the raw file is a shape the model can read directly. */
  fileType: ParsableFileType | null;
}): Promise<ParseOutcome & { via?: 'text' | 'file' }> {
  if (!resumeParsingEnabled()) {
    return { ok: false, reason: 'disabled', message: 'Resume parsing is not configured on this server.' };
  }

  // A usable text layer is the faithful, cheap path — take it when it exists.
  if (opts.text && opts.text.trim().length >= 120) {
    const viaText = await parseResume(opts.text);
    if (viaText.ok) return { ...viaText, via: 'text' };
    // A text layer that the model couldn't make sense of is worth one retry as
    // a file: extraction can silently mangle a multi-column or table-heavy
    // layout into word soup that reads fine as pixels.
    if (viaText.reason === 'disabled' || !opts.fileType) return viaText;
  }

  if (!opts.fileType) {
    return {
      ok: false,
      reason: 'unreadable',
      message:
        "We couldn't read text from that document, and it isn't a format we can read visually. " +
        'Upload it as a PDF or an image, or fill the fields in manually.',
    };
  }
  const viaFile = await parseResumeFile(opts.buf, opts.filename, opts.fileType);
  return viaFile.ok ? { ...viaFile, via: 'file' } : viaFile;
}
