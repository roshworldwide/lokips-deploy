export type Slot =
  | "trending_hero"
  | "news_hero_1"
  | "news_hero_2"
  | "news_feature_1"
  | "news_feature_2"
  | "news_feature_3";

export type Kind = "topic_broadcast" | "external_article";
export type BadgeColor = "blue" | "dark" | "red";

/** What the form sends to POST /admin/hero-cards */
export interface HeroCardInput {
  slot: Slot;
  kind: Kind;
  badge_label: string;
  badge_color: BadgeColor;
  headline: string;
  hashtag: string | null;
  article_url: string | null;
  article_source: string | null;
  chips: string[];
  post_count: number;
  cta_label: string;
  expires_at: string | null;
}

/** A card currently live — from GET /admin/hero-cards/active */
export interface ActiveCard extends Omit<HeroCardInput, "expires_at"> {
  id: number;
  created_at: string;
}

/** A card from history — from GET /admin/hero-cards */
export interface HeroCard extends HeroCardInput {
  id: number;
  created_by: string;
  created_at: string;
}

export interface ApiError extends Error {
  status?: number;
  details?: string[];
}

/** Controlled form. Strings stay raw until prepare() builds a HeroCardInput. */
export interface Draft {
  slot: Slot;
  kind: Kind;
  badge_label: string;
  badge_color: BadgeColor;
  headline: string;
  hashtag: string;
  article_url: string;
  article_source: string;
  chips: string[];
  post_count: string;
  cta_label: string;
  expires_local: string;
}

export interface RecentEntry {
  savedAt: string;
  input: HeroCardInput;
}
