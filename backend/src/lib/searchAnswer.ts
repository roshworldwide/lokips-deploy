/**
 * LLM-generated search answers for the Web Network — the "ChatGPT reply" layer.
 *
 * When OPENAI_API_KEY is configured, every search response carries
 * `searchMeta.answer` — a short, genuinely generative reply written by an
 * OpenAI model from the ACTUAL result set (never invented tools). When the
 * key is absent, or the call fails/times out, this module returns null and
 * clients render their built-in deterministic message instead — search never
 * breaks and never gets slower because of this layer.
 *
 * Cost/latency controls:
 *  - in-memory LRU cache keyed by (query, result ids) — repeat searches are free
 *  - in-flight dedupe — a burst of identical searches makes one API call
 *  - low reasoning effort + hard client timeout — a search blurb is simple
 *  - model configurable via SEARCH_ANSWER_MODEL (default gpt-5-mini)
 */
import OpenAI from 'openai';
import { env } from '../env.js';

export interface SearchAnswer {
  title: string;
  content: string;
}

/** Minimal projection of a decorated tool — all the model needs, nothing more. */
export interface AnswerTool {
  name: string;
  tagline: string;
  category: string | null;
  likesCount: number;
  priceInr: number;
}

export function llmSearchEnabled(): boolean {
  return Boolean(env.OPENAI_API_KEY);
}

let client: OpenAI | null = null;
function getClient(): OpenAI {
  if (!client) {
    client = new OpenAI({
      apiKey: env.OPENAI_API_KEY,
      timeout: 20_000, // ms — a stuck call must not hang the search request forever
      maxRetries: 1,
    });
  }
  return client;
}

const SYSTEM_PROMPT = `You are the search assistant for the Lokips Web Network — a marketplace of AI tools published by developers and companies on the Lokips platform. Users type a search and you write the short expert reply shown above their results.

You are given the user's query and the matching tools as JSON (name, tagline, category, likesCount, priceInr — 0 means free, prices are Indian rupees).

Write roughly 100–160 words, in this shape:
- Open with a direct one-or-two-sentence answer: which tool best fits the intent behind the query, and why.
- Then compare two or three alternatives in a sentence each — what makes each one the better choice for a particular need.
- Mention pricing when it helps the decision (free vs paid; give ₹ amounts only if notable).
- Close with one practical tip or a way to refine the search.

Rules:
- Plain prose in short paragraphs. No markdown headers, no bullet lists, no numbered lists.
- No preamble like "Here is" or "Based on the results" — start with the answer.
- Only mention tools present in the JSON. Never invent tools, features, likes, or prices.
- If the JSON says the query was spell-corrected, don't mention it — the UI already shows that.
- If zero tools matched, say so honestly in two or three sentences and suggest concretely broader or alternative search terms for this catalogue.
- Friendly, confident, specific — like a knowledgeable colleague, not a brochure.`;

// ── Cache + in-flight dedupe ────────────────────────────────────────────────
const CACHE_TTL_MS = 60 * 60 * 1000;
const CACHE_MAX = 500;
const cache = new Map<string, { expires: number; value: SearchAnswer | null }>();
const inflight = new Map<string, Promise<SearchAnswer | null>>();

function cacheKey(query: string, tools: AnswerTool[]): string {
  return `${query.toLowerCase().trim()}|${tools.length}|${tools
    .slice(0, 8)
    .map((t) => t.name)
    .join(',')}`;
}

function cacheGet(key: string): { value: SearchAnswer | null } | undefined {
  const hit = cache.get(key);
  if (!hit) return undefined;
  if (hit.expires < Date.now()) {
    cache.delete(key);
    return undefined;
  }
  // LRU touch
  cache.delete(key);
  cache.set(key, hit);
  return hit;
}

function cacheSet(key: string, value: SearchAnswer | null): void {
  if (cache.size >= CACHE_MAX) {
    const oldest = cache.keys().next().value;
    if (oldest !== undefined) cache.delete(oldest);
  }
  cache.set(key, { expires: Date.now() + CACHE_TTL_MS, value });
}

/** Test hook. */
export function clearSearchAnswerCache(): void {
  cache.clear();
  inflight.clear();
}

/** GPT-5 / o-series accept reasoning_effort; classic gpt-4* models reject it. */
function isReasoningModel(model: string): boolean {
  return /^(gpt-5|o\d)/.test(model);
}

// ── The call ────────────────────────────────────────────────────────────────
async function callOpenAI(
  query: string,
  tools: AnswerTool[],
  correctedQuery: string | null,
): Promise<SearchAnswer | null> {
  const payload = {
    query,
    correctedQuery,
    resultCount: tools.length,
    tools: tools.slice(0, 8),
  };

  const model = env.SEARCH_ANSWER_MODEL;
  const response = await getClient().chat.completions.create({
    model,
    // On reasoning models this budget covers reasoning + the ~160-word reply.
    max_completion_tokens: 2048,
    ...(isReasoningModel(model) ? { reasoning_effort: env.SEARCH_ANSWER_EFFORT } : {}),
    messages: [
      { role: 'system', content: SYSTEM_PROMPT },
      { role: 'user', content: JSON.stringify(payload) },
    ],
  });

  const choice = response.choices[0];
  // The model can refuse (safety) or run out of budget before emitting text —
  // in either case fall back to the deterministic client-side message.
  if (!choice || choice.message.refusal) return null;
  const text = (choice.message.content ?? '').trim();
  if (!text) return null;

  return {
    title: tools.length === 0 ? `No matches for “${query}”` : `Best matches for “${query}”`,
    content: text,
  };
}

/**
 * Generate the answer for a search. Returns null when the feature is disabled
 * or anything goes wrong — the caller ships null and clients fall back.
 */
export async function generateSearchAnswer(
  query: string,
  tools: AnswerTool[],
  correctedQuery: string | null,
): Promise<SearchAnswer | null> {
  if (!llmSearchEnabled()) return null;

  const key = cacheKey(query, tools);
  const cached = cacheGet(key);
  if (cached) return cached.value;

  const pending = inflight.get(key);
  if (pending) return pending;

  const promise = callOpenAI(query, tools, correctedQuery)
    .catch((err) => {
      // Timeouts, rate limits, network — log once, degrade gracefully.
      console.error('[searchAnswer]', err instanceof Error ? err.message : err);
      return null;
    })
    .then((value) => {
      // Cache successes; don't cache failures so a transient error can
      // recover on the next identical search.
      if (value !== null) cacheSet(key, value);
      inflight.delete(key);
      return value;
    });
  inflight.set(key, promise);
  return promise;
}
