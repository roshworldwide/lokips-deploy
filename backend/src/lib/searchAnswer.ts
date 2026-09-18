import OpenAI from 'openai';
import { env } from '../env.js';

export interface SearchAnswer {
  title: string;
  content: string;
}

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
      timeout: 20_000,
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

export function clearSearchAnswerCache(): void {
  cache.clear();
  inflight.clear();
}

function isReasoningModel(model: string): boolean {
  return /^(gpt-5|o\d)/.test(model);
}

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
    max_completion_tokens: 2048,
    ...(isReasoningModel(model) ? { reasoning_effort: env.SEARCH_ANSWER_EFFORT } : {}),
    messages: [
      { role: 'system', content: SYSTEM_PROMPT },
      { role: 'user', content: JSON.stringify(payload) },
    ],
  });

  const choice = response.choices[0];
  if (!choice || choice.message.refusal) return null;
  const text = (choice.message.content ?? '').trim();
  if (!text) return null;

  return {
    title: tools.length === 0 ? `No matches for “${query}”` : `Best matches for “${query}”`,
    content: text,
  };
}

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
      console.error('[searchAnswer]', err instanceof Error ? err.message : err);
      return null;
    })
    .then((value) => {
      if (value !== null) cacheSet(key, value);
      inflight.delete(key);
      return value;
    });
  inflight.set(key, promise);
  return promise;
}
