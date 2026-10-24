/**
 * Copy checks — section 7.2. A port of `lokips-admin/src/lib/copy-rules.ts`.
 *
 * "Never trust the browser." Every save of a template, campaign or automation
 * message runs these, and the message a failure returns is worded **exactly**
 * as the frontend words it — because the frontend shows the server's `message`
 * verbatim, so a different wording here means the same mistake reads
 * differently depending on which side caught it.
 *
 * Kept as a port rather than a shared package because this is a monorepo of
 * four independent codebases with no shared build, and the two sides are
 * pinned together by `test/admin-copy-rules.test.ts`, which reads the
 * frontend's file and checks the strings still match.
 *
 * The server is stricter than the browser in exactly one place, and
 * deliberately: emoji. `\p{Extended_Pictographic}` misses flags (pairs of
 * regional indicators) and keycap sequences (`1️⃣`), which Notifications v3
 * test 9 rejects. The browser letting one through and the server refusing it
 * is the right way round.
 */

/** What the browser tests. */
const PICTOGRAPHIC = /\p{Extended_Pictographic}/u;
/** A flag: two regional indicator letters. Not pictographic on its own. */
const REGIONAL_INDICATOR = /[\u{1F1E6}-\u{1F1FF}]/u;
/** A keycap sequence, e.g. `1️⃣` — digit + VS16 + U+20E3. */
const KEYCAP = /[0-9#*]️?⃣/u;

export interface CopyRules {
  titleMax: number;
  bodyMax: number;
  bannedWords: string[];
  noEmoji: boolean;
  noExclamation: boolean;
}

export interface FieldIssue {
  field: 'title' | 'body';
  message: string;
}

export function hasEmoji(text: string): boolean {
  return PICTOGRAPHIC.test(text) || REGIONAL_INDICATOR.test(text) || KEYCAP.test(text);
}

/**
 * True when `phrase` appears in `text` as whole words, ignoring case.
 *
 * The boundary is "not a letter or a number" rather than `\b`, which is what
 * makes the spec's own example work: "na" is banned, but "name" is fine,
 * and `\bna\b` would already do that — the real reason is Unicode. `\b` is
 * ASCII-only in JavaScript, so a banned word next to a Devanagari character
 * would not match a `\b` boundary at all.
 */
export function containsPhrase(text: string, phrase: string): boolean {
  const escaped = phrase
    .trim()
    .replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    // "act now" must still match "act  now" and "act\nnow".
    .replace(/\s+/g, '\\s+');
  if (!escaped) return false;
  return new RegExp(`(^|[^\\p{L}\\p{N}])${escaped}($|[^\\p{L}\\p{N}])`, 'iu').test(text);
}

function scan(
  field: 'title' | 'body',
  text: string,
  max: number,
  rules: CopyRules,
  variables: string[],
  issues: FieldIssue[],
): void {
  if (text.length > max) {
    issues.push({ field, message: `Keep this to ${max} characters.` });
  }
  if (rules.noExclamation && text.includes('!')) {
    issues.push({ field, message: 'Remove the exclamation mark.' });
  }
  if (rules.noEmoji && hasEmoji(text)) {
    issues.push({ field, message: 'Remove emoji.' });
  }
  for (const word of rules.bannedWords) {
    if (word && containsPhrase(text, word)) {
      issues.push({ field, message: `Remove the banned phrase "${word}".` });
    }
  }
  const unknown = [...text.matchAll(/\{([^{}]*)\}/g)]
    .map((match) => match[1])
    .filter((name) => !variables.includes(name));
  if (unknown.length) {
    issues.push({
      field,
      message: variables.length
        ? `Use only these variables: ${variables.map((name) => `{${name}}`).join(', ')}.`
        : `Remove {${unknown[0]}}. This message can't use variables.`,
    });
  }
}

export function checkCopy(
  title: string,
  body: string,
  rules: CopyRules,
  variables: string[] = [],
): FieldIssue[] {
  const issues: FieldIssue[] = [];
  scan('title', title, rules.titleMax, rules, variables, issues);
  scan('body', body, rules.bodyMax, rules, variables, issues);
  return issues;
}

/** The first problem, or null. Section 7.2: a 422 carries one message. */
export function firstCopyProblem(
  title: string,
  body: string,
  rules: CopyRules,
  variables: string[] = [],
): string | null {
  return checkCopy(title, body, rules, variables)[0]?.message ?? null;
}

/**
 * Notifications v3 section 8.3, plus the three the admin spec adds
 * ("guaranteed", "act now", "free money").
 *
 * This is the SEED for `notification_rules.banned_words`, not the live list —
 * the live list is the column, which an admin can edit. Changing this array
 * after the migration has run changes nothing.
 */
export const SEED_BANNED_WORDS: readonly string[] = [
  'bhai', 'yaar', 'kya', 'hai', 'hain', 'kar', 'karo', 'nahi', 'nahin', 'toh',
  'abhi', 'chal', 'dekh', 'scene', 'wapas', 'aaja', 'kuch', 'bol', 'tera',
  'mera', 'din', 'logon', 'sab', 'bhool', 'ji', 'na', 'bas', 'accha', 'achha',
  'matlab', 'chalo', 'arre', 'arey', 'bro',
  'guaranteed', 'act now', 'free money',
];
