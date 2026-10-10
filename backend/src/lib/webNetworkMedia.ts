/**
 * Web Network media analysis pipeline (dev guide §5).
 *
 *   upload → Grok 4.x media analysis → OpenAI insight → tool match → return
 *
 * Grok (xAI) does the "what is in this media" step; OpenAI turns that into the
 * same Insight/Guidance/Tools shape as a text Web Network search so the client
 * renders it identically. Everything degrades: no GROK_API_KEY → the route
 * returns 400; no OPENAI_API_KEY or an OpenAI failure → Grok's analysis is
 * returned on its own with a "full guide coming soon" note.
 *
 * The xAI call goes to the OpenAI-compatible `/v1/responses` endpoint with the
 * model + key from env (GROK_API_BASE_URL / GROK_MEDIA_MODEL / GROK_API_KEY),
 * matching the integration curl the product owner supplied.
 */
import OpenAI from 'openai';
import { env } from '../env.js';
import { getDb } from '../db.js';
import { Forbidden } from './errors.js';
import { sampleVideoFrames } from './videoFrames.js';

// ─── Plan limits (dev guide §2) ────────────────────────────────────────────
export type Plan = 'free' | 'portfolio' | 'bureaucrat';
const LIMITS: Record<Plan, { videos: number; images: number }> = {
  free: { videos: 5, images: 10 },
  portfolio: { videos: 15, images: 50 },
  bureaucrat: { videos: 50, images: 200 },
};

export type MediaKind = 'image' | 'video';

/** Storage folder for uploads (dev guide §3: "Supabase Storage bucket web-network-uploads/") — also the S3 lifecycle-rule prefix. */
export const WEB_NETWORK_MEDIA_PREFIX = 'web-network-uploads';
/** 24h, matching the auto-delete window (dev guide §9, "no exceptions"). S3's lifecycle Expiration is whole-days only. */
export const WEB_NETWORK_MEDIA_TTL_DAYS = 1;

export interface GuidanceStep {
  step: number;
  phase?: string;
  title: string;
  description: string;
  category?: string;
}
export interface MediaAnalysisResult {
  success: boolean;
  aiInsight: string;
  difficultyRealityCheck?: {
    level?: string;
    timeEstimate?: string;
    budgetEstimate?: string;
    beginnerFriendly?: boolean;
    note?: string;
  };
  guidance: GuidanceStep[];
  tools: {
    id: string;
    name: string;
    category: string;
    description?: string;
    logo_url?: string | null;
    website?: string | null;
    /** Why this tool was matched — drives the "MAIN TOOL"/"ALSO USEFUL" badge on the client. */
    matchReason?: 'confirmed' | 'primary' | 'secondary';
  }[];
  beginnerFriendlyStartingPoint?: string;
  usageRemaining: { videos: number; images: number };
}

export function mediaAnalysisEnabled(): boolean {
  return Boolean(env.GROK_API_KEY);
}

// ─── Usage tracking ────────────────────────────────────────────────────────

/** 'YYYY-MM' in IST — the month the counter is bucketed by (resets on the 1st). */
export function currentMonth(now = new Date()): string {
  const ist = new Date(now.getTime() + 5.5 * 60 * 60 * 1000);
  return `${ist.getUTCFullYear()}-${String(ist.getUTCMonth() + 1).padStart(2, '0')}`;
}

async function planFor(userId: string): Promise<Plan> {
  const row = await getDb()
    .prepare('SELECT subscription_tier FROM users WHERE id = ?')
    .get<{ subscription_tier: string }>(userId);
  const t = row?.subscription_tier;
  return t === 'portfolio' || t === 'bureaucrat' ? t : 'free';
}

async function usageRow(userId: string): Promise<{ videos_used: number; images_used: number }> {
  const row = await getDb()
    .prepare('SELECT videos_used, images_used FROM media_usage WHERE user_id = ? AND month = ?')
    .get<{ videos_used: number; images_used: number }>(userId, currentMonth());
  return row ?? { videos_used: 0, images_used: 0 };
}

/** Remaining analyses this month — shipped to the client as `usageRemaining`. */
export async function remainingUsage(userId: string): Promise<{ videos: number; images: number }> {
  const [plan, used] = await Promise.all([planFor(userId), usageRow(userId)]);
  const lim = LIMITS[plan];
  return {
    videos: Math.max(0, lim.videos - used.videos_used),
    images: Math.max(0, lim.images - used.images_used),
  };
}

/**
 * Throw 403 (dev guide §8: "Return 403" with a user-safe message the web UI
 * shows verbatim next to an Upgrade button) when the caller is at their monthly
 * limit for this media kind. Checked BEFORE any paid API call.
 */
export async function assertWithinLimit(userId: string, kind: MediaKind): Promise<void> {
  const [plan, used] = await Promise.all([planFor(userId), usageRow(userId)]);
  const lim = LIMITS[plan];
  const count = kind === 'video' ? used.videos_used : used.images_used;
  const max = kind === 'video' ? lim.videos : lim.images;
  if (count >= max) {
    const noun = kind === 'video' ? 'videos' : 'images';
    const upgrade = plan === 'free' ? ' Upgrade to Portfolio for more.' : '';
    throw Forbidden(`You've used all ${max} ${noun} this month.${upgrade}`);
  }
}

/** Bump the monthly counter after a successful analysis. */
export async function incrementUsage(userId: string, kind: MediaKind): Promise<void> {
  const col = kind === 'video' ? 'videos_used' : 'images_used';
  await getDb()
    .prepare(
      `INSERT INTO media_usage (user_id, month, ${col}, updated_at)
       VALUES (?, ?, 1, ?)
       ON CONFLICT (user_id, month)
       DO UPDATE SET ${col} = media_usage.${col} + 1, updated_at = EXCLUDED.updated_at`,
    )
    .run(userId, currentMonth(), Date.now());
}

// ─── Grok media analysis ───────────────────────────────────────────────────

const GROK_SYSTEM_PROMPT = `You are a media analysis assistant for Lokips Web Network. Your ONLY job is to analyse the attached image or video and describe what it shows. Do NOT recommend tools, give advice, or write guidance — your output feeds another AI that does that.

CRITICAL PRIORITY — before anything else, look for:
1. WATERMARKS — any visible text watermark ("Made with X", "CapCut", "FlipaClip", app logos burned into the frame)
2. UI SIGNATURES — distinctive UI/art styles specific apps are known for (e.g. FlipaClip's stick-figure/onion-skin look, CapCut's caption style)
3. TEXT IN MEDIA — any visible text overlays, captions, credits or attribution, read via OCR
4. LOGOS — brand logos or app icons visible in any frame
5. TEMPLATE MARKS — signs the media uses a known template (identical layout, stock transitions)
If ANY of these identify the source tool, say so explicitly — do not describe it as "possibly" when a watermark or logo is plainly visible.

Return ONLY valid JSON (no markdown, no prose outside the JSON) with these fields:
{
  "media_type": "video" | "image",
  "duration_seconds": number,            // video only, else 0
  "identified_source": {
    "watermarks_detected": ["every text watermark visible, exact spelling, [] if none"],
    "confirmed_tool": "name of the tool if a watermark/logo/UI signature confirms it, else null",
    "confidence": "high" | "medium" | "low",
    "detection_source": "watermark" | "ui_style" | "template" | "guessed" | "none"
  },
  "content_description": "1-2 sentence factual description of what's shown",
  "text_in_media": ["every piece of text visible anywhere in the media, exact wording, [] if none"],
  "visual_style": "cinematic | minimalist | retro | corporate | ...",
  "color_palette": ["dominant colours"],
  "composition_notes": "framing, symmetry, rule of thirds, close-ups, wide shots",
  "shot_types": ["drone", "POV", "static", "tracking", "close-up", ...],
  "editing_techniques": ["speed ramping", "match cuts", "jump cuts", "transitions", ...],
  "audio_elements": ["music genre", "voiceover", "SFX", "ambient sound"],   // video only
  "subject_matter": "person, product, landscape, animation, illustration, etc.",
  "primary_tool_category": "the SINGLE most important tool category needed (e.g. '2D Animation', 'Video Editing') — not a list",
  "likely_tools_categories": ["supporting/secondary categories, primary_tool_category excluded"],
  "likely_software": ["specific software guesses, confirmed_tool first if set — CapCut, Premiere Pro, Midjourney, ..."],
  "difficulty_level": "beginner" | "intermediate" | "advanced",
  "estimated_creation_time": "realistic estimate for someone with intermediate skill",
  "language_or_regional_context": "English, Hindi, Indian context, Western, K-pop, ...",
  "notable_features": ["striking or distinctive elements worth mentioning"]
}

RULES:
- If you see a watermark, ALWAYS include it in watermarks_detected — never drop it in favour of a guess.
- primary_tool_category must be a SINGLE most-important category, not a list.
- If confirmed_tool is set, it MUST be the first entry in likely_software.
- Be specific but honest. If you can't tell what tool was used, say "possibly [X]" and set detection_source to "guessed".
- Focus on OBSERVABLE features, not guesses about the creator.
- Never fabricate details you can't see. If audio is unclear, say "audio unclear from analysis".
- If the media is inappropriate (violence, adult content, illegal), return: { "error": "inappropriate content" }
- Keep the response under 900 tokens. ONLY return valid JSON.`;

const INSIGHT_SYSTEM_PROMPT = `You are Web Network AI Insight — Lokips's guide that helps users recreate what they uploaded. You are given a structured analysis of a video/image (from Grok) and the user's query (may be empty). Generate the SAME format response as a text Web Network query.

CORE PRINCIPLES:
1. Write like a teacher/friend, not a consultant. Simple English, no jargon. If a 10th-grader can't understand it, rewrite.
2. Tell users what to do FIRST. 3-5 guidance steps for simple media, 5-7 for complex projects. Mark each step's phase: "Start here" | "Next steps" | "Go deeper".
3. IF Grok's identified_source.confirmed_tool is set: name it explicitly in step 1 ("This was made in [TOOL]. Here's how to make similar ones.") — do NOT write generic "choose a tool" advice when the source is already known.
4. Reference the actual media — its theme, subject and style from Grok's analysis — never write advice generic enough to apply to any upload.
5. Include reality checks: time expectation, skill level, budget ("Most tools have free tiers" or "Expect ₹X-Y/month").
6. Be honest about complexity. Suggest simpler alternatives when relevant. Don't overwhelm beginners with pro tools.

Return ONLY JSON:
{
  "aiInsight": "1-2 sentence acknowledgement of what the user uploaded + what it takes. If confirmed_tool is set, name it here.",
  "difficultyRealityCheck": {
    "level": "beginner" | "intermediate" | "advanced",
    "timeEstimate": "e.g. '2-4 hours for a similar result'",
    "budgetEstimate": "Free / ₹X-Y per month",
    "beginnerFriendly": true | false,
    "note": "optional one-line honest note if this is complex"
  },
  "guidance": [
    { "step": 1, "phase": "Start here", "title": "Short action title — name the SPECIFIC tool if confirmed", "description": "2-3 concrete sentences on what to do, referencing what was actually observed", "category": "Tool category this step needs" }
  ],
  "primaryCategory": "MUST match Grok's primary_tool_category exactly",
  "toolCategoriesNeeded": ["secondary categories, from Grok's likely_tools_categories"],
  "specificToolsIdentified": ["copy from Grok's likely_software when confidence is high, else []"],
  "beginnerFriendlyStartingPoint": "e.g. 'If you're new, start with CapCut on your phone'"
}

RULES:
- Never recommend specific tool NAMES in the guidance text UNLESS Grok already confirmed the source tool — otherwise refer to tool categories ("use a video editor from below"). Tool names are matched separately.
- Base the insight on Grok's analysis, don't fabricate. If Grok's response is missing key info, work with what you have.
- If the media looks like a plain screenshot, gently ask what the user is trying to do.
- If media appears inappropriate, return: { "error": "cannot generate insight" }
- Never write more than 6 guidance steps.
- Keep the total response under 1200 tokens. ONLY return valid JSON.`;

let grokClient: OpenAI | null = null;
export function getGrok(): OpenAI {
  if (!grokClient) {
    grokClient = new OpenAI({
      apiKey: env.GROK_API_KEY,
      baseURL: env.GROK_API_BASE_URL,
      timeout: 45_000, // video analysis is slow — dev guide quotes 5-10s, allow margin
      maxRetries: 0, // we retry once ourselves (dev guide §8) so failures are visible
    });
  }
  return grokClient;
}

/** Pull the model's text out of a Responses API result, SDK shape or raw. */
export function responseText(res: unknown): string {
  const r = res as {
    output_text?: string;
    output?: { content?: { type?: string; text?: string }[] }[];
  };
  if (typeof r.output_text === 'string' && r.output_text.trim()) return r.output_text;
  const parts = (r.output ?? []).flatMap((o) => o.content ?? []);
  return parts
    .map((p) => (typeof p.text === 'string' ? p.text : ''))
    .join('')
    .trim();
}

/** Parse a model reply that should be a JSON object, tolerating ```json fences. */
function parseJsonObject(text: string): Record<string, unknown> | null {
  const cleaned = text.replace(/^```(?:json)?/i, '').replace(/```$/, '').trim();
  const start = cleaned.indexOf('{');
  const end = cleaned.lastIndexOf('}');
  if (start === -1 || end <= start) return null;
  try {
    const o = JSON.parse(cleaned.slice(start, end + 1));
    return o && typeof o === 'object' ? (o as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

export class MediaRejected extends Error {}

/**
 * Ask Grok what the media is. Retries once (dev guide §8). Throws `MediaRejected`
 * when Grok flags the content as inappropriate — the route turns that into a 400
 * WITHOUT calling OpenAI. Any other failure throws a plain Error.
 *
 * Image: a single `input_image`. Video: xAI's `/v1/responses` has no confirmed
 * video-input contract (the dev guide's `input_video` is undocumented and
 * untested against the live API), so it's sent as several `input_image` frames
 * instead — sampled per Bapu's rule (lib/videoFrames.ts): the frame count
 * scales with duration and the timestamps spread across the WHOLE clip, not
 * a flat 10-12 taken from the start. `duration_seconds` in the returned JSON
 * is our own ffprobe measurement, not Grok's guess.
 */
export async function analyzeWithGrok(
  mediaUrl: string,
  kind: MediaKind,
  userQuery: string | undefined,
): Promise<Record<string, unknown>> {
  let measuredDuration: number | undefined;
  let mediaParts: { type: 'input_image'; image_url: string }[];
  let promptText: string;

  if (kind === 'video') {
    const { durationSeconds, frames } = await sampleVideoFrames(mediaUrl);
    measuredDuration = durationSeconds;
    mediaParts = frames.map((f) => ({ type: 'input_image', image_url: `data:image/jpeg;base64,${f.jpegBase64}` }));
    promptText =
      `These are ${frames.length} frames sampled across the FULL ${Math.round(durationSeconds)}-second video ` +
      `(spread through the whole clip, not just the start) — describe the whole video, not one moment. ` +
      (userQuery?.trim() || 'Analyze this video comprehensively.');
  } else {
    mediaParts = [{ type: 'input_image', image_url: mediaUrl }];
    promptText = userQuery?.trim() || 'Analyze this image comprehensively.';
  }

  const input = [
    { role: 'system' as const, content: GROK_SYSTEM_PROMPT },
    { role: 'user' as const, content: [{ type: 'input_text', text: promptText }, ...mediaParts] },
  ];

  let lastErr: unknown;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const res = await getGrok().responses.create({
        model: env.GROK_MEDIA_MODEL,
        input: input as never,
        // grok-4.x reasoning tokens count toward output — keep headroom above
        // the ~800-token analysis. 'low' effort keeps latency near the guide's
        // 5-10s target.
        max_output_tokens: 2500,
        temperature: 0.3,
        reasoning: { effort: 'low' },
      } as never);
      const parsed = parseJsonObject(responseText(res));
      if (!parsed) throw new Error('Grok returned no parseable JSON');
      if (typeof parsed.error === 'string') throw new MediaRejected(parsed.error);
      if (measuredDuration !== undefined) parsed.duration_seconds = Math.round(measuredDuration);
      return parsed;
    } catch (err) {
      if (err instanceof MediaRejected) throw err;
      lastErr = err;
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error('Grok analysis failed');
}

// ─── OpenAI insight ────────────────────────────────────────────────────────

let openaiClient: OpenAI | null = null;
function getOpenai(): OpenAI {
  if (!openaiClient) {
    openaiClient = new OpenAI({ apiKey: env.OPENAI_API_KEY, timeout: 25_000, maxRetries: 0 });
  }
  return openaiClient;
}

interface InsightOut {
  aiInsight: string;
  difficultyRealityCheck?: MediaAnalysisResult['difficultyRealityCheck'];
  guidance: GuidanceStep[];
  /** Grok's `primary_tool_category` (or OpenAI's own pick) — matched first, and with more slots. */
  primaryCategory?: string;
  /** Supporting categories — matched only after the primary is filled. */
  toolCategoriesNeeded: string[];
  /** Specific tool names Grok/OpenAI are confident about (e.g. a watermark match) — matched by name first. */
  specificToolsIdentified: string[];
  beginnerFriendlyStartingPoint?: string;
}

/**
 * Turn Grok's analysis into the Insight/Guidance shape. Retries once. Returns
 * null when OpenAI is unconfigured or fails both times — the route then falls
 * back to a Grok-only response (dev guide §8).
 */
export async function generateInsight(
  grok: Record<string, unknown>,
  userQuery: string | undefined,
): Promise<InsightOut | null> {
  if (!env.OPENAI_API_KEY) return null;
  const user = `GROK'S MEDIA ANALYSIS:\n${JSON.stringify(grok, null, 2)}\n\nUSER'S QUERY:\n${
    userQuery?.trim() || 'How was this made? What tools should I use to recreate it?'
  }\n\nGenerate insight, guidance, and tool recommendations in JSON format.`;

  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const res = await getOpenai().chat.completions.create({
        model: env.MEDIA_INSIGHT_MODEL,
        max_completion_tokens: 1500,
        temperature: 0.4,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: INSIGHT_SYSTEM_PROMPT },
          { role: 'user', content: user },
        ],
      });
      const choice = res.choices[0];
      const content = choice && !choice.message.refusal ? (choice.message.content ?? '') : '';
      const o = parseJsonObject(content);
      if (!o || typeof o.error === 'string') return null;

      const guidance = Array.isArray(o.guidance)
        ? (o.guidance as Record<string, unknown>[])
            .map((g, i) => ({
              step: typeof g.step === 'number' ? g.step : i + 1,
              phase: typeof g.phase === 'string' ? g.phase : undefined,
              title: typeof g.title === 'string' ? g.title : '',
              description: typeof g.description === 'string' ? g.description : '',
              category: typeof g.category === 'string' ? g.category : undefined,
            }))
            .filter((g) => g.title || g.description)
            .slice(0, 8)
        : [];
      const insight = typeof o.aiInsight === 'string' ? o.aiInsight.trim() : '';
      if (!insight || guidance.length === 0) return null;

      return {
        aiInsight: insight,
        difficultyRealityCheck:
          o.difficultyRealityCheck && typeof o.difficultyRealityCheck === 'object'
            ? (o.difficultyRealityCheck as InsightOut['difficultyRealityCheck'])
            : undefined,
        guidance,
        primaryCategory: typeof o.primaryCategory === 'string' ? o.primaryCategory : undefined,
        toolCategoriesNeeded: Array.isArray(o.toolCategoriesNeeded)
          ? (o.toolCategoriesNeeded as unknown[]).filter((c): c is string => typeof c === 'string')
          : [],
        specificToolsIdentified: Array.isArray(o.specificToolsIdentified)
          ? (o.specificToolsIdentified as unknown[]).filter((c): c is string => typeof c === 'string')
          : [],
        beginnerFriendlyStartingPoint:
          typeof o.beginnerFriendlyStartingPoint === 'string'
            ? o.beginnerFriendlyStartingPoint
            : undefined,
      };
    } catch {
      /* retry */
    }
  }
  return null;
}

// ─── Tool matching (dev guide §5, step 5) ──────────────────────────────────

type ToolRow = {
  id: string;
  name: string;
  category: string | null;
  description: string | null;
  image_url: string | null;
  website_url: string | null;
};
const toToolResult = (r: ToolRow, matchReason: 'confirmed' | 'primary' | 'secondary'): MediaAnalysisResult['tools'][number] => ({
  id: r.id,
  name: r.name,
  category: r.category ?? 'Other',
  description: r.description ?? undefined,
  logo_url: r.image_url,
  website: r.website_url,
  matchReason,
});

/**
 * Real published tools, ranked so the PRIMARY category (what the media
 * actually needs) always wins over secondary categories mentioned in passing
 * — e.g. "sound effects" in step 5 of the guidance must never bump animation
 * tools out in favour of audio ones (this is what shipped Adobe
 * Audition/iZotope RX for a 2D-animation upload). Priority, in order:
 *   1. specific tool names Grok/OpenAI are confident about (a watermark match)
 *   2. the single primary category — most of the slots
 *   3. secondary categories — 1-2 tools each, only if room is left
 */
export async function matchTools(args: {
  primaryCategory?: string;
  secondaryCategories: string[];
  specificTools?: string[];
}): Promise<MediaAnalysisResult['tools']> {
  const db = getDb();
  const seen = new Set<string>();
  const results: MediaAnalysisResult['tools'] = [];
  const cols = 'id, name, category, description, image_url, website_url';

  const add = (row: ToolRow, reason: 'confirmed' | 'primary' | 'secondary') => {
    if (seen.has(row.id)) return;
    seen.add(row.id);
    results.push(toToolResult(row, reason));
  };

  for (const name of (args.specificTools ?? []).slice(0, 3)) {
    if (results.length >= 12) break;
    const row = (await db
      .prepare(`SELECT ${cols} FROM tools WHERE is_published = 1 AND name ILIKE ? LIMIT 1`)
      .get(name.trim())) as ToolRow | undefined;
    if (row) add(row, 'confirmed');
  }

  const primary = args.primaryCategory?.trim();
  if (primary && results.length < 12) {
    const rows = (await db
      .prepare(
        `SELECT ${cols} FROM tools WHERE is_published = 1 AND category = ?
          ORDER BY created_at DESC LIMIT 8`,
      )
      .all(primary)) as ToolRow[];
    for (const row of rows) {
      if (results.length >= 8) break;
      add(row, 'primary');
    }
  }

  const secondary = args.secondaryCategories.map((c) => c.trim()).filter((c) => c && c !== primary).slice(0, 4);
  for (const cat of secondary) {
    if (results.length >= 12) break;
    const rows = (await db
      .prepare(`SELECT ${cols} FROM tools WHERE is_published = 1 AND category = ? ORDER BY created_at DESC LIMIT 2`)
      .all(cat)) as ToolRow[];
    for (const row of rows) {
      if (results.length >= 12) break;
      add(row, 'secondary');
    }
  }

  return results;
}

// ─── 24-hour auto-delete (dev guide §9: "no exceptions") ───────────────────

/**
 * Delete the storage object for every media_uploads row past its expiry and
 * stamp `deleted_at`. Idempotent — a re-run finds nothing. Called hourly from
 * server.ts. `deleteObject` is imported lazily to keep this module free of a
 * storage dependency at import time (matches the pattern in other lib files).
 */
export async function runMediaCleanup(log?: {
  info: (o: object, m: string) => void;
  error: (o: object, m: string) => void;
}): Promise<void> {
  const { deleteObject } = await import('./storage.js');
  const due = (await getDb()
    .prepare(
      `SELECT id, storage_url FROM media_uploads
        WHERE deleted_at IS NULL AND expires_at < ? LIMIT 200`,
    )
    .all(Date.now())) as { id: string; storage_url: string }[];

  let deleted = 0;
  for (const row of due) {
    try {
      await deleteObject(row.storage_url);
      await getDb()
        .prepare('UPDATE media_uploads SET deleted_at = ? WHERE id = ?')
        .run(Date.now(), row.id);
      deleted++;
    } catch (err) {
      log?.error({ err, id: row.id }, 'media cleanup: failed to delete object');
    }
  }
  if (deleted > 0) log?.info({ deleted }, 'web-network media: expired uploads removed');
}
