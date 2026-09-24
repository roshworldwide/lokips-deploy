/**
 * Code-level number check (spec R7, §7.4). Runs BEFORE any model-based check,
 * so a fabricated score or price is rejected even if every model is wrong.
 *
 * Numbers are read as TYPED tokens, not bare digits, because a figure's
 * meaning is in its form: `3/45` is not `45/3`, `8.5%` is not `8.5 overs`,
 * `₹500` is not `500 points`. Kinds:
 *   ratio  287/4, 287-4, 45 for 3 (ordered)      pct    8.5%, 8.5 per cent
 *   money  ₹500, Rs 1,200, $2, 500 rupees         over   50-over, 50 overs
 *   time   7:30                                   ordinal 3rd
 *   plain  any other number
 *
 *  - source_only: every typed token in the output must appear in the source
 *    as the same kind with the same value. A plain number may reuse any
 *    number the source states (a component of a score included), but never
 *    an ordinal ("3rd T20I" sources no "3").
 *  - no source item attached: no numbers at all, in either mode.
 *  - none (market 1 until a data feed exists): no digits, %, currency,
 *    lakh/crore-style magnitudes or spelled-out figures. The only exemption
 *    is a letters-first name or ticker copied from the source title
 *    ("Zee5", "Nifty50"); "25K", "Rs500" or "3M" never pass.
 *
 * URLs are ignored when counting (the source URL is allowed by the format
 * check; any other link is rejected there), and the source's label counts as
 * part of the source ("per Inc42").
 */
export type NumbersMode = 'source_only' | 'none';

export interface NumberCheckInput {
  text: string;
  mode: NumbersMode;
  /** Title + summary (+ label) of the attached source item; null when none is attached. */
  sourceText: string | null;
  /** Replies only: the post being replied to. */
  targetText?: string | null;
  /** numbers_mode 'none': the source title (names / tickers may carry digits). */
  sourceTitle?: string | null;
}

export type NumberRejectReason = 'unsourced_number' | 'figure_in_no_numbers_mode';

export interface NumberCheckResult {
  ok: boolean;
  reason?: NumberRejectReason;
  /** What tripped the check, as written, for the activity log. */
  offending: string[];
}

export type TokenKind = 'ratio' | 'pct' | 'money' | 'over' | 'time' | 'ordinal' | 'plain';
export interface NumToken {
  kind: TokenKind;
  value: string;
  raw: string;
}

const N = String.raw`\d+(?:,\d{2,3})*(?:\.\d+)?`;
const CUR = String.raw`(₹|\brs\.?|\binr|\$|\busd|\bus\$|£|€)`;
// Order matters: at any position the first alternative that matches wins.
const TOKEN_RE = new RegExp(
  [
    String.raw`(?<m1>${CUR}\s?(?<m1n>${N}))`,
    String.raw`(?<m2>(?<m2n>${N})\s?(?<m2u>rupees?|dollars?)\b)`,
    String.raw`(?<p>(?<pn>${N})\s?(?:%|per\s?cent\b|percent\b|pc\b))`,
    String.raw`(?<t>(?<ta>\d{1,2}):(?<tb>\d{2})\b)`,
    String.raw`(?<r>(?<ra>${N})\s?(?:\/|-|–|\bfor\b)\s?(?<rb>${N}))`,
    String.raw`(?<o>(?<on>\d+)\s?-?\s?overs?\b)`,
    String.raw`(?<d>(?<dn>\d+)(?:st|nd|rd|th)\b)`,
    String.raw`(?<n>${N})`,
  ].join('|'),
  'giu',
);

/** Canonical number: no separators, no leading zeros, no trailing decimal zeros. */
export function normalizeNumber(raw: string): string {
  let s = raw.replace(/,/g, '');
  if (s.includes('.')) s = s.replace(/0+$/, '').replace(/\.$/, '');
  const [int, frac] = s.split('.');
  const intPart = int.replace(/^0+(?=\d)/, '');
  return frac !== undefined ? `${intPart}.${frac}` : intPart;
}

const currencySymbol = (c: string) => {
  const k = c.toLowerCase().replace(/\.$/, '');
  if (k === '₹' || k === 'rs' || k === 'inr' || k.startsWith('rupee')) return '₹';
  if (k === '$' || k === 'usd' || k === 'us$' || k.startsWith('dollar')) return '$';
  return k;
};

const URL_RE = /\b(?:https?:\/\/|www\.)\S+/gi;

/** Every number in the text as a typed token (URLs ignored). */
export function tokenizeNumbers(text: string): NumToken[] {
  const out: NumToken[] = [];
  for (const m of text.replace(URL_RE, ' ').matchAll(TOKEN_RE)) {
    const g = m.groups!;
    const raw = m[0].trim();
    if (g.m1) out.push({ kind: 'money', value: currencySymbol(g.m1.replace(g.m1n, '').trim()) + normalizeNumber(g.m1n), raw });
    else if (g.m2) out.push({ kind: 'money', value: currencySymbol(g.m2u) + normalizeNumber(g.m2n), raw });
    else if (g.p) out.push({ kind: 'pct', value: normalizeNumber(g.pn), raw });
    else if (g.t) out.push({ kind: 'time', value: `${Number(g.ta)}:${g.tb}`, raw });
    else if (g.r) out.push({ kind: 'ratio', value: `${normalizeNumber(g.ra)}/${normalizeNumber(g.rb)}`, raw });
    else if (g.o) out.push({ kind: 'over', value: normalizeNumber(g.on), raw });
    else if (g.d) out.push({ kind: 'ordinal', value: normalizeNumber(g.dn), raw });
    else if (g.n) out.push({ kind: 'plain', value: normalizeNumber(g.n), raw });
  }
  return out;
}

/** Plain values a source states: every number except ordinals, score parts included. */
function plainValues(tokens: NumToken[]): Set<string> {
  const s = new Set<string>();
  for (const t of tokens) {
    if (t.kind === 'ordinal') continue;
    if (t.kind === 'ratio') t.value.split('/').forEach((v) => s.add(v));
    else if (t.kind === 'time') s.add(t.value);
    else if (t.kind === 'money') s.add(t.value.replace(/^[^\d]+/, ''));
    else s.add(t.value);
  }
  return s;
}

const NUMBER_WORDS = new Set(
  (
    'one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen ' +
    'sixteen seventeen eighteen nineteen twenty thirty forty fifty sixty seventy eighty ninety ' +
    'hundred hundreds thousand thousands dozen dozens half quarter single double triple'
  ).split(' '),
);
const MAGNITUDE_WORDS = /\b(lakhs?|lacs?|crores?|millions?|billions?|trillions?|mn|bn|cr)\b/i;
const UNIT_WORDS = new Set(['points', 'point', 'pts', 'level', 'levels', 'percentage', 'rupees', 'rupee', 'dollars', 'dollar', 'bps', 'basis', 'times']);
const PERCENT_WORDS = /\bper\s?cent\b|\bpercent\b/i;
const CURRENCY = /[₹$£€¥]|\b(?:rs|inr|usd)\.?\s?\d/iu;
const ANY_DIGIT = /\p{Nd}/u;

const words = (text: string) => text.toLowerCase().split(/[^\p{L}\p{Nd}]+/u).filter(Boolean);
const strip = (w: string) => w.replace(/^[^\p{L}\p{Nd}]+|[^\p{L}\p{Nd}]+$/gu, '');

/** A name or ticker that carries digits: starts with letters, no currency prefix. */
function isNameLike(w: string): boolean {
  return /^\p{L}[\p{L}&.'-]*\p{Nd}/u.test(w) && !/^(?:rs|inr|usd|us)\.?\p{Nd}/iu.test(w);
}

function checkNoNumbersMode(text: string, sourceTitle: string | null | undefined): NumberCheckResult {
  const body = text.replace(URL_RE, ' ');
  const offending: string[] = [];
  const cur = body.match(CURRENCY);
  if (cur) offending.push(cur[0]);
  if (body.includes('%')) offending.push('%');
  const pct = body.match(PERCENT_WORDS);
  if (pct) offending.push(pct[0]);
  const mag = body.match(MAGNITUDE_WORDS);
  if (mag) offending.push(mag[0]);

  const titleWords = new Set((sourceTitle ?? '').split(/\s+/).map((w) => strip(w).toLowerCase()).filter(Boolean));
  for (const raw of body.split(/\s+/)) {
    const w = strip(raw);
    if (!ANY_DIGIT.test(w)) continue;
    if (!(isNameLike(w) && titleWords.has(w.toLowerCase()))) offending.push(w);
  }

  // Spelled-out figures: a number word within three words of a unit word.
  const ws = words(body);
  for (let i = 0; i < ws.length; i++) {
    if (!UNIT_WORDS.has(ws[i])) continue;
    for (let j = Math.max(0, i - 3); j < i; j++) {
      if (NUMBER_WORDS.has(ws[j])) {
        offending.push(ws.slice(j, i + 1).join(' '));
        break;
      }
    }
  }
  return offending.length ? { ok: false, reason: 'figure_in_no_numbers_mode', offending } : { ok: true, offending: [] };
}

export function checkNumbers(input: NumberCheckInput): NumberCheckResult {
  if (input.mode === 'none') return checkNoNumbersMode(input.text, input.sourceTitle);

  const found = tokenizeNumbers(input.text);
  if (!found.length) return { ok: true, offending: [] };
  // No source item → no numbers at all, whatever the mode (§7.4).
  if (input.sourceText === null) return { ok: false, reason: 'unsourced_number', offending: found.map((t) => t.raw) };

  const src = [...tokenizeNumbers(input.sourceText), ...tokenizeNumbers(input.targetText ?? '')];
  const typed = new Set(src.map((t) => `${t.kind}:${t.value}`));
  const plain = plainValues(src);
  const offending = found
    .filter((t) => {
      if (t.kind === 'plain') return !plain.has(t.value);
      // "50-over" may be written "50 overs" in the source, or appear as a bare 50.
      if (t.kind === 'over') return !typed.has(`over:${t.value}`) && !plain.has(t.value);
      return !typed.has(`${t.kind}:${t.value}`);
    })
    .map((t) => t.raw);
  return offending.length ? { ok: false, reason: 'unsourced_number', offending } : { ok: true, offending: [] };
}
