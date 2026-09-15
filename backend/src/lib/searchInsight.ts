/**
 * Category-aware AI search planning for the Web Network.
 *
 * Before fetching tools, the query is CLASSIFIED: does it need one tool
 * category ("ai tools for video editing") or a WORKFLOW spanning several
 * ("create cartoon animation videos like MJO" → script writing + character
 * design + voice over + video editing/motion graphics)? The model answers
 * with the exact catalogue categories plus a written "AI Insight" and
 * step-by-step "Guidance"; the route then pulls real tools for each category
 * from the database — so every recommended tool exists, and the insight
 * mirrors what's actually listed below it.
 *
 * Everything degrades gracefully: no API key, a model error, or a timeout
 * simply returns null and the search behaves exactly as before.
 */
import OpenAI from 'openai';
import { env } from '../env.js';
import { getDb } from '../db.js';

export interface GuidanceStep {
  title: string;
  body: string;
}

/**
 * Who the query is for. Drives the tier filter on the tools shown under each
 * category (tool-database overhaul, 2026-09): a consumer asking about photo
 * backgrounds must never be shown Darktrace.
 */
export type Audience = 'consumer' | 'professional' | 'enterprise';

/** The tool tiers a given audience may be shown. */
export function tiersFor(audience: Audience): readonly string[] {
  switch (audience) {
    case 'consumer':
      return ['consumer'];
    case 'professional':
      return ['consumer', 'professional'];
    case 'enterprise':
      return ['consumer', 'professional', 'enterprise'];
  }
}

/** What the model plans for a query. */
export interface InsightPlan {
  /** Exact catalogue categories, in workflow order (1 = single-category query). */
  categories: string[];
  /** Who is asking — see `tiersFor`. */
  audience: Audience;
  /** The "AI Insight" paragraph: what the user wants + what it takes. */
  insight: string;
  /** Ordered "Guidance" steps (per-category for workflows, usage steps otherwise). */
  guidance: GuidanceStep[];
}

/** The structured block shipped to clients in `searchMeta.aiInsight`. */
export interface AiInsightMeta {
  insight: string;
  guidance: GuidanceStep[];
  /** Names of standout tools, drawn ONLY from the fetched catalogue tools. */
  recommendedTools: string[];
  /** Category groups; toolIds reference entries of the response's `tools`. */
  sections: { category: string; toolIds: string[] }[];
}

export function insightPlanningEnabled(): boolean {
  return Boolean(env.OPENAI_API_KEY);
}

let client: OpenAI | null = null;
function getClient(): OpenAI {
  if (!client) {
    client = new OpenAI({ apiKey: env.OPENAI_API_KEY, timeout: 25_000, maxRetries: 1 });
  }
  return client;
}

// ── Catalogue categories (cached — they change only when tools are added) ──
let categoryCache: { list: { category: string; count: number }[]; at: number } | null = null;
const CATEGORY_TTL_MS = 10 * 60 * 1000;

async function loadCategories(): Promise<{ category: string; count: number }[]> {
  if (categoryCache && Date.now() - categoryCache.at < CATEGORY_TTL_MS) return categoryCache.list;
  const rows = (await getDb()
    .prepare(
      `SELECT category, COUNT(*) AS count FROM tools
       WHERE is_published = 1 AND category IS NOT NULL AND category <> ''
         AND status IS DISTINCT FROM 'deprecated'
       GROUP BY category ORDER BY COUNT(*) DESC`,
    )
    .all()) as { category: string; count: number }[];
  categoryCache = { list: rows, at: Date.now() };
  return rows;
}

const SYSTEM_PROMPT = `You are the AI planner for Lokips Web Network, a catalogue of AI tools organised into categories. Given a user's search query and the catalogue's category list, decide which categories of tools the user needs, then write an "AI Insight" and step-by-step "Guidance".

First understand the query — this decision drives everything:
- A TOOL-TYPE query names the kind of tool itself ("ai tools for video editing", "grammar checker", "image generator") → return EXACTLY ONE category (the closest match). Do NOT expand a tool-type query into a workflow, even if using such tools usually involves other steps.
- A GOAL/PROJECT query describes something to create or achieve WITHOUT naming a tool type ("create cartoon animation videos like MJO", "launch a podcast", "build a personal brand") → a WORKFLOW of the several categories needed, in the order the user would use them.

Also decide WHO is asking:
- "consumer": an individual doing something for themselves — a hobby, a personal project, a photo, a school assignment, a side hustle, personal finance. Most queries.
- "professional": a freelancer, creator or small team doing work for clients or a job ("client pitch deck", "edit podcast for my show", "manage my agency's social accounts").
- "enterprise": explicitly about a company's systems, scale or compliance ("SOC 2", "customer data platform", "our sales team", "threat detection for our network").
When unsure between two, choose the smaller one — a consumer must never be sent enterprise software.

Return ONLY JSON:
{
  "categories": ["…"],            // 1-6 entries, copied EXACTLY from the provided category list; workflow order
  "audience": "consumer",         // "consumer" | "professional" | "enterprise"
  "insight": "…",                 // 1-3 sentences: what the user wants to do and — when several categories are needed — which kinds of tools it requires
  "guidance": [ {"title": "…", "body": "…"} ]
}

Guidance rules:
- Multi-category: one step PER category, in workflow order. Title = the category's role (e.g. "Script writing"); body = why it's needed and how to use the tools listed under that category below (visit a tool, describe your idea, take the output to the next step…).
- Single category: 3-5 practical USAGE steps for that kind of tool (e.g. "Select a Tool" — click any tool card below; "Upload / input" — give it your content; "Prompt" — describe the result you want; "Refine" — iterate until satisfied; "Download" — export the result), each with a concrete one-sentence body. The insight is then one short sentence ("You need video editing tools to edit your video — see the guidance and tools below."), NOT a workflow description.
- The tools themselves are listed on the page under each category — refer to "the tools listed below", never invent tool names.
- Friendly, concrete, no filler. Output raw JSON only.`;

// ── Plan cache (per normalized query) ───────────────────────────────────────
const CACHE_TTL_MS = 60 * 60 * 1000;
const CACHE_MAX = 300;
const planCache = new Map<string, { at: number; plan: InsightPlan | null }>();

/** Test hook. */
export function clearInsightPlanCache(): void {
  planCache.clear();
  categoryCache = null;
}

function normalizePlan(raw: unknown, valid: Map<string, string>): InsightPlan | null {
  const o = (raw ?? {}) as Record<string, unknown>;
  const insight = typeof o.insight === 'string' ? o.insight.trim() : '';
  const categories = Array.isArray(o.categories)
    ? (o.categories as unknown[])
        .map((c) => (typeof c === 'string' ? valid.get(c.trim().toLowerCase()) : undefined))
        .filter((c): c is string => !!c)
        .filter((c, i, a) => a.indexOf(c) === i)
        .slice(0, 6)
    : [];
  const guidance = Array.isArray(o.guidance)
    ? (o.guidance as Record<string, unknown>[])
        .map((g) => ({
          title: typeof g?.title === 'string' ? g.title.trim() : '',
          body: typeof g?.body === 'string' ? g.body.trim() : '',
        }))
        .filter((g) => g.title || g.body)
        .slice(0, 8)
    : [];
  if (!insight || categories.length === 0) return null;
  // A missing or unknown audience is treated as consumer: showing a hobbyist
  // fewer tools is recoverable, showing them Darktrace is the bug this fixes.
  const audience: Audience =
    o.audience === 'professional' || o.audience === 'enterprise' ? o.audience : 'consumer';
  return { categories, audience, insight, guidance };
}

/**
 * Classify the query and plan the insight. Returns null when planning is
 * disabled or anything fails — the caller falls back to plain search.
 */
export async function planSearchInsight(query: string): Promise<InsightPlan | null> {
  if (!insightPlanningEnabled()) return null;
  const key = query.trim().toLowerCase();
  const cached = planCache.get(key);
  if (cached && Date.now() - cached.at < CACHE_TTL_MS) return cached.plan;

  try {
    const categories = await loadCategories();
    if (categories.length === 0) return null;
    const valid = new Map(categories.map((c) => [c.category.toLowerCase(), c.category]));

    const model = env.SEARCH_ANSWER_MODEL;
    const isReasoning = /^(gpt-5|o\d)/.test(model);
    const res = await getClient().chat.completions.create({
      model,
      max_completion_tokens: 3000,
      response_format: { type: 'json_object' },
      ...(isReasoning ? { reasoning_effort: env.SEARCH_ANSWER_EFFORT } : {}),
      messages: [
        { role: 'system', content: SYSTEM_PROMPT },
        {
          role: 'user',
          content: JSON.stringify({
            query,
            categories: categories.map((c) => c.category),
          }),
        },
      ],
    });
    const choice = res.choices[0];
    const content = choice && !choice.message.refusal ? (choice.message.content ?? '').trim() : '';
    const plan = content ? normalizePlan(JSON.parse(content), valid) : null;
    if (planCache.size >= CACHE_MAX) {
      const oldest = planCache.keys().next().value;
      if (oldest !== undefined) planCache.delete(oldest);
    }
    planCache.set(key, { at: Date.now(), plan });
    return plan;
  } catch (err) {
    console.error('[searchInsight]', err instanceof Error ? err.message : err);
    return null; // transient failures are not cached — the next search retries
  }
}
