import { getDb } from '../db.js';
import { env } from '../env.js';
import { trendingTags } from '../routes/posts.routes.js';
import { getGrok, responseText } from './webNetworkMedia.js';

/**
 * Hashtag → category for the "1 · POLITICS" labels on Search's Trending list
 * (`GET /trending`). Port of the admin handoff's `categorize_hashtag.py` +
 * `cron_categorize.py` (2026-10-09), run in-process like every other job here
 * (server.ts) instead of as a separate Python cron.
 *
 * Two phases:
 *   1. free keyword rules against Indian-context seeds — 2+ seed hits is
 *      confident enough to stop;
 *   2. xAI Grok for the rest — the existing GROK_API_KEY / GROK_API_BASE_URL /
 *      GROK_MEDIA_MODEL the Web Network already uses. Without a key, or if the
 *      call fails, phase 1's best guess stands, else 'General'.
 *
 * Deviations from the Python, on purpose:
 * - Grok, not the handoff's Gemini (product decision 2026-10-10: one AI
 *   vendor, keys already in production).
 * - It categorises the tags the Trending list actually shows (`trendingTags()`),
 *   not "≥20 posts in the last hour" — at Lokips's volume that threshold
 *   selected nothing, and a label nobody sees is a wasted model call.
 * - Tags are stored as `post_hashtags.tag` stores them (lowercase, no `#`).
 *   Lowercase loses the CamelCase split phase 1 leans on ("#PaperLeak2026" →
 *   "paper leak 2026"), so the tag's original spelling is recovered from a
 *   sample post when one carries it.
 * - A Grok error is 'phase2_unavailable'; the Python's 'phase2_error:…'
 *   failed topic_categories' CHECK and the tag errored on every run.
 * - Rows with source 'manual' (set by hand in SQL) are never overwritten.
 */

export const CATEGORIES = ['Politics', 'Sports', 'Tech', 'Startups', 'Entertainment', 'Culture', 'Finance', 'World', 'General'];

/** Indian-context keyword seeds, verbatim from the handoff's category_seeds.json. */
const SEEDS: Record<string, string[]> = {
  Politics: [
    'modi', 'narendra modi', 'rahul', 'rahul gandhi', 'amit shah', 'yogi',
    'election', 'elections', 'vote', 'voting', 'bjp', 'congress', 'aap',
    'parliament', 'lok sabha', 'rajya sabha', 'cm', 'mla', 'mp', 'minister',
    'protest', 'paperleak', 'paper leak', 'scam', 'corruption', 'bandh',
    'farmer protest', 'cbi', 'ed raid', 'section 144', 'manifesto',
    'president', 'governor', 'pmo', 'sonia', 'priyanka', 'kharge',
    'mamata', 'stalin', 'kejriwal', 'mahayuti', 'nda', 'india alliance',
  ],
  Sports: [
    'kohli', 'virat', 'rohit', 'dhoni', 'msd', 'bumrah', 'shami',
    'cricket', 'ipl', 'india vs', 'indvs', 'ind vs', 'test match', 't20',
    'odi', 'world cup', 'worldcup', 'fifa', 'football', 'football match',
    'chess', 'anand', 'gukesh', 'pragg', 'praggnanandhaa',
    'olympics', 'asian games', 'commonwealth',
    'hockey', 'kabaddi', 'pkl', 'wrestling', 'badminton', 'pv sindhu',
    'neeraj', 'neeraj chopra', 'javelin',
  ],
  Tech: [
    'gpt', 'chatgpt', 'openai', 'claude', 'anthropic', 'gemini', 'deepmind',
    'ai', 'artificial intelligence', 'llm', 'ml model', 'deep learning',
    'iphone', 'ios', 'android', 'pixel', 'samsung', 'oneplus',
    'layoff', 'layoffs', 'hiring', 'tech layoff',
    'crypto', 'bitcoin', 'ethereum', 'web3', 'blockchain',
    'spacex', 'tesla', 'nvidia', 'intel', 'amd', 'chip ban',
  ],
  Startups: [
    'zepto', 'swiggy', 'zomato', 'paytm', 'flipkart', 'ola', 'uber india',
    'nykaa', 'unicorn', 'funding', 'seed round', 'series a', 'series b',
    'shark tank', 'sharktank', 'ipo', 'listing', 'unlisted',
    'startup', 'founder', 'd2c', 'saas india',
    'zoho', 'freshworks', 'razorpay', 'cred', 'phonepe', 'oyo',
  ],
  Entertainment: [
    'bollywood', 'tollywood', 'kollywood', 'shahrukh', 'srk', 'salman',
    'aamir', 'deepika', 'ranveer', 'ranbir', 'alia', 'kiara',
    'koffee with karan', 'koffee', 'karan johar',
    'trailer', 'teaser', 'ott', 'netflix india', 'amazon prime', 'hotstar',
    'disney+', 'zee5', 'sony liv',
    'movie', 'film', 'box office', 'collection', 'fdfs', 'first day',
    'song release', 'music video', 'jukebox',
    'ipl ceremony', 'big boss', 'bigg boss',
  ],
  Culture: [
    'diwali', 'deepavali', 'holi', 'navratri', 'dussehra', 'durga puja',
    'ganesh chaturthi', 'ganpati', 'janmashtami', 'raksha bandhan',
    'eid', 'ramzan', 'christmas', 'baisakhi', 'pongal', 'onam',
    'wedding', 'shaadi', 'sangeet', 'haldi', 'mehndi',
    'festival', 'tyohar', 'temple', 'mandir',
  ],
  Finance: [
    'nifty', 'sensex', 'bse', 'nse', 'stocks', 'stock market', 'share price',
    'rbi', 'repo rate', 'inflation', 'cpi', 'wpi', 'gdp',
    'rupee', 'dollar', 'forex', 'fii', 'dii', 'mutual fund', 'sip',
    'sebi', 'regulator', 'ipo listing', 'fpi',
    'nifty50', 'banknifty', 'midcap', 'smallcap', 'largecap',
    'lic', 'sbi', 'hdfc', 'icici', 'axis bank',
  ],
  World: [
    'usa', 'america', 'biden', 'trump', 'white house', 'congress us',
    'china', 'xi jinping', 'beijing', 'taiwan',
    'russia', 'putin', 'ukraine', 'kyiv', 'moscow',
    'israel', 'palestine', 'gaza', 'hamas', 'iran', 'tehran',
    'uk', 'britain', 'london', 'parliament uk',
    'pakistan', 'imran khan', 'bangladesh', 'sri lanka',
    'un', 'united nations', 'wto', 'nato', 'g20', 'g7', 'brics',
  ],
};

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** One regex per single-word seed, built once: whole-word, like the Python's `\b…\b`. */
const SEED_MATCHERS = Object.entries(SEEDS).map(
  ([category, kws]) => [category, kws.map((kw) => (kw.includes(' ') ? kw : new RegExp(`\\b${escapeRe(kw)}\\b`)))] as const,
);

/**
 * Split CamelCase and letter/digit boundaries BEFORE lowercasing, or the split
 * never happens: "#PaperLeak2026" → "paper leak 2026", "#INDvsAUS" → "ind vs aus".
 */
export function normalize(text: string): string {
  return text
    .replace(/[#@_]/g, ' ')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
    .replace(/([A-Za-z])(\d)/g, '$1 $2')
    .replace(/(\d)([A-Za-z])/g, '$1 $2')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

export interface Categorized {
  category: string;
  confidence: number;
  source: 'phase1_rules' | 'phase2_grok' | 'phase1+phase2_agree' | 'phase2_unavailable';
}

/** Phase 1: count seed hits per category in the hashtag (both spellings) + posts. */
function phase1(hashtag: string, posts: string[]): { category: string; score: number } | null {
  const joined = hashtag.toLowerCase().replace(/[^a-z]/g, '');
  const text = `${normalize(hashtag)} ${joined} ${posts.map(normalize).join(' ')}`;
  let best: { category: string; score: number } | null = null;
  for (const [category, matchers] of SEED_MATCHERS) {
    const score = matchers.filter((m) => (typeof m === 'string' ? text.includes(m) : m.test(text))).length;
    if (score > 0 && (!best || score > best.score)) best = { category, score };
  }
  return best;
}

/**
 * Phase 2: one category word from xAI Grok, or null when there's no key / it
 * fails. Same client, endpoint (`/v1/responses`) and key as the Web Network
 * media analysis (lib/webNetworkMedia.ts) — one AI vendor for both.
 */
async function phase2(hashtag: string, posts: string[]): Promise<string | null> {
  if (!env.GROK_API_KEY) return null;
  const prompt = `Classify this Indian social media hashtag into exactly ONE category.

Allowed categories (pick exactly one, spelled exactly as written):
${CATEGORIES.join(', ')}

Hashtag: ${hashtag}

Sample posts under this hashtag:
${posts.slice(0, 10).map((p) => `- ${p.slice(0, 200)}`).join('\n')}

Rules:
- Return ONLY the single category name, nothing else — no explanation, no quotes.
- Match Indian context (e.g. #PaperLeak -> Politics, #ZeptoIPO -> Startups, #Diwali2026 -> Culture).
- If it does not clearly fit any specific category, return: General
`;
  try {
    const res = await getGrok().responses.create({
      model: env.GROK_MEDIA_MODEL, // any Grok model can pick one of nine; reuse the configured one
      input: [{ role: 'user', content: [{ type: 'input_text', text: prompt }] }],
      // grok-4.x reasoning tokens count toward output — leave room before the
      // one-word answer; 'low' effort is plenty for a pick-one-of-nine.
      max_output_tokens: 1000,
      temperature: 0,
      reasoning: { effort: 'low' },
    } as never);
    const answer = responseText(res).split('\n')[0].trim();
    // The model misbehaving still lands on a valid category.
    return CATEGORIES.find((c) => c === answer) ?? CATEGORIES.find((c) => answer.toLowerCase().includes(c.toLowerCase())) ?? 'General';
  } catch {
    return null;
  }
}

/** Always returns one of CATEGORIES. */
export async function categorize(hashtag: string, posts: string[] = []): Promise<Categorized> {
  const p1 = phase1(hashtag, posts);
  const p1Result = p1 && { category: p1.category, confidence: Math.min(p1.score / 5, 1), source: 'phase1_rules' as const };
  if (p1Result && p1.score >= 2) return p1Result;

  const p2 = await phase2(hashtag, posts);
  if (p2 === null) return p1Result ?? { category: 'General', confidence: 0, source: 'phase2_unavailable' };
  if (p1Result && p1Result.category === p2) return { category: p2, confidence: 0.95, source: 'phase1+phase2_agree' };
  return { category: p2, confidence: 0.8, source: 'phase2_grok' };
}

/** "paperleak2026" → "PaperLeak2026" when a sample post spells it that way. */
function originalSpelling(tag: string, posts: string[]): string {
  const m = posts.join('\n').match(new RegExp(`#(${escapeRe(tag)})(?![\\p{L}\\p{N}_])`, 'iu'));
  return `#${m ? m[1] : tag}`;
}

/**
 * The job (server.ts, every 10 min): (re)categorise every tag on the Trending
 * list whose label is missing or over an hour old. Idempotent; one tag failing
 * doesn't stop the rest.
 */
export async function runTopicCategorizer(log?: {
  info: (o: object, m: string) => void;
  error: (o: object, m: string) => void;
}): Promise<void> {
  const db = getDb();
  let tags: string[];
  try {
    tags = (await trendingTags()).map((t) => t.tag);
    if (tags.length === 0) return;
    const fresh = (await db
      .prepare(
        `SELECT hashtag FROM topic_categories
          WHERE hashtag = ANY (?::text[]) AND (source = 'manual' OR updated_at > NOW() - INTERVAL '1 hour')`,
      )
      .all(tags)) as { hashtag: string }[];
    const skip = new Set(fresh.map((r) => r.hashtag));
    tags = tags.filter((t) => !skip.has(t));
  } catch (err) {
    log?.error({ err }, 'topic categorizer: could not list tags');
    return;
  }

  let done = 0;
  for (const tag of tags) {
    try {
      const posts = (
        (await db
          .prepare(
            `SELECT p.content FROM posts p JOIN post_hashtags h ON h.post_id = p.id
              WHERE h.tag = ? AND p.deleted_at IS NULL
              ORDER BY p.created_at DESC LIMIT 10`,
          )
          .all(tag)) as { content: string | null }[]
      ).map((r) => r.content ?? '');
      const r = await categorize(originalSpelling(tag, posts), posts);
      await db
        .prepare(
          `INSERT INTO topic_categories (hashtag, category, confidence, source, updated_at)
           VALUES (?, ?, ?, ?, NOW())
           ON CONFLICT (hashtag) DO UPDATE
             SET category = EXCLUDED.category, confidence = EXCLUDED.confidence,
                 source = EXCLUDED.source, updated_at = NOW()
           WHERE topic_categories.source <> 'manual'`,
        )
        .run(tag, r.category, r.confidence, r.source);
      done++;
    } catch (err) {
      log?.error({ err, tag }, 'topic categorizer: tag failed');
    }
  }
  if (done > 0) log?.info({ done }, 'topic categorizer: tags categorised');
}
