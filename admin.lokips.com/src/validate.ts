import { parseCount } from "@/format";
import { SLOTS } from "@/slots";
import type { Draft, HeroCardInput } from "@/types";

export function normalizeHashtag(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return "";
  const body = trimmed.replace(/^#+/, "").trim();
  if (!body) return "";
  return `#${body}`;
}

export function isHttpUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}

function localToIso(local: string): string | null {
  if (!local.trim()) return null;
  const d = new Date(local);
  if (Number.isNaN(d.getTime())) return null;
  return d.toISOString();
}

export interface Prepared {
  input: HeroCardInput;
  errors: string[];
}

/** Client-side rules that mirror the server. `input` is what POST would send. */
export function prepare(draft: Draft): Prepared {
  const cfg = SLOTS[draft.slot];
  const row = cfg.preview === "row";
  const badge = draft.badge_label.trim();
  const headline = draft.headline.trim();
  const cta = draft.cta_label.trim();
  const hashtag = normalizeHashtag(draft.hashtag);
  const articleUrl = draft.article_url.trim();
  const articleSource = draft.article_source.trim();
  const chips = (row ? [] : draft.chips).map((chip) => chip.trim()).filter(Boolean).slice(0, 8);
  const countRaw = draft.post_count.trim();
  const countOk = /^\d+$/.test(countRaw) && Number.isSafeInteger(Number(countRaw));
  const postCount = countOk ? Number(countRaw) : parseCount(countRaw);
  const expires = localToIso(draft.expires_local);

  const input: HeroCardInput = {
    slot: draft.slot,
    kind: draft.kind,
    badge_label: badge,
    badge_color: draft.badge_color,
    headline,
    hashtag: draft.kind === "topic_broadcast" ? hashtag || null : null,
    article_url: draft.kind === "external_article" ? articleUrl || null : null,
    article_source: draft.kind === "external_article" ? articleSource || null : null,
    chips,
    post_count: postCount,
    cta_label: cta,
    expires_at: expires,
  };

  const errors: string[] = [];

  if (!cfg.kinds.includes(draft.kind)) {
    errors.push("This slot does not allow that card type.");
  }

  if (!badge) errors.push("Badge label is required.");
  else if (badge.length > 32 || draft.badge_label.length > 32) {
    errors.push("Badge label must be 32 characters or fewer.");
  }

  if (!headline) errors.push("Headline is required.");
  else if (headline.length > 160 || draft.headline.length > 160) {
    errors.push("Headline must be 160 characters or fewer.");
  }

  if (!cta) errors.push("Button label is required.");
  else if (cta.length > 20 || draft.cta_label.length > 20) {
    errors.push("Button label must be 20 characters or fewer.");
  }

  if (draft.kind === "topic_broadcast") {
    if (!input.hashtag) errors.push("Hashtag is required.");
  }

  if (draft.kind === "external_article") {
    if (!articleUrl) errors.push("Article URL is required.");
    else if (!isHttpUrl(articleUrl)) errors.push("Article URL must be a normal web link.");
    if (!articleSource) errors.push("Article source is required.");
  }

  if (chips.length > 4) errors.push("Use 4 chips or fewer.");
  chips.forEach((chip, index) => {
    if (chip.length > 24) errors.push(`Chip ${index + 1} must be 24 characters or fewer.`);
  });

  if (!countOk) errors.push("Post count must be a whole number, 0 or more.");

  if (draft.expires_local.trim()) {
    if (!expires) errors.push("Expiry is not a valid date.");
    else if (new Date(expires).getTime() <= Date.now()) errors.push("Expiry must be in the future.");
  }

  return { input, errors };
}
