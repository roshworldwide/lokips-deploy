import React from 'react';
import { cn } from '@/lib/utils';
import { formatCompactNumber } from '@/lib/index';
import type { HeroCard } from '@/lib/api/trending';

/**
 * Search's admin-published cards (admin.lokips.com → GET /trending, GET /news):
 * the "Frost Glass" hero card and the News tab's feature rows. Field → UI
 * mapping is the admin handoff's §9 table; iOS (`SearchHeroCards.swift`) and
 * Android draw the same thing.
 */

const BADGE_BG: Record<string, string> = {
  blue: 'bg-[#0284C7]',
  dark: 'bg-[#0C4A6E]',
  red: 'bg-[#DC2626]',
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

/** The light-blue wash the hero cards sit on, edge to edge of the column. */
export const HeroBand: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <div className="-mx-4 px-4 py-4 space-y-4 bg-gradient-to-b from-sky-100 to-transparent dark:from-sky-950/40">
    {children}
  </div>
);

export const SearchHeroCard: React.FC<{ card: HeroCard; onOpen: () => void }> = ({ card, onOpen }) => (
  // The whole card is clickable for the mouse; the CTA is the real (focusable)
  // button, and its click bubbles to the same handler.
  <article
    onClick={onOpen}
    className="cursor-pointer rounded-2xl border-[1.5px] border-sky-300 dark:border-sky-800 bg-card p-4 shadow-sm shadow-sky-200/60 dark:shadow-none"
  >
    <div className="flex items-center justify-between gap-3">
      <span
        className={cn(
          'inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold uppercase tracking-wider text-white',
          BADGE_BG[card.badge_color] ?? BADGE_BG.blue,
        )}
      >
        <span className={cn('h-2 w-2 rounded-full bg-white/80', pulses(card.badge_label) && 'animate-pulse')} aria-hidden />
        {card.badge_label}
      </span>
      {card.post_count > 0 && (
        <span className="text-sm font-semibold text-[#0284C7] dark:text-sky-400 whitespace-nowrap">
          {postsOnLokips(card.post_count)}
        </span>
      )}
    </div>
    <h3 className="mt-3 text-lg font-bold leading-snug line-clamp-2">{card.headline}</h3>
    <div className="mt-3 flex items-center justify-between gap-3 border-t border-border pt-3">
      <div className="flex min-w-0 flex-wrap gap-2 overflow-hidden max-h-8">
        {card.chips.slice(0, 4).map((chip) => (
          <span
            key={chip}
            className="rounded-full bg-sky-100 dark:bg-sky-950 px-3 py-1 text-sm font-medium text-[#0284C7] dark:text-sky-300 whitespace-nowrap"
          >
            {chip}
          </span>
        ))}
      </div>
      <button
        type="button"
        className="shrink-0 rounded-full bg-primary px-4 py-2 text-sm font-bold text-primary-foreground hover:bg-primary/90"
      >
        {card.cta_label}
      </button>
    </div>
  </article>
);

/** A News feature: source · time / headline / count. Always an outside article. */
export const SearchFeatureRow: React.FC<{ card: HeroCard; onOpen: () => void }> = ({ card, onOpen }) => (
  <button type="button" onClick={onOpen} className="w-full p-4 text-left hover:bg-muted/50 transition-colors">
    <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">{card.badge_label}</p>
    <h3 className="mt-1 font-bold leading-snug line-clamp-2">{card.headline}</h3>
    {card.post_count > 0 && <p className="mt-1 text-sm text-muted-foreground">{postsOnLokips(card.post_count)}</p>}
  </button>
);
