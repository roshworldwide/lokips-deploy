// Logo resolution for Corporate View — "real logos where they exist, initial
// tile otherwise".
//
// Skills / tech  -> Simple Icons CDN, Devicon CDN fallback (free, hotlink-safe).
// Organisations  -> Google favicon by real domain, then Wikipedia page image
//                   (in orgLogoUrl / loadBestOrgImage).
//
// Everything here resolves to a real source; nothing is fabricated. Any name
// that can't be resolved returns null so callers render the neutral
// initial-letter tile that was already in place.

import { knownOrgDomain } from "./companyData.ts";
import { ICON_DIRECTORY } from "./iconDirectory.ts";

// ---------------------------------------------------------------------------
// Skills / technologies
// ---------------------------------------------------------------------------

// Full icon directory (3,600+ entries, generated): Simple Icons (CC0) +
// Devicon (MIT) + Microsoft Office (public domain). Keys are normalized skill
// strings; any real skill name resolves to the correct icon URL.
//
// Alias map: common skill phrasings whose normalized form doesn't match a
// Simple Icons slug, plus "WXT AI". Keys are normalized lowercase strings.
const SKILL_ALIASES: Record<string, string> = {
  wxtai: "wxt",
  microsoft365: "microsoft365",
  ms365: "microsoft365",
  azure: "microsoftazure",
  msazure: "microsoftazure",
  aws: "amazonwebservices",
  amazonaws: "amazonwebservices",
  awscloud: "amazonwebservices",
  gcp: "googlecloud",
  gcloud: "googlecloud",
  cpp: "cplusplus",
  csharp: "csharp",
  dotnetcore: "dotnet",
  nextjs: "nextdotjs",
  reactnative: "react",
  vuejs: "vuedotjs",
  sql: "mysql",
  postgres: "postgresql",
  js: "javascript",
  ts: "typescript",
  tailwind: "tailwindcss",
  powerbi: "powerbi",
  ml: "tensorflow",
  machinelearning: "tensorflow",
  githubactions: "githubactions",
  agile: "jira",
  scrum: "jira",
  office: "microsoftoffice",
};

// Stripping punctuation for normalization means "C", "C++" and "C#" would
// otherwise all collapse to the same "c" key and silently render the C
// language's logo for C++/C# skills too. Spell the symbol out to a distinct
// word first so each keeps (or safely loses, rather than steals another
// language's) its own icon.
const SYMBOL_WORDS: [RegExp, string][] = [
  [/c\+\+/g, "cplusplus"],
  [/c#/g, "csharp"],
  [/f#/g, "fsharp"],
];

function norm(name: string): string {
  let s = name.trim().toLowerCase();
  for (const [pattern, word] of SYMBOL_WORDS) s = s.replace(pattern, word);
  return s.replace(/[^a-z0-9]/g, "");
}

/** Real brand/logo URL for a skill/tech name, or null when unknown. */
export function resolveSkillLogo(name: string): string | null {
  const key = norm(name);
  if (!key) return null;
  return ICON_DIRECTORY[key] ?? ICON_DIRECTORY[SKILL_ALIASES[key]] ?? null;
}

// ---------------------------------------------------------------------------
// Organisations (companies / universities / issuers)
// ---------------------------------------------------------------------------

const WIKI_SUMMARY_BASE = "https://en.wikipedia.org/api/rest_v1/page/summary/";

let wikiCache = new Map<string, string | null>();

async function wikiThumbnail(name: string): Promise<string | null> {
  const key = name.trim().toLowerCase();
  if (wikiCache.has(key)) return wikiCache.get(key) ?? null;
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 6000);
    const res = await fetch(`${WIKI_SUMMARY_BASE}${encodeURIComponent(name)}`, { signal: ctrl.signal });
    clearTimeout(timer);
    if (res.ok) {
      const data = await res.json();
      const thumb = data?.thumbnail?.source ?? null;
      if (data?.type !== "disambiguation") wikiCache.set(key, thumb);
      return thumb;
    }
  } catch {
    /* ignore */
  }
  wikiCache.set(key, null);
  return null;
}

/**
 * Returns the first image URL that actually loaded, inside candidates in
 * priority order. Convenience used by callers that want a single <img>.
 */
export async function loadBestOrgImage(
  name: string,
): Promise<string | null> {
  const candidates: string[] = [];
  // Curated domains only — a guessed "{slug}.com" is as likely to return an
  // unrelated site's real favicon as the right one. See companyLogoCandidates
  // below for the full reasoning.
  const domain = knownOrgDomain(name);
  if (domain) candidates.push(`https://www.google.com/s2/favicons?domain=${domain}&sz=128`);
  const thumb = await wikiThumbnail(name);
  if (thumb) candidates.push(thumb);

  for (let i = 0; i < candidates.length; i++) {
    const url = candidates[i];
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 5000);
      const res = await fetch(url, { signal: ctrl.signal, headers: { accept: "image/*" } });
      clearTimeout(timer);
      if (res.ok) {
        const blob = await res.blob();
        if (blob && blob.size > 200 && blob.type.startsWith("image/")) return url;
      }
    } catch {
      /* try next candidate */
    }
  }
  return null;
}

/**
 * Logo sources for a company name, most-trustworthy first — and empty when we
 * cannot confirm the company, which is the point. A caller that exhausts this
 * list renders the company's initial instead.
 *
 * There is exactly one source: Google's favicon service keyed on a CURATED
 * domain (knownOrgDomain). Domain lookup is deterministic given a correct
 * domain, which is what makes it safe.
 *
 * Two tempting sources are deliberately excluded, both of which return a
 * real-looking logo for the wrong company:
 *   - A name-search logo CDN (logo.dev and friends) fuzzy-matches free text
 *     against a brand database and answers with whatever is closest, so an
 *     arbitrary name resolves to a similarly-named different company. Its
 *     default for an unknown name is a generic monogram at 200 OK, so an
 *     onError fallback never fires and it renders as a confirmed match.
 *   - A guessed "{slug}.com" domain, which for an arbitrary company name is as
 *     likely to hit an unrelated site's favicon as the right one.
 */
export function companyLogoCandidates(companyName: string, px: number): string[] {
  const domain = knownOrgDomain(companyName);
  if (!domain || !companyName.trim()) return [];
  return [`https://www.google.com/s2/favicons?domain=${domain}&sz=${Math.min(Math.max(Math.round(px), 16), 256)}`];
}
