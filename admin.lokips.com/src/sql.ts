import type { HeroCardInput } from "@/types";

function sqlString(value: string): string {
  return `'${value.replace(/'/g, "''").replace(/\r?\n/g, " ")}'`;
}

/** INSERT for curated_hero_cards. Single quotes are doubled. */
export function buildInsert(input: HeroCardInput): string {
  const chips =
    input.chips.length > 0 ? `ARRAY[${input.chips.map(sqlString).join(", ")}]` : "ARRAY[]::text[]";
  const values = [
    sqlString(input.slot),
    sqlString(input.kind),
    sqlString(input.badge_label),
    sqlString(input.badge_color),
    sqlString(input.headline),
    input.hashtag ? sqlString(input.hashtag) : "NULL",
    input.article_url ? sqlString(input.article_url) : "NULL",
    input.article_source ? sqlString(input.article_source) : "NULL",
    chips,
    String(input.post_count),
    sqlString(input.cta_label),
    input.expires_at ? sqlString(input.expires_at) : "NULL",
  ];

  return `INSERT INTO curated_hero_cards (
  slot, kind, badge_label, badge_color, headline,
  hashtag, article_url, article_source, chips,
  post_count, cta_label, expires_at
) VALUES (
  ${values.join(",\n  ")}
);`;
}
