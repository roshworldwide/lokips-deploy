// Server-rendered social metadata for /@username profile links.
//
// Why this exists: Corporate View is a client-rendered React app, so a link
// unfurler (WhatsApp, Slack, LinkedIn, X, iMessage, Discord) that fetches
// https://corporateview.lokips.com/@someone only ever sees the empty shell in
// index.html — it does not run JS, so it would show the generic site card for
// every person. This function sits in front of the /@username routes (see
// vercel.json), fetches the same public Lokips endpoints the client uses, and
// re-emits the <head> social tags with that person's real name and role
// before handing the identical shell to the browser. The React app then boots
// exactly as it would have.
//
// The share image itself is always the static Lokips card at /og-image.png —
// no per-person image generation.
import type { VercelRequest, VercelResponse } from "@vercel/node";

const API_BASE = (process.env.VITE_API_URL || "https://api.lokips.com/api/v1").replace(/\/+$/, "");
const TIMEOUT_MS = 3_500;
const SITE_NAME = "Corporate View · Lokips";
const DEFAULT_TITLE = "Corporate View – Modern Professional Profile by Lokips";
const DEFAULT_DESC =
  "Stop sending boring PDF resumes. Corporate View lets you share a clean, visual professional profile that recruiters and companies can understand instantly.";
const IMAGE_ALT = "The Lokips mark above the corporateview.lokips wordmark";

/** Escapes a value for use inside a double-quoted HTML attribute. */
function attr(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/** Collapses whitespace and cuts to a length link unfurlers actually show. */
function clamp(text: string, max: number): string {
  const flat = text.replace(/\s+/g, " ").trim();
  if (flat.length <= max) return flat;
  return `${flat.slice(0, max - 1).trimEnd()}…`;
}

async function getJson(url: string): Promise<any | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      headers: { accept: "application/json" },
      signal: controller.signal,
    });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

interface SocialTags {
  title: string;
  description: string;
  url: string;
  image: string;
  type: "website" | "profile";
  username: string | null;
}

/**
 * Drops the shell's own <title> and social tags, then writes ours in their
 * place. Removing first matters: two og:title tags is undefined behaviour
 * across unfurlers, and several of them read the FIRST one they hit.
 */
function injectTags(html: string, tags: SocialTags): string {
  const stripped = html
    .replace(/<title>[\s\S]*?<\/title>/i, "")
    .replace(/<meta\s+property=["']og:[^"']*["'][^>]*>/gi, "")
    .replace(/<meta\s+property=["']profile:[^"']*["'][^>]*>/gi, "")
    .replace(/<meta\s+name=["']twitter:[^"']*["'][^>]*>/gi, "")
    .replace(/<meta\s+name=["']description["'][^>]*>/gi, "")
    .replace(/<link\s+rel=["']canonical["'][^>]*>/gi, "");

  const block = [
    `<title>${attr(tags.title)}</title>`,
    `<meta name="description" content="${attr(tags.description)}" />`,
    `<link rel="canonical" href="${attr(tags.url)}" />`,
    `<meta property="og:type" content="${tags.type}" />`,
    `<meta property="og:site_name" content="${attr(SITE_NAME)}" />`,
    `<meta property="og:title" content="${attr(tags.title)}" />`,
    `<meta property="og:description" content="${attr(tags.description)}" />`,
    `<meta property="og:url" content="${attr(tags.url)}" />`,
    `<meta property="og:image" content="${attr(tags.image)}" />`,
    `<meta property="og:image:secure_url" content="${attr(tags.image)}" />`,
    `<meta property="og:image:type" content="image/png" />`,
    `<meta property="og:image:width" content="1200" />`,
    `<meta property="og:image:height" content="630" />`,
    `<meta property="og:image:alt" content="${attr(IMAGE_ALT)}" />`,
    `<meta property="og:locale" content="en_US" />`,
    tags.username ? `<meta property="profile:username" content="${attr(tags.username)}" />` : "",
    `<meta name="twitter:card" content="summary_large_image" />`,
    `<meta name="twitter:title" content="${attr(tags.title)}" />`,
    `<meta name="twitter:description" content="${attr(tags.description)}" />`,
    `<meta name="twitter:image" content="${attr(tags.image)}" />`,
    `<meta name="twitter:image:alt" content="${attr(IMAGE_ALT)}" />`,
  ]
    .filter(Boolean)
    .join("\n");

  if (/<\/head>/i.test(stripped)) return stripped.replace(/<\/head>/i, `${block}\n</head>`);
  return `${block}\n${stripped}`;
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  const rawUsername = Array.isArray(req.query.username) ? req.query.username[0] : req.query.username;
  const username = String(rawUsername || "").replace(/^@/, "").trim();

  const forwardedHost = req.headers["x-forwarded-host"];
  const host = (Array.isArray(forwardedHost) ? forwardedHost[0] : forwardedHost) || req.headers.host || "corporateview.lokips.com";
  const proto = host.startsWith("localhost") || host.startsWith("127.0.0.1") ? "http" : "https";
  const origin = `${proto}://${host}`;

  // The shell is the deployed static index.html. Fetching it over the CDN
  // (rather than reading from disk) keeps this function agnostic of where the
  // build output lands, and index.html is never rewritten to here itself.
  const shellRes = await fetch(`${origin}/index.html`).catch(() => null);
  if (!shellRes || !shellRes.ok) {
    res.status(502).send("Unable to load the app shell.");
    return;
  }
  const shell = await shellRes.text();

  const tags: SocialTags = {
    title: DEFAULT_TITLE,
    description: DEFAULT_DESC,
    url: username ? `${origin}/@${encodeURIComponent(username)}` : `${origin}/`,
    image: `${origin}/og-image.png`,
    // Stays "website" until a real person actually resolves below — a card
    // typed as a profile with the generic site title describes nobody.
    type: "website",
    username: null,
  };

  if (username) {
    const [userRes, proRes] = await Promise.all([
      getJson(`${API_BASE}/users/${encodeURIComponent(username)}`),
      getJson(`${API_BASE}/professional/${encodeURIComponent(username)}`),
    ]);

    const user = userRes?.user;
    const pro = proRes?.data ?? {};

    // A missing, locked or blocked profile falls through to the default card —
    // the page must not advertise a name for something it won't render.
    if (user && !user.hasBlockedYou && !user.isLocked) {
      const name: string = user.name || `@${user.username || username}`;
      const role: string = pro.currentRole || user.currentRole || "";
      const company: string = pro.currentCompany || user.professionalCompany || "";
      const location: string = user.location || [user.city, user.country].filter(Boolean).join(", ");

      const headline = role && company ? `${role} at ${company}` : role || company || "";
      tags.title = clamp(headline ? `${name} — ${headline} · Corporate View` : `${name} (@${user.username || username}) · Corporate View`, 90);

      const about: string = pro.summary || user.bio || "";
      tags.description = clamp(
        about ||
          [
            headline ? `${name} — ${headline}.` : `${name}'s professional profile.`,
            location ? `Based in ${location}.` : "",
            "Experience, education, certifications, skills and projects on Corporate View.",
          ]
            .filter(Boolean)
            .join(" "),
        200,
      );

      tags.type = "profile";
      tags.username = user.username || username;
      tags.url = `${origin}/@${encodeURIComponent(tags.username as string)}`;
    }
  }

  res.setHeader("Content-Type", "text/html; charset=utf-8");
  // Unfurlers hammer the same link; let the CDN absorb that without pinning a
  // stale card for long once someone edits their profile.
  res.setHeader("Cache-Control", "public, s-maxage=300, stale-while-revalidate=86400");
  res.status(200).send(injectTags(shell, tags));
}
