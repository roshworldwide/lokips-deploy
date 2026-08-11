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
import { env } from '../env.js';

export interface WorkExperience {
  company: string;
  title: string;
  startDate: string;   // "Jan 2022" — free text, as printed on the resume
  endDate: string;     // "Present" when current
  location: string;
  description: string[];
  achievements: string[];
}

export interface Education {
  institution: string;
  degree: string;
  fieldOfStudy: string;
  startYear: string;
  endYear: string;
  grade: string;
  location: string;
}

export interface Certification {
  name: string;
  issuer: string;
  year: string;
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
  certifications: Certification[];
  achievements: string[];
  portfolioUrl: string;
  linkedinUrl: string;
  githubUrl: string;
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
  certifications: [],
  achievements: [],
  portfolioUrl: '',
  linkedinUrl: '',
  githubUrl: '',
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
          startDate: str(e?.startDate),
          endDate: str(e?.endDate),
          location: str(e?.location),
          description: strList(e?.description),
          achievements: strList(e?.achievements),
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
        }))
      : [],
    skills: strList(o.skills),
    certifications: Array.isArray(o.certifications)
      ? (o.certifications as Record<string, unknown>[]).slice(0, 30).map((c) => ({
          name: str(c?.name),
          issuer: str(c?.issuer),
          year: str(c?.year),
        }))
      : [],
    achievements: strList(o.achievements),
    portfolioUrl: str(o.portfolioUrl),
    linkedinUrl: str(o.linkedinUrl),
    githubUrl: str(o.githubUrl),
  };
}

/** Parse resume text into structured professional data. Never throws. */
export async function parseResume(pdf: Buffer): Promise<ParseOutcome> {
  if (!resumeParsingEnabled()) {
    return { ok: false, reason: 'disabled', message: 'Resume parsing is not configured on this server.' };
  }

  let text: string;
  try {
    text = await extractPdfText(pdf);
  } catch {
    text = '';
  }
  if (text.length < 120) {
    return {
      ok: false,
      reason: 'unreadable',
      message:
        "We couldn't read text from this PDF (it may be a scan or image-only). Fill the fields in manually, or upload a text-based PDF.",
    };
  }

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
        // Cap the payload: resumes are short, and this bounds cost on a
        // pathological upload.
        { role: 'user', content: text.slice(0, 24_000) },
      ],
    });
    const choice = res.choices[0];
    if (!choice || choice.message.refusal) {
      return { ok: false, reason: 'failed', message: 'Automatic parsing was declined. Please fill the fields manually.' };
    }
    const content = (choice.message.content ?? '').trim();
    if (!content) return { ok: false, reason: 'failed', message: 'Parsing returned nothing. Please fill the fields manually.' };
    return { ok: true, data: normalize(JSON.parse(content)) };
  } catch (err) {
    console.error('[resumeParse]', err instanceof Error ? err.message : err);
    return {
      ok: false,
      reason: 'failed',
      message: "We couldn't parse this resume automatically. Please fill the fields in manually.",
    };
  }
}
