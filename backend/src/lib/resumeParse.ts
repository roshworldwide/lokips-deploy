/**
 * Resume → structured professional details, via the OpenAI API.
 *
 * The user uploads a PDF once; we extract its text and ask the model to return
 * STRICT JSON matching {@link ProfessionalData} — the shape that powers each
 * user's Corporate View page. Everything is best-effort by design: a field the
 * model can't find confidently is left empty for the user to fill in, and any
 * failure (no API key, bad PDF, model error, timeout) surfaces as a typed
 * result rather than an exception, so the upload itself never fails hard.
 */
import OpenAI from 'openai';
import { inflateRawSync } from 'node:zlib';
import { env } from '../env.js';

export interface WorkExperience {
  company: string;
  title: string;
  employmentType: string; // Full-time · Contract · Internship …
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

/** A skill plus how well it is held. */
export interface SkillLevel {
  skill: string;
  proficiency: 'Beginner' | 'Intermediate' | 'Advanced' | 'Expert';
}

export interface PortfolioProject {
  title: string;
  description: string;
  technologies: string[];
  githubUrl: string;
  liveUrl: string;
  imageUrl: string;
  featured: boolean;
}

export interface SpokenLanguage {
  language: string;
  proficiency: 'Native' | 'Fluent' | 'Professional' | 'Intermediate' | 'Beginner';
}

export interface Award {
  title: string;
  organization: string;
  year: string;
  description: string;
}

export interface ProfessionalData {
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
  projects: PortfolioProject[];
  languages: SpokenLanguage[];
  awards: Award[];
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

/**
 * Pull readable text out of a PDF buffer without a native dependency.
 *
 * Handles the common case: FlateDecode content streams whose text is drawn
 * with Tj / TJ operators. Plenty of resumes (especially LaTeX/Word exports)
 * fall into this bucket. When extraction yields too little text to be a real
 * resume we say so, and the caller reports "couldn't read this PDF" rather
 * than sending garbage to the model.
 */
/**
 * The upload kinds the resume pipeline understands. `image` is read by the
 * vision model; everything else is turned into text first.
 */
export type ResumeKind = 'pdf' | 'docx' | 'rtf' | 'text' | 'image';

/** Vision payloads are billed by the image; keep a hard ceiling on them. */
const VISION_MAX_BYTES = 8 * 1024 * 1024;

/** Map a filename extension to how the file should be read. */
export function resumeKindForExtension(ext: string): ResumeKind | null {
  switch (ext.toLowerCase()) {
    case '.pdf': return 'pdf';
    case '.docx': return 'docx';
    case '.rtf': return 'rtf';
    case '.txt':
    case '.md': return 'text';
    case '.png':
    case '.jpg':
    case '.jpeg':
    case '.webp': return 'image';
    default: return null;
  }
}

/**
 * Pull the document text out of a .docx.
 *
 * A .docx is a ZIP whose `word/document.xml` holds the body. Rather than take a
 * dependency for one file, this walks the ZIP central directory — the same
 * hand-rolled, zlib-only approach `extractPdfText` already uses below. The
 * central directory (not the local headers) is the authority on sizes and
 * offsets, because Word may write local headers with zeroed sizes and a
 * trailing data descriptor.
 */
export function extractDocxText(buf: Buffer): string {
  const EOCD_SIG = 0x06054b50;
  const CD_SIG = 0x02014b50;

  // The end-of-central-directory record lives in the last 64KB (comment max).
  let eocd = -1;
  const from = Math.max(0, buf.length - 66_000);
  for (let i = buf.length - 22; i >= from; i -= 1) {
    if (buf.readUInt32LE(i) === EOCD_SIG) { eocd = i; break; }
  }
  if (eocd < 0) return '';

  const entries = buf.readUInt16LE(eocd + 10);
  let ptr = buf.readUInt32LE(eocd + 16);

  for (let n = 0; n < entries; n += 1) {
    if (ptr + 46 > buf.length || buf.readUInt32LE(ptr) !== CD_SIG) return '';
    const method = buf.readUInt16LE(ptr + 10);
    const compSize = buf.readUInt32LE(ptr + 20);
    const nameLen = buf.readUInt16LE(ptr + 28);
    const extraLen = buf.readUInt16LE(ptr + 30);
    const commentLen = buf.readUInt16LE(ptr + 32);
    const localOff = buf.readUInt32LE(ptr + 42);
    const name = buf.subarray(ptr + 46, ptr + 46 + nameLen).toString('latin1');

    if (name === 'word/document.xml') {
      // Data starts after the LOCAL header, whose own name/extra lengths differ
      // from the central directory's.
      if (localOff + 30 > buf.length) return '';
      const lNameLen = buf.readUInt16LE(localOff + 26);
      const lExtraLen = buf.readUInt16LE(localOff + 28);
      const start = localOff + 30 + lNameLen + lExtraLen;
      const data = buf.subarray(start, start + compSize);
      let xml: string;
      try {
        xml = method === 0 ? data.toString('utf8') : inflateRawSync(data).toString('utf8');
      } catch {
        return '';
      }
      return docxXmlToText(xml);
    }
    ptr += 46 + nameLen + extraLen + commentLen;
  }
  return '';
}

/** Turn WordprocessingML into plain text, keeping paragraph breaks. */
function docxXmlToText(xml: string): string {
  return xml
    .replace(/<w:tab\b[^>]*\/?>/g, '\t')
    .replace(/<w:br\b[^>]*\/?>/g, '\n')
    .replace(/<\/w:p>/g, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/**
 * Strip RTF control words down to readable text. Deliberately crude — the model
 * only needs the words, not the formatting.
 */
export function extractRtfText(buf: Buffer): string {
  let rtf = buf.toString('latin1');

  // Drop destination groups whose contents are metadata, not prose. These nest
  // ({\fonttbl{\f0 Times;}}), so a non-greedy regex stops at the first brace
  // and leaks the inner text — scan for the matching close brace instead.
  // `{\fonttbl`, and the ignorable form `{\*\themedata`.
  const DESTINATIONS =
    /\{\\(?:\*\\)?(?:fonttbl|colortbl|stylesheet|info|pict|listtable|rsidtbl|generator|themedata|datastore)\b/;
  for (;;) {
    const at = rtf.search(DESTINATIONS);
    if (at < 0) break;
    let depth = 0;
    let i = at;
    for (; i < rtf.length; i += 1) {
      const ch = rtf[i];
      if (ch === '\\') { i += 1; continue; } // skip escaped brace
      if (ch === '{') depth += 1;
      else if (ch === '}') {
        depth -= 1;
        if (depth === 0) { i += 1; break; }
      }
    }
    rtf = rtf.slice(0, at) + rtf.slice(i);
  }

  return rtf
    // Escaped hex characters, e.g. \'e9
    .replace(/\\'([0-9a-fA-F]{2})/g, (_m, h) => String.fromCharCode(parseInt(h, 16)))
    .replace(/\\par[d]?\b/g, '\n')
    .replace(/\\tab\b/g, '\t')
    .replace(/\\[a-zA-Z]+-?\d* ?/g, '')
    .replace(/[{}]/g, '')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export async function extractPdfText(buf: Buffer): Promise<string> {
  const { inflateSync, inflateRawSync } = await import('node:zlib');
  const raw = buf.toString('latin1');
  const chunks: string[] = [];

  // Each `stream ... endstream` section may be Flate-compressed.
  const streamRe = /stream\r?\n?([\s\S]*?)endstream/g;
  let m: RegExpExecArray | null;
  while ((m = streamRe.exec(raw)) !== null) {
    const body = Buffer.from(m[1], 'latin1');
    let text: string | null = null;
    for (const inflate of [inflateSync, inflateRawSync]) {
      try {
        text = inflate(body).toString('latin1');
        break;
      } catch {
        /* not this encoding — try the next */
      }
    }
    if (text === null) text = m[1]; // uncompressed stream
    chunks.push(text);
  }

  const content = chunks.length > 0 ? chunks.join('\n') : raw;
  const out: string[] = [];

  // `(literal) Tj` and `[(a) -20 (b)] TJ` are how PDF draws text runs.
  const tjRe = /\((?:\\.|[^\\()])*\)\s*Tj|\[(?:[^\][]|\\.)*\]\s*TJ/g;
  const litRe = /\((?:\\.|[^\\()])*\)/g;
  let t: RegExpExecArray | null;
  while ((t = tjRe.exec(content)) !== null) {
    const run = t[0];
    let line = '';
    let lit: RegExpExecArray | null;
    while ((lit = litRe.exec(run)) !== null) {
      line += lit[0]
        .slice(1, -1)
        .replace(/\\([()\\])/g, '$1')
        .replace(/\\n/g, ' ')
        .replace(/\\r/g, ' ')
        .replace(/\\t/g, ' ')
        // Octal escapes (\251 etc.) — drop rather than mangle.
        .replace(/\\[0-9]{1,3}/g, '');
    }
    if (line.trim()) out.push(line);
  }

  return out
    .join('\n')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

const SYSTEM_PROMPT = `You extract structured professional data from a resume and return it as JSON.

Return ONLY a JSON object with exactly these keys:
{
  "currentRole": string,          // present job title, "" if unclear
  "currentCompany": string,
  "industry": string,             // e.g. "Software", "Finance", "Healthcare"
  "yearsOfExperience": string,    // e.g. "5" — total professional years, "" if not derivable
  "summary": string,              // 1-2 sentence professional summary
  "experiences": [ { "company": string, "title": string, "startDate": string, "endDate": string, "location": string, "description": [string], "achievements": [string] } ],
  "education":   [ { "institution": string, "degree": string, "fieldOfStudy": string, "startYear": string, "endYear": string, "grade": string, "location": string } ],
  "skills": [string],
  "certifications": [ { "name": string, "issuer": string, "year": string } ],
  "achievements": [string],
  "portfolioUrl": string,
  "linkedinUrl": string,
  "githubUrl": string
}

Rules:
- Accuracy over completeness. If a field is not clearly present in the resume, use "" (or [] for lists). NEVER invent employers, dates, schools, or skills.
- Dates exactly as printed ("Jan 2022", "2020"); use "Present" for a current role.
- List experiences and education newest first.
- "description" = responsibilities as short bullet strings; "achievements" = measurable impact, when the resume separates them. If the resume mixes them, put everything in "description" and leave "achievements" empty.
- Skills: individual technologies/competencies as short tags, deduplicated, no sentences.
- Output raw JSON only — no markdown fences, no commentary.`;

export type ParseOutcome =
  | { ok: true; data: ProfessionalData }
  | { ok: false; reason: 'disabled' | 'unreadable' | 'failed'; message: string };

const SKILL_PROFICIENCIES: SkillLevel['proficiency'][] = ['Beginner', 'Intermediate', 'Advanced', 'Expert'];
const LANGUAGE_PROFICIENCIES: SpokenLanguage['proficiency'][] = [
  'Native', 'Fluent', 'Professional', 'Intermediate', 'Beginner',
];

/** Coerce whatever the model returned into a complete, well-typed object. */
function normalize(raw: unknown): ProfessionalData {
  const o = (raw ?? {}) as Record<string, unknown>;
  const str = (v: unknown): string => (typeof v === 'string' ? v.trim() : '');
  const strList = (v: unknown): string[] =>
    Array.isArray(v) ? v.map(str).filter(Boolean).slice(0, 60) : [];

  return {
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
          // Resumes write "Present"/"Current" rather than a boolean; honour an
          // explicit flag when the model emits one, else infer from endDate.
          current:
            typeof e?.current === 'boolean'
              ? (e.current as boolean)
              : /^(present|current|now|ongoing)$/i.test(str(e?.endDate)),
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
          .map((k) => ({
            skill: str(k?.skill),
            proficiency: SKILL_PROFICIENCIES.includes(str(k?.proficiency) as SkillLevel['proficiency'])
              ? (str(k?.proficiency) as SkillLevel['proficiency'])
              : ('Intermediate' as const),
          }))
          // The schema requires a non-empty skill; drop blanks rather than
          // handing the route a document its own validator would reject.
          .filter((k) => k.skill.length > 0)
      : [],
    certifications: Array.isArray(o.certifications)
      ? (o.certifications as Record<string, unknown>[]).slice(0, 30).map((c) => ({
          name: str(c?.name),
          issuer: str(c?.issuer),
          year: str(c?.year),
          credentialId: str(c?.credentialId),
          credentialUrl: str(c?.credentialUrl),
          expiryDate: str(c?.expiryDate),
          noExpiry: typeof c?.noExpiry === 'boolean' ? (c.noExpiry as boolean) : !str(c?.expiryDate),
        }))
      : [],
    projects: Array.isArray(o.projects)
      ? (o.projects as Record<string, unknown>[]).slice(0, 30).map((pr) => ({
          title: str(pr?.title),
          description: str(pr?.description),
          technologies: strList(pr?.technologies),
          githubUrl: str(pr?.githubUrl),
          liveUrl: str(pr?.liveUrl),
          imageUrl: str(pr?.imageUrl),
          featured: typeof pr?.featured === 'boolean' ? (pr.featured as boolean) : false,
        }))
      : [],
    languages: Array.isArray(o.languages)
      ? (o.languages as Record<string, unknown>[])
          .slice(0, 30)
          .map((l) => ({
            language: str(l?.language),
            proficiency: LANGUAGE_PROFICIENCIES.includes(str(l?.proficiency) as SpokenLanguage['proficiency'])
              ? (str(l?.proficiency) as SpokenLanguage['proficiency'])
              : ('Professional' as const),
          }))
          .filter((l) => l.language.length > 0)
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

/**
 * Ask the model for the structured document. `content` is either the resume
 * text or a vision payload (text instruction + inline image).
 */
async function completeParse(
  content: string | Array<Record<string, unknown>>,
): Promise<ParseOutcome> {
  try {
    const model = env.SEARCH_ANSWER_MODEL;
    const isReasoning = /^(gpt-5|o\d)/.test(model);
    const res = await getClient().chat.completions.create({
      model,
      max_completion_tokens: 8000,
      response_format: { type: 'json_object' },
      ...(isReasoning ? { reasoning_effort: 'low' as const } : {}),
      messages: [
        { role: 'system', content: SYSTEM_PROMPT },
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        { role: 'user', content: content as any },
      ],
    });
    const choice = res.choices[0];
    if (!choice || choice.message.refusal) {
      return { ok: false, reason: 'failed', message: 'Automatic parsing was declined. Please fill the fields manually.' };
    }
    const out = (choice.message.content ?? '').trim();
    if (!out) return { ok: false, reason: 'failed', message: 'Parsing returned nothing. Please fill the fields manually.' };
    return { ok: true, data: normalize(JSON.parse(out)) };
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
 * Parse an uploaded resume of any supported kind.
 *
 * Text-bearing formats (PDF, DOCX, RTF, plain text) are extracted locally and
 * sent as text. Images have no text layer at all, so they go to the model as an
 * image and are read visually — which is also the fallback for a PDF that turns
 * out to be a scan, the single most common reason auto-fill used to fail.
 */
export async function parseResumeFile(buf: Buffer, kind: ResumeKind, mime: string): Promise<ParseOutcome> {
  if (!resumeParsingEnabled()) {
    return { ok: false, reason: 'disabled', message: 'Resume parsing is not configured on this server.' };
  }

  if (kind === 'image') {
    // Bounds the vision bill on a pathological upload; the route caps earlier too.
    if (buf.length > VISION_MAX_BYTES) {
      return {
        ok: false,
        reason: 'unreadable',
        message: 'That image is too large to read. Try a smaller photo, or upload a PDF.',
      };
    }
    const type = mime && mime.startsWith('image/') ? mime : 'image/png';
    return completeParse([
      { type: 'text', text: 'Extract the structured professional profile from this resume image.' },
      { type: 'image_url', image_url: { url: `data:${type};base64,${buf.toString('base64')}` } },
    ]);
  }

  let text = '';
  try {
    if (kind === 'pdf') text = await extractPdfText(buf);
    else if (kind === 'docx') text = extractDocxText(buf);
    else if (kind === 'rtf') text = extractRtfText(buf);
    else text = buf.toString('utf8');
  } catch {
    text = '';
  }

  if (text.trim().length < 120) {
    // A PDF with no text layer is a scan. Rather than telling the user to go
    // find a different file, read it the same way we read a photo.
    if (kind === 'pdf' && buf.length <= VISION_MAX_BYTES) {
      // A PDF must go up as a `file` part, not `image_url`: the latter accepts
      // image types only and answered every scanned resume with
      //   400 Invalid MIME type. Only image types are supported.
      // so the scan fallback never once succeeded.
      return completeParse([
        { type: 'text', text: 'Extract the structured professional profile from this scanned resume.' },
        {
          type: 'file',
          file: {
            filename: 'resume.pdf',
            file_data: `data:application/pdf;base64,${buf.toString('base64')}`,
          },
        },
      ]);
    }
    return {
      ok: false,
      reason: 'unreadable',
      message:
        "We couldn't read any text from this file. Fill the fields in manually, or try a different format.",
    };
  }

  return completeParse(text.slice(0, 24_000));
}

