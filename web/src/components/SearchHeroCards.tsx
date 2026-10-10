import React from 'react';
import { cn } from '@/lib/utils';
import { formatCompactNumber } from '@/lib/index';
import type { HeroCard, TrendingRow } from '@/lib/api/trending';

/**
 * Search's admin-published cards (admin.lokips.com → GET /trending, GET /news)
 * and the rows under them, drawn to the handoff's "Lokips FrostGlass
 * PhoneFormat" mock pixel for pixel in light mode (user, 2026-10-10 — this
 * reverses the earlier "follow the app's look" call for these sections only).
 * The mock's hex values are literal; `dark:` keeps dark mode readable. Android
 * (`HeroCards.kt`) draws the same numbers.
 */

const INK = 'text-[#0F1419] dark:text-foreground';
const MUTED = 'text-[#536471] dark:text-muted-foreground';
const LINE = 'border-[#EFF3F4] dark:border-border';
/** "1 · POLITICS", "LIVE · DELHI", "THE HINDU · 3H". */
const KICKER = 'text-[12px] leading-4 uppercase tracking-[0.1em]';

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

/**
 * The card's chip row: its hashtags first (the topic a tap opens — admins put
 * "#Delhi #JantarMantar" there and often leave `chips` empty), then the
 * admin's extra chips. De-duplicated ignoring case, at most 4.
 */
export function cardTags(card: Pick<HeroCard, 'hashtag' | 'chips'>): string[] {
  const hashtags = (card.hashtag ?? '')
    .split(/[\s,]+/)
    .map((t) => t.replace(/^#+/, ''))
    .filter(Boolean)
    .map((t) => `#${t}`);
  const seen = new Set<string>();
  return [...hashtags, ...card.chips]
    .map((c) => c.trim())
    .filter((c) => c && !seen.has(c.toLowerCase()) && seen.add(c.toLowerCase()))
    .slice(0, 4);
}

export const postsOnLokips = (n: number) => `${formatCompactNumber(n)} post${n === 1 ? '' : 's'} on Lokips`;

/** The sky wash under the tab bar that the hero cards sit on, fading to the page. */
export const HeroBand: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <div className="space-y-3 bg-gradient-to-b from-[#E0F2FE] to-transparent px-4 pt-3.5 pb-4 dark:from-sky-950/40">
    {children}
  </div>
);

export const SearchHeroCard: React.FC<{ card: HeroCard; onOpen: () => void }> = ({ card, onOpen }) => (
  // The whole card is clickable for the mouse; the CTA is the real (focusable)
  // button, and its click bubbles to the same handler.
  <article
    onClick={onOpen}
    className="cursor-pointer rounded-[18px] border-[1.5px] border-[#7DD3FC] bg-white px-4 py-3.5 shadow-[0_4px_14px_rgba(2,132,199,0.10)] dark:border-sky-800 dark:bg-card dark:shadow-none"
  >
    <div className="flex items-center justify-between gap-3">
      <span
        className={cn(
          'inline-flex h-6 min-w-0 items-center gap-1.5 rounded-full px-3 font-bold text-white',
          KICKER,
          BADGE_BG[card.badge_color] ?? BADGE_BG.blue,
        )}
      >
        <span className={cn('size-2 shrink-0 rounded-full bg-white/70', pulses(card.badge_label) && 'animate-pulse')} aria-hidden />
        <span className="truncate">{card.badge_label}</span>
      </span>
      {card.post_count > 0 && (
        <span className="whitespace-nowrap text-[14px] font-semibold text-[#0284C7] dark:text-sky-400">
          {postsOnLokips(card.post_count)}
        </span>
      )}
    </div>
    <h3 className={cn('mt-[11px] line-clamp-2 text-[18px] font-bold leading-[1.2]', INK)}>{card.headline}</h3>
    <div className={cn('mt-[11px] flex items-center gap-2 border-t pt-[11px]', LINE)}>
      <div className="flex max-h-6 min-w-0 flex-wrap gap-2 overflow-hidden">
        {cardTags(card).map((chip) => (
          <span
            key={chip}
            className="inline-flex h-6 items-center whitespace-nowrap rounded-full bg-[#E0F2FE] px-[11px] text-[14px] font-semibold text-[#0284C7] dark:bg-sky-950 dark:text-sky-300"
          >
            {chip}
          </span>
        ))}
      </div>
      <button
        type="button"
        className="ml-auto h-[34px] shrink-0 rounded-full bg-[#1D9BF0] px-4 text-[15px] font-bold leading-none text-white transition-colors hover:bg-[#1A8CD8]"
      >
        {card.cta_label}
      </button>
    </div>
  </article>
);

/** "Rising in India" / "More stories". */
export const SearchSectionTitle: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <h2 className={cn('px-4 pt-2 pb-1.5 text-[19px] font-bold leading-6', INK)}>{children}</h2>
);

/** x,y points for a 7-day sparkline in a w×h box, scaled to its own min..max (flat → mid-line). */
export function sparkPoints(values: number[], w = 48, h = 24, pad = 2): string {
  const min = Math.min(...values);
  const span = Math.max(...values) - min;
  return values
    .map((v, i) => {
      const x = pad + (i * (w - 2 * pad)) / (values.length - 1);
      const y = span ? h - pad - ((v - min) * (h - 2 * pad)) / span : h / 2;
      return `${+x.toFixed(1)},${+y.toFixed(1)}`;
    })
    .join(' ');
}

const Sparkline: React.FC<{ values: number[] }> = ({ values }) => (
  <svg width="48" height="24" viewBox="0 0 48 24" className="shrink-0" aria-hidden>
    <polyline points={sparkPoints(values)} fill="none" stroke="#1D9BF0" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

/** One shell for both lists: kicker, title, count, a full-bleed hairline under it. */
const ListRow: React.FC<{ onOpen: () => void; children: React.ReactNode }> = ({ onOpen, children }) => (
  <button
    type="button"
    onClick={onOpen}
    className={cn('flex w-full items-center gap-3 border-b px-4 py-3 text-left transition-colors hover:bg-black/[0.03] dark:hover:bg-white/[0.04]', LINE)}
  >
    {children}
  </button>
);

/** A "Rising in India" row: rank · category, hashtag, count, and its 7-day sparkline. */
export const SearchTrendRow: React.FC<{ row: TrendingRow; onOpen: () => void }> = ({ row, onOpen }) => (
  <ListRow onOpen={onOpen}>
    <div className="min-w-0 flex-1">
      <p className={cn(KICKER, 'font-semibold', MUTED)}>
        {row.rank} · {row.category}
      </p>
      <h3 className={cn('mt-0.5 truncate text-[18px] font-bold leading-6', INK)}>{row.hashtag}</h3>
      <p className={cn('mt-px text-[13px] leading-[18px]', MUTED)}>{postsOnLokips(row.post_count)}</p>
    </div>
    {row.spark && row.spark.length > 1 && <Sparkline values={row.spark} />}
  </ListRow>
);

/** A News "More stories" row: source · time, headline, count. Always an outside article. */
export const SearchFeatureRow: React.FC<{ card: HeroCard; onOpen: () => void }> = ({ card, onOpen }) => (
  <ListRow onOpen={onOpen}>
    <div className="min-w-0 flex-1">
      <p className={cn(KICKER, 'font-semibold', MUTED)}>{card.badge_label}</p>
      <h3 className={cn('mt-0.5 line-clamp-2 text-[17px] font-semibold leading-[22px]', INK)}>{card.headline}</h3>
      {card.post_count > 0 && <p className={cn('mt-px text-[13px] leading-[18px]', MUTED)}>{postsOnLokips(card.post_count)}</p>}
    </div>
  </ListRow>
);
