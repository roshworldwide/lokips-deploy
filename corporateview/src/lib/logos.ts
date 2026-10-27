// Logo resolution for Corporate View — "real logos where they exist, initial
// tile otherwise".
//
// Skills / tech  -> Simple Icons CDN, Devicon CDN fallback (free, hotlink-safe).
// Organisations  -> Clearbit brand logo by real domain, then Wikipedia page
//                   image, then Google favicon (in orgLogoUrl).
//
// Everything here resolves to a real source; nothing is fabricated. Any name
// that can't be resolved returns null so callers render the neutral
// initial-letter tile that was already in place.

import { orgDomain } from "./companyData";
import { ICON_DIRECTORY } from "./iconDirectory";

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
  cpp: "amplifier",
  cplusplus: "amp",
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

function norm(name: string): string {
  return name.trim().toLowerCase().replace(/[^a-z0-9]/g, "");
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
  const domain = orgDomain(name);
  if (domain) candidates.push(`https://logo.clearbit.com/${domain}`);
  const thumb = await wikiThumbnail(name);
  if (thumb) candidates.push(thumb);
  if (domain) candidates.push(`https://www.google.com/s2/favicons?domain=${domain}&sz=128`);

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