/**
 * Presentation helpers for the Opinions section.
 *
 * Ported from the product prototype (`src/lib/opinions/data.ts` in the
 * grok-workspace spec) so the shipped UI reads the way the design does. Kept in
 * one module because `TopicCard`, `OpinionCard`, `Opinions` and `TopicDetail`
 * all need the same labels — a topic that says "3 opinions" on the feed and
 * "3 Opinions" on a profile is the drift this file exists to prevent.
 *
 * Counts here are plain locale numbers (`1,240`), not the `1.2K` abbreviation
 * used elsewhere in the app. That is the prototype's choice and it is the right
 * one for this surface: opinion counts are small and exact numbers read as
 * honest, where a rounded one reads as marketing.
 */

const AVATAR_PALETTE = [
  '#1D9BF0',
  '#F91880',
  '#00BA7C',
  '#FFD400',
  '#7856FF',
  '#FF7A00',
  '#F4212E',
] as const;

/**
 * A stable colour (or gradient) for an opinion's avatar, derived from its
 * Opinion ID via FNV-1a.
 *
 * Deterministic on purpose: the same author gets the same mark in every thread,
 * which is exactly as much as the pseudonym already tells you and no more. Do
 * **not** seed this with anything account-derived — a colour computed from a
 * user id would leak the mapping this whole feature protects.
 */
export function avatarBackground(seed: string): string {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  h >>>= 0;
  const at = (shift: number) => AVATAR_PALETTE[(h >>> shift) % AVATAR_PALETTE.length];
  const a = at(0);
  let b = at(3);
  if (b === a) b = AVATAR_PALETTE[(AVATAR_PALETTE.indexOf(a) + 1) % AVATAR_PALETTE.length];
  let c = at(6);
  if (c === a || c === b) c = AVATAR_PALETTE[(AVATAR_PALETTE.indexOf(b) + 2) % AVATAR_PALETTE.length];
  const mode = h % 3;
  if (mode === 0) return a;
  if (mode === 1) return `linear-gradient(45deg, ${a}, ${b})`;
  return `linear-gradient(45deg, ${a}, ${b}, ${c})`;
}

export function formatCount(n: number): string {
  return n.toLocaleString('en-US');
}

/**
 * Topic names are `L.` + an alphanumeric slug — `L.diwali2026`. The create form
 * enforces it; this regex is the single definition of the rule.
 */
export const TOPIC_SLUG_RE = /^[a-zA-Z0-9]{1,50}$/;

/**
 * What to print for a topic.
 *
 * Titles created before the `L.` convention are free-form sentences, and
 * `L.What do you think about X?` would be nonsense — so the prefix is added
 * only to titles that are actually slugs. Old topics keep reading as they were
 * written.
 */
export function topicDisplayName(title: string): string {
  const t = title.trim();
  if (/^L\./i.test(t)) return t;
  return TOPIC_SLUG_RE.test(t) ? `L.${t}` : t;
}

/** The letter shown in a topic's square mark, ignoring the `L.` prefix. */
export function topicLetter(name: string): string {
  const rest = name.trim().replace(/^L\./i, '');
  return (rest[0] ?? 'L').toUpperCase();
}

export function formatAgo(ts: number, now = Date.now()): string {
  const delta = Math.max(0, now - ts);
  const min = Math.floor(delta / 60_000);
  if (min < 1) return 'Just now';
  if (min < 60) return min === 1 ? '1 minute ago' : `${min} minutes ago`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return hr === 1 ? '1 hour ago' : `${hr} hours ago`;
  const day = Math.floor(hr / 24);
  if (day < 7) return day === 1 ? '1 day ago' : `${day} days ago`;
  const week = Math.floor(day / 7);
  if (week < 5) return week === 1 ? '1 week ago' : `${week} weeks ago`;
  const month = Math.floor(day / 30);
  return month <= 1 ? '1 month ago' : `${month} months ago`;
}

export function topicCreatedLabel(ts: number, now = Date.now()): string {
  return `Created ${formatAgo(ts, now)}`;
}
