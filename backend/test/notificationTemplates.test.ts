import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { fitBody, fitTitle } from '../src/lib/notifications/render.js';

/**
 * Tests 9 and 10 of "Lokips - Notifications v3", section 13.
 *
 * The copy rules are not style preferences here - they are the product
 * decision. v2 pushed Hinglish roast copy with emoji ("Ghost mode activated?",
 * "Retirement announce karna hai kya?"); v3 is English only, no emoji, no
 * exclamation marks, and never mocks the user. A reviewer cannot hold 60
 * templates in their head, so the rules are asserted instead.
 *
 * Test 10 is the one that matters most: it scans the repository, not just this
 * file, because the spec's first task is to DELETE the old copy rather than
 * leave it behind as a fallback.
 */

const here = path.dirname(fileURLToPath(import.meta.url));
const backendRoot = path.resolve(here, '..');
const templatesPath = path.join(backendRoot, 'config', 'notification_templates.json');

type Variant = { title: string; body: string };
type Template = Record<string, Variant>;
const deck = JSON.parse(fs.readFileSync(templatesPath, 'utf8')) as {
  version: number;
  language: string;
  templates: Record<string, Template>;
};

/** Section 8.3. Whole words, case-insensitive. */
const BANNED_WORDS = [
  'bhai', 'yaar', 'kya', 'hai', 'hain', 'kar', 'karo', 'nahi', 'nahin', 'toh',
  'abhi', 'chal', 'dekh', 'scene', 'wapas', 'aaja', 'kuch', 'bol', 'tera',
  'mera', 'din', 'logon', 'sab', 'bhool', 'ji', 'na', 'bas', 'accha', 'achha',
  'matlab', 'chalo', 'arre', 'arey', 'bro',
];
const BANNED_RE = new RegExp(`\\b(${BANNED_WORDS.join('|')})\\b`, 'i');

/** Section 13.9 emoji ranges, plus the joiner and variation selector. */
const EMOJI_RE =
  /[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}\u{FE0F}\u{200D}]/u;

/** Section 9. Every variable a template may use. */
const KNOWN_VARS = new Set([
  'name', 'count', 'topic', 'event', 'tool',
  'post_snippet', 'reply_snippet', 'opinion_snippet', 'snippet', 'message_preview',
  'plan_name', 'price', 'amount', 'end_date', 'duration', 'drops', 'people',
]);

/** Representative values, used to measure a filled template (section 8.2). */
const SAMPLE: Record<string, string> = {
  name: 'Aarav Sharma',          // 13 chars; {name} truncates at 16
  count: '1.2K',
  topic: 'L.GenZvoice',
  event: 'IND vs AUS Wankhede',
  tool: 'PromptForge',
  post_snippet: 'a reasonably long post snippet',
  reply_snippet: 'a reasonably long reply',
  opinion_snippet: 'an honest take about it',
  snippet: 'some quoted text here',
  message_preview: 'hey are you free later',
  plan_name: 'Portfolio',
  price: '₹199',
  amount: '₹2,400',
  end_date: '12 Nov',
  duration: '7',
  drops: '24',
  people: '11',
};

const fill = (s: string) => s.replace(/\{(\w+)\}/g, (_, k: string) => SAMPLE[k] ?? `{${k}}`);

const allVariants: { type: string; variant: string; v: Variant }[] = [];
for (const [type, tpl] of Object.entries(deck.templates)) {
  for (const [variant, v] of Object.entries(tpl)) allVariants.push({ type, variant, v });
}

describe('notification templates (test 9)', () => {
  it('loads the v3 deck', () => {
    expect(deck.version).toBe(3);
    expect(deck.language).toBe('en-IN');
    expect(Object.keys(deck.templates).length).toBeGreaterThan(50);
  });

  it('gives every variant a title and a body', () => {
    for (const { type, variant, v } of allVariants) {
      expect(typeof v.title, `${type}.${variant}`).toBe('string');
      expect(typeof v.body, `${type}.${variant}`).toBe('string');
      expect(v.title.trim().length, `${type}.${variant} title`).toBeGreaterThan(0);
      expect(v.body.trim().length, `${type}.${variant} body`).toBeGreaterThan(0);
    }
  });

  /**
   * Measured through the renderer, not a naive substitution. Several of the
   * spec's own titles overflow 40 characters with a long name and a big count
   * -- section 9's answer is to shorten {name}, then {topic}/{event}, never
   * the fixed words. This asserts that rule actually holds.
   */
  it('keeps every rendered title to 40 characters and body to 90', () => {
    const over = allVariants
      .map(({ type, variant, v }) => ({
        id: `${type}.${variant}`,
        t: fitTitle(v.title, SAMPLE).length,
        b: fitBody(v.body, SAMPLE).length,
      }))
      .filter((x) => x.t > 40 || x.b > 90)
      .map((x) => `${x.id} (title ${x.t}, body ${x.b})`);
    expect(over).toEqual([]);
  });

  it('shortens the variable, not the sentence, when a title overflows', () => {
    const tpl = '{name} and {count} more liked your post';
    const out = fitTitle(tpl, { name: 'Bartholomew Fitzgerald', count: '1.2K' });
    expect(out.length).toBeLessThanOrEqual(40);
    // The fixed words survive intact; only the name is squeezed.
    expect(out).toContain('more liked your post');
    expect(out).toContain('1.2K');
  });

  it('contains no emoji anywhere', () => {
    const bad = allVariants
      .filter(({ v }) => EMOJI_RE.test(v.title) || EMOJI_RE.test(v.body))
      .map(({ type, variant }) => `${type}.${variant}`);
    expect(bad).toEqual([]);
  });

  it('contains no Hinglish word from section 8.3', () => {
    const bad = allVariants
      .filter(({ v }) => BANNED_RE.test(v.title) || BANNED_RE.test(v.body))
      .map(({ type, variant, v }) => {
        const m = BANNED_RE.exec(`${v.title} ${v.body}`);
        return `${type}.${variant}: "${m?.[0]}"`;
      });
    expect(bad).toEqual([]);
  });

  it('uses no exclamation marks', () => {
    const bad = allVariants
      .filter(({ v }) => v.title.includes('!') || v.body.includes('!'))
      .map(({ type, variant }) => `${type}.${variant}`);
    expect(bad).toEqual([]);
  });

  it('uses no ALL CAPS words', () => {
    // Two or more capitals in a row, ignoring the product names and acronyms
    // the spec keeps.
    const ALLOWED = /^(AI|ID|OK|IND|AUS|GIF|DM|WN|L)$/;
    const bad: string[] = [];
    for (const { type, variant, v } of allVariants) {
      for (const w of `${v.title} ${v.body}`.match(/\b[A-Z]{2,}\b/g) ?? []) {
        if (!ALLOWED.test(w)) bad.push(`${type}.${variant}: ${w}`);
      }
    }
    expect(bad).toEqual([]);
  });

  it('only uses variables defined in section 9', () => {
    const unknown: string[] = [];
    for (const { type, variant, v } of allVariants) {
      for (const m of `${v.title} ${v.body}`.matchAll(/\{(\w+)\}/g)) {
        if (!KNOWN_VARS.has(m[1])) unknown.push(`${type}.${variant}: {${m[1]}}`);
      }
    }
    expect(unknown).toEqual([]);
  });

  it('keeps a grouped variant wherever exempt pushes are grouped', () => {
    // Section 2.5 names these group_keys; each needs a grouped template or a
    // burst of likes would send one push per like.
    for (const type of ['post_like', 'post_reply', 'post_repost', 'new_follower', 'message', 'topic_opinion']) {
      expect(deck.templates[type], type).toBeTruthy();
      expect(Object.keys(deck.templates[type]), `${type} needs a grouped variant`).toContain('grouped');
    }
  });

  it('gives transactional and in-app types a single variant (no A/B)', () => {
    for (const [type, tpl] of Object.entries(deck.templates)) {
      if (!type.startsWith('tx_') && !type.startsWith('inapp_')) continue;
      expect(Object.keys(tpl), `${type}`).toEqual(['A']);
    }
  });
});

describe('old copy is gone (test 10)', () => {
  /**
   * The spec's first task: delete the v2 copy rather than keep it as a
   * fallback. This walks the backend source looking for the old deck's
   * fingerprints, so a template that is merely unreferenced still fails.
   */
  const SKIP_DIRS = new Set(['node_modules', 'dist', 'build', '.git', 'coverage']);
  // This test file necessarily contains the banned words and the old lines.
  const SELF = path.basename(__filename ?? 'notificationTemplates.test.ts');

  function walk(dir: string, out: string[] = []): string[] {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (entry.isDirectory()) {
        if (!SKIP_DIRS.has(entry.name)) walk(path.join(dir, entry.name), out);
      } else if (/\.(ts|js|json)$/.test(entry.name) && entry.name !== SELF) {
        out.push(path.join(dir, entry.name));
      }
    }
    return out;
  }

  const files = walk(path.join(backendRoot, 'src')).concat(
    fs.existsSync(path.join(backendRoot, 'config')) ? walk(path.join(backendRoot, 'config')) : [],
  );

  /** Verbatim lines from the v2 deck, listed in section 15. */
  const OLD_LINES = [
    'Ghost mode activated',
    'Retirement announce',
    'Muting us?',
    'Silent scroller mode',
    "Where's the content bhai",
  ];

  it('finds no v2 copy line anywhere in backend source or config', () => {
    const hits: string[] = [];
    for (const f of files) {
      const text = fs.readFileSync(f, 'utf8');
      for (const line of OLD_LINES) {
        if (text.includes(line)) hits.push(`${path.relative(backendRoot, f)}: "${line}"`);
      }
    }
    expect(hits).toEqual([]);
  });

  it('finds no emoji in the shipped template deck', () => {
    expect(EMOJI_RE.test(fs.readFileSync(templatesPath, 'utf8'))).toBe(false);
  });
});
