/**
 * Lokips Admin API — input validation for hero cards.
 *
 * Mirrors the CHECK constraints in migrations.sql so bad input is rejected
 * with a clear 400 message before it ever reaches Postgres.
 */

const SLOTS = [
  "trending_hero",
  "news_hero_1",
  "news_hero_2",
  "news_feature_1",
  "news_feature_2",
  "news_feature_3",
];

// Which kinds each slot accepts
const SLOT_KINDS = {
  trending_hero:  ["topic_broadcast"],
  news_hero_1:    ["topic_broadcast"],
  news_hero_2:    ["topic_broadcast", "external_article"],
  news_feature_1: ["external_article"],
  news_feature_2: ["external_article"],
  news_feature_3: ["external_article"],
};

const BADGE_COLORS = ["blue", "dark", "red"];

const LIMITS = {
  badge_label: 32,
  headline: 160,
  hashtag: 64,
  article_source: 48,
  article_url: 2048,
  cta_label: 20,
  chip: 24,
  chips_max: 4,
};

function isSafeHttpUrl(value) {
  // Only http/https — blocks javascript:, data:, file: etc.
  // This URL opens when a user taps the card, so this check matters.
  try {
    const u = new URL(value);
    return u.protocol === "https:" || u.protocol === "http:";
  } catch {
    return false;
  }
}

function str(v) {
  return typeof v === "string" ? v.trim() : "";
}

/**
 * Returns { ok: true, card } with a cleaned card object,
 * or { ok: false, errors: [...] }.
 */
function validateHeroCard(body) {
  const errors = [];
  const b = body || {};

  const slot = str(b.slot);
  const kind = str(b.kind);
  const badge_label = str(b.badge_label);
  const badge_color = str(b.badge_color) || "blue";
  const headline = str(b.headline);
  const cta_label = str(b.cta_label);
  let hashtag = str(b.hashtag) || null;
  const article_url = str(b.article_url) || null;
  const article_source = str(b.article_source) || null;

  // --- slot + kind ---
  if (!SLOTS.includes(slot)) errors.push(`slot must be one of: ${SLOTS.join(", ")}`);
  if (slot && SLOT_KINDS[slot] && !SLOT_KINDS[slot].includes(kind)) {
    errors.push(`slot ${slot} accepts kind: ${SLOT_KINDS[slot].join(" or ")}`);
  }

  // --- required text ---
  if (!badge_label) errors.push("badge_label is required");
  if (!headline) errors.push("headline is required");
  if (!cta_label) errors.push("cta_label is required");
  if (!BADGE_COLORS.includes(badge_color)) errors.push(`badge_color must be one of: ${BADGE_COLORS.join(", ")}`);

  // --- lengths ---
  if (badge_label.length > LIMITS.badge_label) errors.push(`badge_label max ${LIMITS.badge_label} chars`);
  if (headline.length > LIMITS.headline) errors.push(`headline max ${LIMITS.headline} chars`);
  if (cta_label.length > LIMITS.cta_label) errors.push(`cta_label max ${LIMITS.cta_label} chars`);

  // --- kind-specific ---
  if (kind === "topic_broadcast") {
    if (!hashtag) errors.push("hashtag is required for topic_broadcast");
    if (hashtag && !hashtag.startsWith("#")) hashtag = "#" + hashtag;
    if (hashtag && hashtag.length > LIMITS.hashtag) errors.push(`hashtag max ${LIMITS.hashtag} chars`);
  }
  if (kind === "external_article") {
    if (!article_url) errors.push("article_url is required for external_article");
    else if (!isSafeHttpUrl(article_url)) errors.push("article_url must start with https:// or http://");
    else if (article_url.length > LIMITS.article_url) errors.push("article_url too long");
    if (!article_source) errors.push("article_source is required for external_article");
    else if (article_source.length > LIMITS.article_source) errors.push(`article_source max ${LIMITS.article_source} chars`);
  }

  // --- chips ---
  let chips = Array.isArray(b.chips) ? b.chips : [];
  chips = chips.map(str).filter(Boolean);
  if (chips.length > LIMITS.chips_max) errors.push(`max ${LIMITS.chips_max} chips`);
  if (chips.some((c) => c.length > LIMITS.chip)) errors.push(`each chip max ${LIMITS.chip} chars`);

  // --- post_count ---
  const post_count = Number.isFinite(Number(b.post_count)) ? Math.max(0, Math.floor(Number(b.post_count))) : 0;

  // --- expires_at ---
  let expires_at = null;
  if (b.expires_at) {
    const d = new Date(b.expires_at);
    if (isNaN(d.getTime())) errors.push("expires_at is not a valid date");
    else if (d.getTime() <= Date.now()) errors.push("expires_at must be in the future");
    else expires_at = d.toISOString();
  }

  if (errors.length) return { ok: false, errors };

  return {
    ok: true,
    card: {
      slot, kind, badge_label, badge_color, headline,
      hashtag: kind === "topic_broadcast" ? hashtag : null,
      article_url: kind === "external_article" ? article_url : null,
      article_source: kind === "external_article" ? article_source : null,
      chips, post_count, cta_label, expires_at,
    },
  };
}

module.exports = { validateHeroCard, SLOTS };
