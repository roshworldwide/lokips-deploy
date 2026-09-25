/**
 * Code-level number check (spec R7, §7.4). Runs BEFORE any model-based check,
 * so a fabricated score or price is rejected even if every model is wrong.
 *
 * Numbers are read as TYPED tokens, not bare digits, because a figure's
 * meaning is in its form: `3/45` is not `45/3`, `8.5%` is not `8.5 overs`,
 * `₹500` is not `500 points`, `$5 million` is not `$5 billion`. Kinds:
 *   ratio  287/4, 287-4, 45 for 3 (ordered)      pct     8.5%, 8.5 per cent
 *   money  ₹500, Rs 1,200 crore, $5 million       qty     450 crore, 50K
 *   over   50-over, 50 overs                      time    7:30
 *   ordinal 3rd                                   plain   any other number
 *   name   digits inside a name: T20I, U19, IPL2026, 5G, Inc42,
 *          Nifty 50, Section 144 — never a figure
 *
 *  - source_only: every typed token in the output must appear in the source
 *    as the same kind with the same value. A plain number may reuse a number
 *    the source states as a figure (a score's parts included), but never one
 *    that only appears inside a name or as an ordinal ("3rd T20I" sources
 *    neither a 3 nor a 20).
 *  - no source item attached: no numbers at all, in either mode.
 *  - none (market 1 until a data feed exists): no digits, %, currency,
 *    lakh/crore-style magnitudes or spelled-out figures. The only exemption
 *    is a letters-first name or ticker copied from the source title
 *    ("Zee5", "Nifty50"); "25K", "Rs500" or "3M" never pass.
 *
 * Digits of every script are checked (४५/३ is 45/3), whitespace is
 * collapsed first (§7.4: "normalising commas and spacing"), URLs are ignored
 * (the source URL is allowed by the format check; any other link is rejected
 * there), and the source's label counts as part of the source ("per Inc42").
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

export type TokenKind = 'ratio' | 'pct' | 'money' | 'qty' | 'over' | 'time' | 'ordinal' | 'name' | 'plain';
export interface NumToken {
  kind: TokenKind;
  value: string;
  raw: string;
}

const ND = /\p{Nd}/u;

/**
 * Every decimal digit of any script → ASCII. Unicode guarantees each Nd digit
 * set is ten contiguous code points starting at zero, so a digit's value is
 * its distance from the start of its run, mod 10 (some runs abut, e.g. the
 * five mathematical digit sets).
 */
export function asciiDigits(text: string): string {
  return text.replace(/\p{Nd}/gu, (ch) => {
    const cp = ch.codePointAt(0)!;
    if (cp >= 0x30 && cp <= 0x39) return ch;
    let start = cp;
    while (start > 0 && ND.test(String.fromCodePoint(start - 1))) start--;
    return String((cp - start) % 10);
  });
}

const N = String.raw`\d+(?:,\d{2,3})*(?:\.\d+)?`;
const CUR = String.raw`(₹|\brs\.?|\binr|\$|\busd|\bus\$|£|€)`;
const MAG = String.raw`lakh\s?crores?|lakhs?|lacs?|crores?|cr|millions?|mn|billions?|bn|trillions?|tn|thousand|k`;
const NOT_LETTER = String.raw`(?![\p{L}])`;
const NOT_AFTER_WORD = String.raw`(?<![\p{L}\p{Nd}])`;
// Order matters: at any position the first alternative that matches wins.
const TOKEN_RE = new RegExp(
  [
    String.raw`(?<m1>${CUR}\s?(?<m1n>${N})(?:\s?(?<m1g>${MAG})${NOT_LETTER})?)`,
    String.raw`(?<m2>(?<m2n>${N})(?:\s?(?<m2g>${MAG}))?\s?(?<m2u>rupees?|dollars?)${NOT_LETTER})`,
    String.raw`(?<ref>${NOT_AFTER_WORD}(?:section|article|clause|rule|chapter|amendment|schedule)\s(?<refn>\d+[a-z]?)${NOT_LETTER})`,
    String.raw`(?<idx>${NOT_AFTER_WORD}(?:nifty|sensex|bse|nse|s&p|ftse|nasdaq|nikkei|dow(?:\sjones)?|russell|hang\sseng|fortune)\s?(?<idxn>\d+)${NOT_LETTER})`,
    String.raw`(?<w>${NOT_AFTER_WORD}\p{L}[\p{L}\p{Nd}]*?\p{Nd}[\p{L}\p{Nd}]*)`,
    String.raw`(?<p>(?<pn>${N})\s?(?:%|per\s?cent\b|percent\b|pc\b))`,
    String.raw`(?<t>(?<ta>\d{1,2}):(?<tb>\d{2})\b)`,
    String.raw`(?<r>(?<ra>${N})\s?(?:\/|-|–|—|−|\bfor\b)\s?(?<rb>${N}))`,
    String.raw`(?<o>(?<on>\d+)\s?-?\s?overs?\b)`,
    String.raw`(?<d>(?<dn>\d+)(?:st|nd|rd|th)${NOT_LETTER})`,
    String.raw`(?<q>(?<qn>${N})\s?(?<qg>${MAG})${NOT_LETTER})`,
    String.raw`(?<w2>\d+\p{L}[\p{L}\p{Nd}]*)`,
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

function magnitude(m: string | undefined): string {
  if (!m) return '';
  const k = m.toLowerCase().replace(/\s+/g, '');
  if (/^lakhcrores?$/.test(k)) return ' lakh crore';
  if (/^(lakhs?|lacs?)$/.test(k)) return ' lakh';
  if (/^(crores?|cr)$/.test(k)) return ' crore';
  if (/^(millions?|mn)$/.test(k)) return ' million';
  if (/^(billions?|bn)$/.test(k)) return ' billion';
  if (/^(trillions?|tn)$/.test(k)) return ' trillion';
  return ' thousand'; // thousand | k
}

const currencySymbol = (c: string) => {
  const k = c.toLowerCase().replace(/\.$/, '');
  if (k === '₹' || k === 'rs' || k === 'inr' || k.startsWith('rupee')) return '₹';
  if (k === '$' || k === 'usd' || k === 'us$' || k.startsWith('dollar')) return '$';
  return k;
};

const URL_RE = /\b(?:https?:\/\/|www\.)\S+/gi;

/** URLs out, every script's digits → ASCII, whitespace collapsed. */
const prepare = (text: string) => asciiDigits(text.replace(URL_RE, ' ')).replace(/\s+/g, ' ');

/** Every number in the text as a typed token. */
export function tokenizeNumbers(text: string): NumToken[] {
  const out: NumToken[] = [];
  for (const m of prepare(text).matchAll(TOKEN_RE)) {
    const g = m.groups!;
    const raw = m[0].trim();
    const push = (kind: TokenKind, value: string) => out.push({ kind, value, raw });
    if (g.m1) push('money', currencySymbol(g.m1.slice(0, g.m1.indexOf(g.m1n)).trim()) + normalizeNumber(g.m1n) + magnitude(g.m1g));
    else if (g.m2) push('money', currencySymbol(g.m2u) + normalizeNumber(g.m2n) + magnitude(g.m2g));
    else if (g.ref || g.idx || g.w || g.w2) push('name', raw.toLowerCase().replace(/\s+/g, ''));
    else if (g.p) push('pct', normalizeNumber(g.pn));
    else if (g.t) push('time', `${Number(g.ta)}:${g.tb}`);
    else if (g.r) push('ratio', `${normalizeNumber(g.ra)}/${normalizeNumber(g.rb)}`);
    else if (g.o) push('over', normalizeNumber(g.on));
    else if (g.d) push('ordinal', normalizeNumber(g.dn));
    else if (g.q) push('qty', normalizeNumber(g.qn) + magnitude(g.qg));
    else if (g.n) push('plain', normalizeNumber(g.n));
  }
  return out;
}

/** Numbers a source states AS FIGURES: never ordinals or digits inside names. */
function figureValues(tokens: NumToken[]): Set<string> {
  const s = new Set<string>();
  for (const t of tokens) {
    if (t.kind === 'ordinal' || t.kind === 'name') continue;
    if (t.kind === 'ratio') t.value.split('/').forEach((v) => s.add(v));
    else if (t.kind === 'money') s.add(t.value.replace(/^[^\d]+/, '').replace(/ .*$/, ''));
    else if (t.kind === 'qty') s.add(t.value.replace(/ .*$/, ''));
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

const words = (text: string) => text.toLowerCase().split(/[^\p{L}\p{Nd}]+/u).filter(Boolean);
const strip = (w: string) => w.replace(/^[^\p{L}\p{Nd}]+|[^\p{L}\p{Nd}]+$/gu, '');

/** A name or ticker that carries digits: starts with letters, no currency prefix. */
function isNameLike(w: string): boolean {
  return /^\p{L}[\p{L}&.'-]*\p{Nd}/u.test(w) && !/^(?:rs|inr|usd|us)\.?\p{Nd}/iu.test(w);
}

function checkNoNumbersMode(text: string, sourceTitle: string | null | undefined): NumberCheckResult {
  const body = asciiDigits(text.replace(URL_RE, ' '));
  const offending: string[] = [];
  const cur = body.match(CURRENCY);
  if (cur) offending.push(cur[0]);
  if (body.includes('%')) offending.push('%');
  const pct = body.match(PERCENT_WORDS);
  if (pct) offending.push(pct[0]);
  const mag = body.match(MAGNITUDE_WORDS);
  if (mag) offending.push(mag[0]);

  const titleWords = new Set(asciiDigits(sourceTitle ?? '').split(/\s+/).map((w) => strip(w).toLowerCase()).filter(Boolean));
  for (const raw of body.split(/\s+/)) {
    const w = strip(raw);
    if (!ND.test(w)) continue;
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
  const figures = figureValues(src);
  const offending = found
    .filter((t) => {
      if (t.kind === 'plain') return !figures.has(t.value);
      // "50-over" may be written "50 overs" in the source, or appear as a bare 50.
      if (t.kind === 'over') return !typed.has(`over:${t.value}`) && !figures.has(t.value);
      return !typed.has(`${t.kind}:${t.value}`);
    })
    .map((t) => t.raw);
  return offending.length ? { ok: false, reason: 'unsourced_number', offending } : { ok: true, offending: [] };
}
