import React from 'react';
import { cn } from '@/lib/utils';
import { formatCompactNumber } from '@/lib/index';
import { Button } from '@/components/ui/button';
import type { HeroCard } from '@/lib/api/trending';

/**
 * Search's admin-published cards (admin.lokips.com → GET /trending, GET /news):
 * the hero card and the News tab's feature rows. Content and tap rules are the
 * admin handoff's §9; the look is the app's own (shadcn tokens, the same card /
 * row / chip styles as `TrendingTopics` and `FeaturedResult`), not the
 * handoff's "Frost Glass" mock. iOS (`SearchHeroCards.swift`) and Android
 * (`HeroCards.kt`) follow their own apps the same way.
 */

/** The admin's badge colour, kept as meaning (brand / neutral / alert) on theme tokens. */
const BADGE_TONE: Record<string, string> = {
  blue: 'bg-primary text-primary-foreground',
  dark: 'bg-foreground text-background',
  red: 'bg-destructive text-destructive-foreground',
};

/** The badge's dot pulses only for live/breaking stories (handoff §9). */
const pulses = (label: string) => /live|breaking/i.test(label);

/**
 * Only http/https ever opens. The server already refuses anything else; this
 * is the defence-in-depth re-check the handoff asks every client for.
 */
export function isSafeHttpUrl(value: string | null | undefined): value is string {
  if (!value) return false;
  try {
    const { protocol } = new URL(value);
    return protocol === 'https:' || protocol === 'http:';
  } catch {
    return false;
  }
}

/** Where a tap goes: an article opens in a new tab; a topic opens its hashtag results. */
export function openSearchCard(card: HeroCard, openHashtag: (tag: string) => void) {
  if (card.kind === 'external_article') {
    if (isSafeHttpUrl(card.article_url)) window.open(card.article_url, '_blank', 'noopener,noreferrer');
    return;
  }
  const tag = (card.hashtag ?? '').replace(/^#+/, '');
  if (tag) openHashtag(tag);
}

export const postsOnLokips = (n: number) => `${formatCompactNumber(n)} post${n === 1 ? '' : 's'} on Lokips`;

/** Hero cards stacked above a tab's list, on the page's own background. */
export const HeroStack: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <div className="space-y-3 py-3">{children}</div>
);

export const SearchHeroCard: React.FC<{ card: HeroCard; onOpen: () => void }> = ({ card, onOpen }) => (
  // The whole card is clickable for the mouse; the CTA is the real (focusable)
  // button, and its click bubbles to the same handler.
  <article
    onClick={onOpen}
    className="cursor-pointer rounded-2xl border border-border bg-card p-4 transition-colors hover:bg-muted/50"
  >
    <div className="flex items-center justify-between gap-3">
      <span
        className={cn(
          'inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold',
          BADGE_TONE[card.badge_color] ?? BADGE_TONE.blue,
        )}
      >
        <span className={cn('h-1.5 w-1.5 rounded-full bg-current', pulses(card.badge_label) && 'animate-pulse')} aria-hidden />
        {card.badge_label}
      </span>
      {card.post_count > 0 && (
        <span className="text-xs text-muted-foreground whitespace-nowrap">{postsOnLokips(card.post_count)}</span>
      )}
    </div>
    <h3 className="mt-3 text-lg font-bold leading-snug line-clamp-2">{card.headline}</h3>
    <div className="mt-3 flex items-center justify-between gap-3 border-t border-border pt-3">
      <div className="flex min-w-0 flex-wrap gap-2 overflow-hidden max-h-7">
        {card.chips.slice(0, 4).map((chip) => (
          <span key={chip} className="rounded-full bg-primary/10 px-3 py-1 text-xs font-medium text-primary whitespace-nowrap">
            {chip}
          </span>
        ))}
      </div>
      <Button type="button" size="sm" className="shrink-0 rounded-full">
        {card.cta_label}
      </Button>
    </div>
  </article>
);

/** A News feature: source · time / headline / count — the same row as a trending topic. */
export const SearchFeatureRow: React.FC<{ card: HeroCard; onOpen: () => void }> = ({ card, onOpen }) => (
  <button type="button" onClick={onOpen} className="w-full p-4 text-left transition-colors hover:bg-muted/50">
    <p className="text-sm text-muted-foreground mb-1">{card.badge_label}</p>
    <h3 className="font-bold text-lg leading-snug line-clamp-2">{card.headline}</h3>
    {card.post_count > 0 && <p className="text-sm text-muted-foreground">{postsOnLokips(card.post_count)}</p>}
  </button>
);
