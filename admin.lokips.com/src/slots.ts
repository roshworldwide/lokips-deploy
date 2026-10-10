import type { BadgeColor, Draft, HeroCardInput, Kind, Slot } from "@/types";

export interface SlotConfig {
  id: Slot;
  label: string;
  short: string;
  hint: string;
  kinds: readonly Kind[];
  preview: "hero" | "row";
  defaultBadge: string;
  defaultColor: BadgeColor;
  defaultCta: string;
}

export const SLOTS: Record<Slot, SlotConfig> = {
  trending_hero: {
    id: "trending_hero",
    label: "Trending Hero",
    short: "Trending Hero",
    hint: "The large card at the top of Trending. Topic only — a tap opens that hashtag on Lokips.",
    kinds: ["topic_broadcast"],
    preview: "hero",
    defaultBadge: "Live",
    defaultColor: "blue",
    defaultCta: "View →",
  },
  news_hero_1: {
    id: "news_hero_1",
    label: "News Hero #1",
    short: "Hero #1",
    hint: "First large card on News. Topic only. Use it for a story that should open inside Lokips.",
    kinds: ["topic_broadcast"],
    preview: "hero",
    defaultBadge: "Breaking",
    defaultColor: "blue",
    defaultCta: "Read Now →",
  },
  news_hero_2: {
    id: "news_hero_2",
    label: "News Hero #2",
    short: "Hero #2",
    hint: "Second large card on News. A Lokips topic, or a link out to a publisher.",
    kinds: ["topic_broadcast", "external_article"],
    preview: "hero",
    defaultBadge: "Markets",
    defaultColor: "dark",
    defaultCta: "Read Now →",
  },
  news_feature_1: {
    id: "news_feature_1",
    label: "News Feature #1",
    short: "Feature #1",
    hint: "First row under the News heroes. An outside article. The label above the title is the source and the time.",
    kinds: ["external_article"],
    preview: "row",
    defaultBadge: "Mint · 3h",
    defaultColor: "blue",
    defaultCta: "Read Now →",
  },
  news_feature_2: {
    id: "news_feature_2",
    label: "News Feature #2",
    short: "Feature #2",
    hint: "Second row under the News heroes. An outside article, same shape as the first.",
    kinds: ["external_article"],
    preview: "row",
    defaultBadge: "The Hindu · 4h",
    defaultColor: "blue",
    defaultCta: "Read Now →",
  },
  news_feature_3: {
    id: "news_feature_3",
    label: "News Feature #3",
    short: "Feature #3",
    hint: "Third row under the News heroes. An outside article. Posts tagged #news follow these rows.",
    kinds: ["external_article"],
    preview: "row",
    defaultBadge: "YourStory · 4h",
    defaultColor: "blue",
    defaultCta: "Read Now →",
  },
};

export const SLOT_ORDER: readonly Slot[] = [
  "trending_hero",
  "news_hero_1",
  "news_hero_2",
  "news_feature_1",
  "news_feature_2",
  "news_feature_3",
];

export const SLOT_LIST: readonly SlotConfig[] = SLOT_ORDER.map((id) => SLOTS[id]);

export function isSlot(value: string): value is Slot {
  return Object.prototype.hasOwnProperty.call(SLOTS, value);
}

export function defaultDraft(slot: Slot): Draft {
  const cfg = SLOTS[slot];
  return {
    slot,
    kind: cfg.kinds[0],
    badge_label: cfg.defaultBadge,
    badge_color: cfg.defaultColor,
    headline: "",
    hashtag: "",
    article_url: "",
    article_source: "",
    chips: [],
    post_count: "0",
    cta_label: cfg.defaultCta,
    expires_local: "",
  };
}

export function kindLabel(kind: Kind): string {
  return kind === "topic_broadcast" ? "Topic" : "External article";
}

type Loadable = Omit<HeroCardInput, "expires_at"> & { expires_at?: string | null };

function isoToLocal(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** Load a live or saved card into the form without applying slot defaults. */
export function draftFromInput(input: Loadable): Draft {
  const slot = isSlot(input.slot) ? input.slot : "trending_hero";
  return {
    slot,
    kind: input.kind,
    badge_label: input.badge_label ?? "",
    badge_color: input.badge_color ?? SLOTS[slot].defaultColor,
    headline: input.headline ?? "",
    hashtag: input.hashtag ?? "",
    article_url: input.article_url ?? "",
    article_source: input.article_source ?? "",
    chips: Array.isArray(input.chips) ? input.chips.filter((chip) => typeof chip === "string") : [],
    post_count: Number.isFinite(input.post_count) ? String(input.post_count) : "0",
    cta_label: input.cta_label || SLOTS[slot].defaultCta,
    expires_local: isoToLocal(input.expires_at),
  };
}
