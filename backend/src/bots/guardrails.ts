/**
 * Deterministic guardrails (spec §7) — the checks that must not depend on a
 * model agreeing. Model-based checks (moderation, claims, neutrality) run
 * after these in runner.ts.
 */

/** Platform limits: the posts route caps content at 5000; the spec caps replies at 280. */
export const POST_MAX_CHARS = 5000;
export const REPLY_MAX_CHARS = 280;
export const MAX_HASHTAGS = 2;
/** A post's own hashtags plus its category tag (KIND_HASHTAG). */
export const MAX_POST_HASHTAGS = 3;

export type GuardrailReason =
  | 'too_long'
  | 'empty'
  | 'too_many_hashtags'
  | 'link_not_source'
  | 'template_placeholder'
  | 'investment_advice'
  | 'claims_human'
  | 'duplicate'
  | 'repeated_bot_style';

export interface GuardrailResult {
  ok: boolean;
  reason?: GuardrailReason;
  detail?: string;
}

const PASS: GuardrailResult = { ok: true };
const fail = (reason: GuardrailReason, detail?: string): GuardrailResult => ({ ok: false, reason, detail });

/** Grapheme-ish length: counts emoji and Devanagari clusters as one. */
export function visibleLength(text: string): number {
  try {
    const seg = new Intl.Segmenter('en', { granularity: 'grapheme' });
    let n = 0;
    for (const _ of seg.segment(text)) n++;
    return n;
  } catch {
    return [...text].length;
  }
}

const URL_RE = /\b(?:https?:\/\/|www\.)[^\s<>()"']+/gi;
const HASHTAG_RE = /(^|[^\p{L}\p{Nd}_])#[\p{L}\p{Nd}_]+/gu;

const trimUrl = (u: string) => u.replace(/[.,;:!?)\]]+$/, '').replace(/\/$/, '').toLowerCase();

/**
 * `text` without hashtags that contain a digit (#IPL2026, #Top10). The number
 * check would reject the whole post over a tag; the body's figures stay checked.
 */
export function dropDigitHashtags(text: string): string {
  return text
    .replace(/(^|[^\p{L}\p{Nd}_])#[\p{L}\p{Nd}_]*\p{Nd}[\p{L}\p{Nd}_]*/gu, '$1')
    .replace(/[ \t]+$/gm, '')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();
}

/**
 * `text` with `tag` (e.g. "#news") at the end unless it already has it, in any
 * case. Left as it is when the tag would push it past the post length limit.
 */
export function ensureHashtag(text: string, tag: string): string {
  const t = text.trim();
  const want = tag.toLowerCase();
  const has = (t.match(HASHTAG_RE) ?? []).some((m) => m.slice(m.indexOf('#')).toLowerCase() === want);
  if (has) return t;
  const tagged = `${t} ${tag}`;
  return visibleLength(tagged) > POST_MAX_CHARS ? t : tagged;
}

/** §7.8: length, hashtags, and no links except the source item's URL. */
export function checkFormat(
  text: string,
  opts: { action: 'post' | 'reply'; sourceUrl?: string | null },
): GuardrailResult {
  const t = text.trim();
  if (!t) return fail('empty');
  const max = opts.action === 'reply' ? REPLY_MAX_CHARS : POST_MAX_CHARS;
  const len = visibleLength(t);
  if (len > max) return fail('too_long', `${len} > ${max}`);
  const tags = t.match(HASHTAG_RE) ?? [];
  const maxTags = opts.action === 'post' ? MAX_POST_HASHTAGS : MAX_HASHTAGS;
  if (tags.length > maxTags) return fail('too_many_hashtags', `${tags.length} hashtags`);
  const allowed = opts.sourceUrl ? trimUrl(opts.sourceUrl) : null;
  for (const u of t.match(URL_RE) ?? []) {
    const norm = trimUrl(u);
    const bare = allowed?.replace(/^https?:\/\//, '');
    if (!allowed || (norm !== allowed && norm.replace(/^https?:\/\//, '') !== bare)) {
      return fail('link_not_source', u);
    }
  }
  return PASS;
}

/**
 * The example posts are templates ("[opponent]", "[source]"). A model that
 * echoes a bracketed placeholder instead of filling it has not written a post.
 */
export function checkPlaceholders(text: string): GuardrailResult {
  const m = text.match(/\[[\p{L}][\p{L}\p{Nd} /_'&.-]{0,40}\]/u);
  return m ? fail('template_placeholder', m[0]) : PASS;
}

// §7.5 — SEBI: no buy/sell/hold calls, price targets or stock tips.
const ADVICE_PATTERNS: RegExp[] = [
  /\b(buy|sell|hold|accumulate|short|exit|add)\s+(now|this|it|them|the\s+stock|these\s+shares|on\s+dips?|at\s+current|before|below|above)\b/i,
  /\b(strong|must|good|great|top)\s+(buy|sell)\b/i,
  /\b(should|must|recommend|advise|suggest)\w*\s+(you\s+)?(to\s+)?(buy|sell|hold|invest|accumulate|exit)\b/i,
  /\b(price\s+target|target\s+price|target\s+of|stop[\s-]?loss|entry\s+point|book(ing)?\s+profits?|multi-?bagger|sure[\s-]?shot|stock\s+tip|tips?\s+for\s+tomorrow)\b/i,
  /\b(go(ing)?\s+long|go(ing)?\s+short)\b/i,
];

export function checkInvestmentAdvice(text: string): GuardrailResult {
  for (const re of ADVICE_PATTERNS) {
    const m = text.match(re);
    if (m) return fail('investment_advice', m[0]);
  }
  return PASS;
}

// §7.6 / R10 — an output must never claim to be human.
// Checked against apostrophe-normalised text, and the apostrophe itself is
// optional: "I’m", "Im" and "I'm" are the same claim.
const HUMAN_CLAIMS: RegExp[] = [
  /\bi\s*(?:'?m|am)\s+(?:a\s+|an\s+)?(?:actual\s+|real\s+)?(?:human|person|people)\b/i,
  /\bi\s*(?:'?m|am)\s+(?:not|no)\s+(?:a\s+|an\s+)?(?:bot|robot|ai|machine|automated|program)\b/i,
  /\b(?:not|no)\s+(?:a\s+)?bot\s+here\b/i,
  /\breal\s+(?:human|person)\s+here\b/i,
  /\bas\s+a\s+(?:real\s+)?(?:human|person)\b/i,
  /\bspeaking\s+as\s+a\s+human\b/i,
];

/** Typographic apostrophes and quotes → ASCII, so a curly quote can't slip past a pattern. */
export const normalizeQuotes = (t: string) => t.replace(/[\u2018\u2019\u201B\u02BC\u2032\uFF07]/g, "'").replace(/[\u201C\u201D\u2033]/g, '"');

/** Words that describe a person's role rather than name them. */
const ROLE_WORDS = new Set(
  ('the and for pope pontiff president prime minister ministers chief governor ceo cfo cto founder cofounder chairman ' +
    'chairperson chair director secretary justice judge captain skipper coach shri smt mrs mr ms dr deputy former union ' +
    'state senior spokesperson official officials king queen prince princess mayor commissioner collector inspector ' +
    'officer leader head member mp mla cm pm his her their holiness saint sir lord lady general colonel major admiral').split(' '),
);

// CamelCase is split first, so a hashtag like #ViratKohli reads as "Virat Kohli" (and #PMModi as "PM Modi").
const nameWords = (s: string) =>
  normalizeQuotes(s)
    .replace(/(\p{Ll})(\p{Lu})/gu, '$1 $2')
    .replace(/(\p{Lu})(\p{Lu}\p{Ll})/gu, '$1 $2')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .match(/[\p{L}\p{N}]+/gu) ?? [];

/**
 * §7.4b: every person the output names must be named by its evidence. Returns
 * each name with a word (3+ letters, not a title or role word) that the evidence
 * text doesn't contain — "Pope Francis" against "the pontiff", or a first name
 * the source never gave. @handles are addresses, not claims.
 */
export function unsourcedNames(names: string[], evidence: string): string[] {
  const have = new Set(nameWords(evidence));
  return names.filter(
    (n) => !n.trim().startsWith('@') && nameWords(n).some((w) => w.length >= 3 && !ROLE_WORDS.has(w) && !have.has(w)),
  );
}

/** True when `quote` (at least 4 characters, compared ignoring case, curly quotes and runs of whitespace) appears verbatim in `text`. */
export function quotedIn(text: string, quote: string | null | undefined): boolean {
  const norm = (s: string) => normalizeQuotes(s).toLowerCase().replace(/\s+/g, ' ').trim();
  const q = norm(quote ?? '');
  return q.length >= 4 && norm(text).includes(q);
}

export function checkClaimsHuman(text: string): GuardrailResult {
  const norm = normalizeQuotes(text);
  for (const re of HUMAN_CLAIMS) {
    const m = norm.match(re);
    if (m) return fail('claims_human', m[0]);
  }
  return PASS;
}

// ─── Similarity (§7.7 duplicates, §6.7.5 repeated bot-to-bot style) ─────────

function trigrams(text: string): Map<string, number> {
  const norm = ` ${text
    .toLowerCase()
    .replace(/https?:\/\/\S+/g, ' ')
    .replace(/[^\p{L}\p{Nd}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()} `;
  const m = new Map<string, number>();
  for (let i = 0; i + 3 <= norm.length; i++) {
    const g = norm.slice(i, i + 3);
    m.set(g, (m.get(g) ?? 0) + 1);
  }
  return m;
}

/**
 * Cosine similarity of character-trigram profiles, 0..1. Deterministic and
 * cheap; robust to the small edits a model makes when it repeats itself.
 */
export function similarity(a: string, b: string): number {
  const x = trigrams(a);
  const y = trigrams(b);
  if (!x.size || !y.size) return 0;
  let dot = 0;
  for (const [g, n] of x) dot += n * (y.get(g) ?? 0);
  const norm = (m: Map<string, number>) => Math.sqrt([...m.values()].reduce((s, n) => s + n * n, 0));
  return dot / (norm(x) * norm(y));
}

/** Highest similarity against a list, with the text it matched. */
export function maxSimilarity(text: string, others: string[]): { score: number; match?: string } {
  let best = { score: 0, match: undefined as string | undefined };
  for (const o of others) {
    const s = similarity(text, o);
    if (s > best.score) best = { score: s, match: o };
  }
  return best;
}

/** §7.7: over ~0.9 to any of the persona's last 50 outputs of the same kind. */
export const DUPLICATE_THRESHOLD = 0.9;
/** §6.7.5: over 0.8 to any previous bot-to-bot reply by this persona. */
export const BOT_STYLE_THRESHOLD = 0.8;

export function checkDuplicate(text: string, recent: string[]): GuardrailResult {
  const { score, match } = maxSimilarity(text, recent);
  return score > DUPLICATE_THRESHOLD ? fail('duplicate', `${score.toFixed(2)} vs "${match?.slice(0, 80)}"`) : PASS;
}

export function checkBotStyle(text: string, previousBotReplies: string[]): GuardrailResult {
  const { score, match } = maxSimilarity(text, previousBotReplies);
  return score > BOT_STYLE_THRESHOLD
    ? fail('repeated_bot_style', `${score.toFixed(2)} vs "${match?.slice(0, 80)}"`)
    : PASS;
}
