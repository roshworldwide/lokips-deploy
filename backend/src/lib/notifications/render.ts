import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * Template rendering - sections 9 and 10 of "Lokips - Notifications v3".
 *
 * Every notification's words come from `config/notification_templates.json`.
 * Nothing in the codebase builds a title or body by hand: that is how v2 ended
 * up with Hinglish roast copy scattered across five files with no way to audit
 * it.
 *
 * The part worth reading is `fitTitle`. The spec's own templates overflow 40
 * characters once a long name and a big count are substituted - for example
 * "{name} and {count} more liked your post" with a 13-character name lands at
 * 42. Section 9 answers this precisely: shorten `{name}`, then `{topic}` and
 * `{event}`, and never the fixed words. So the limit is enforced by squeezing
 * the variables, not by rewriting the sentence.
 */

const here = path.dirname(fileURLToPath(import.meta.url));

export const TITLE_MAX = 40;
export const BODY_MAX = 90;

export interface Variant {
  title: string;
  body: string;
}
export type TemplateKey = 'A' | 'B' | 'grouped';

interface Deck {
  version: number;
  language: string;
  templates: Record<string, Partial<Record<TemplateKey, Variant>>>;
}

let deck: Deck | null = null;

/** Candidate locations, so tests and a built `dist/` both resolve the deck. */
function deckPath(): string {
  const candidates = [
    path.resolve(here, '../../../config/notification_templates.json'),
    path.resolve(here, '../../config/notification_templates.json'),
    path.resolve(process.cwd(), 'config/notification_templates.json'),
  ];
  for (const c of candidates) if (fs.existsSync(c)) return c;
  throw new Error('notification_templates.json not found');
}

export function loadDeck(): Deck {
  if (!deck) deck = JSON.parse(fs.readFileSync(deckPath(), 'utf8')) as Deck;
  return deck;
}

/** Test seam: re-read the deck from disk. */
export function __reloadDeck(): void {
  deck = null;
}

// ─── Value formatting (section 9) ────────────────────────────────────────────

const ell = (s: string, max: number) => (s.length <= max ? s : `${s.slice(0, Math.max(0, max - 1))}…`);

/** Display first name; `@handle` when empty. Truncated to 16. */
export function formatName(name: string | null | undefined, handle?: string | null): string {
  const first = (name ?? '').trim().split(/\s+/)[0] ?? '';
  const chosen = first || (handle ? `@${handle}` : 'Someone');
  return ell(chosen, 16);
}

/** 1-999 as is; 1,000+ as 1.2K; 1,000,000+ as 1.2M. */
export function formatCount(n: number): string {
  if (!Number.isFinite(n)) return '0';
  if (n < 1000) return String(Math.max(0, Math.trunc(n)));
  if (n < 1_000_000) return `${trim1(n / 1000)}K`;
  return `${trim1(n / 1_000_000)}M`;
}
function trim1(v: number): string {
  const s = v.toFixed(1);
  return s.endsWith('.0') ? s.slice(0, -2) : s;
}

/** Topic names keep their `L.` prefix. Truncated to 24. */
export const formatTopic = (t: string) => ell(t, 24);
export const formatEvent = (e: string) => ell(e, 24);
export const formatTool = (t: string) => ell(t, 20);

/**
 * Snippets are plain text: no line breaks, no links, no runs of spaces.
 *
 * Links are stripped rather than shortened because a push preview is not
 * clickable text, and a half-rendered URL is noise in a 90-character body.
 */
export function cleanSnippet(text: string): string {
  return (text ?? '')
    .replace(/https?:\/\/\S+/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

// ─── Rendering ───────────────────────────────────────────────────────────────

const VAR_RE = /\{(\w+)\}/g;

function substitute(tpl: string, vars: Record<string, string>): string {
  return tpl.replace(VAR_RE, (_, k: string) => vars[k] ?? '');
}

/**
 * Fit a title into 40 characters by shortening its variables, in the order
 * section 9 gives: `{name}` first, then `{topic}` and `{event}`. The fixed
 * words are never touched - they are the part that carries the meaning.
 */
export function fitTitle(tpl: string, vars: Record<string, string>): string {
  let out = substitute(tpl, vars);
  if (out.length <= TITLE_MAX) return out;

  const shrinkable = ['name', 'topic', 'event', 'tool'] as const;
  const working = { ...vars };
  for (const key of shrinkable) {
    if (!working[key] || !tpl.includes(`{${key}}`)) continue;
    // Shave this variable down a character at a time until the whole title
    // fits or the value is too short to be worth keeping.
    while (out.length > TITLE_MAX && working[key].replace(/…$/, '').length > 3) {
      const bare = working[key].replace(/…$/, '');
      working[key] = `${bare.slice(0, bare.length - 1)}…`;
      out = substitute(tpl, working);
    }
    if (out.length <= TITLE_MAX) return out;
  }
  // Nothing left to shrink: hard-truncate rather than ship an over-long title
  // that the OS would clip at an arbitrary point anyway.
  return ell(out, TITLE_MAX);
}

/**
 * Fit a body into 90 characters. Snippets absorb the overflow, because a
 * snippet is a preview by nature and the sentence around it is not.
 */
export function fitBody(tpl: string, vars: Record<string, string>): string {
  let out = substitute(tpl, vars);
  if (out.length <= BODY_MAX) return out;

  const snippetKeys = Object.keys(vars).filter((k) => k.endsWith('snippet') || k === 'message_preview');
  const working = { ...vars };
  for (const key of snippetKeys) {
    if (!tpl.includes(`{${key}}`)) continue;
    const overflow = out.length - BODY_MAX;
    const bare = working[key].replace(/…$/, '');
    working[key] = ell(bare, Math.max(1, bare.length - overflow));
    out = substitute(tpl, working);
    if (out.length <= BODY_MAX) return out;
  }
  return ell(out, BODY_MAX);
}

export interface Rendered {
  title: string;
  body: string;
  variant: TemplateKey;
}

/**
 * Render one notification. Returns `null` when the type has no template, which
 * the engine treats as "do not send" - a notification with no words is a bug,
 * not something to paper over with a default string.
 */
export function render(
  type: string,
  variant: TemplateKey,
  vars: Record<string, string> = {},
): Rendered | null {
  const tpl = loadDeck().templates[type];
  if (!tpl) return null;
  // Fall back to A rather than failing: a type with no B simply has no test,
  // and a grouped update on a type with no grouped variant is still better
  // sent as its single form than dropped.
  const chosen = tpl[variant] ?? tpl.A;
  if (!chosen) return null;
  return {
    title: fitTitle(chosen.title, vars),
    body: fitBody(chosen.body, vars),
    variant: tpl[variant] ? variant : 'A',
  };
}

/**
 * `render()` that always returns something usable.
 *
 * Call sites that build a push payload need a title and a body, not a
 * nullable. A missing template is a bug worth seeing in the logs, but it must
 * not throw inside a fire-and-forget push path and take the request with it.
 */
export function renderOrEmpty(
  type: string,
  variant: TemplateKey = 'A',
  vars: Record<string, string> = {},
): { title: string; body: string } {
  const r = render(type, variant, vars);
  if (!r) {
    console.warn(`[notifications] no template for "${type}" (${variant})`);
    return { title: '', body: '' };
  }
  return { title: r.title, body: r.body };
}

/** Every type the deck defines - used by the engine and by tests. */
export function templateTypes(): string[] {
  return Object.keys(loadDeck().templates);
}
