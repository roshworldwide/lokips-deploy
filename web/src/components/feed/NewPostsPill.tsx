import { ArrowUp, Loader2 } from 'lucide-react';
import { UserAvatar } from '@/components/UserAvatar';
import { useLanguage } from '@/contexts/LanguageContext';
import type { NewPostsSummary } from '@/lib/api/posts';

/** `t` from `useLanguage()`. Taken as an argument because this is a plain
 *  function, not a component, so it cannot call the hook itself. */
type Translate = (key: string, fallback?: string, vars?: Record<string, string | number>) => string;

/**
 * "1 new post", "12 new posts", "99+ new posts".
 *
 * One key per plural form rather than a number glued to a translated noun:
 * Bengali wants the classifier on the numeral (`1টি`), and several of the
 * seven inflect the noun differently in the singular. A built sentence can
 * only ever be right in English.
 */
export function newPostsLabel(count: number, t: Translate): string {
  if (count > 99) return t('feed.new_posts_99', '99+ new posts');
  return count === 1
    ? t('feed.new_post_one', '1 new post')
    : t('feed.new_posts_many', '{count} new posts', { count });
}

/**
 * Twitter-style "N new posts" pill: up to three authors' avatars and the count.
 * Tapping it is the Social page's business (a new batch, new posts first, from
 * the top). Styled with utilities only and rendered inside `.lk-reset` — the
 * legacy element CSS otherwise strips a tapped button's background on touch
 * screens (see context/web.md "Gotchas").
 */
export function NewPostsPill({ summary, onClick }: { summary: NewPostsSummary; onClick: () => void }) {
  const { t } = useLanguage();
  const label = newPostsLabel(summary.count, t);
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={t('feed.show_new_posts', 'Show {label}', { label })}
      className="pointer-events-auto flex items-center gap-2 rounded-full bg-[#1D9BF0] py-1.5 pr-4 pl-3 text-sm font-semibold text-white shadow-lg transition-colors hover:bg-[#1A8CD8] animate-in fade-in-0 slide-in-from-top-2"
    >
      <ArrowUp className="size-4 shrink-0" strokeWidth={2.5} aria-hidden="true" />
      {summary.authors.length > 0 ? (
        <span className="flex -space-x-1.5" aria-hidden="true">
          {summary.authors.slice(0, 3).map((a) => (
            <UserAvatar
              key={a.id}
              name={a.name || a.username || '?'}
              imageUrl={a.avatar ?? undefined}
              size="xs"
              className="h-6 w-6 text-[10px] ring-2 ring-[#1D9BF0]"
            />
          ))}
        </span>
      ) : null}
      <span className="whitespace-nowrap">{label}</span>
    </button>
  );
}

/** The visible refresh's indicator (pill tap, app reopen): shown at the top of the feed. */
export function FeedRefreshChip() {
  const { t } = useLanguage();
  return (
    <div
      role="status"
      className="pointer-events-auto flex items-center gap-2 rounded-full border border-border bg-background py-1.5 pr-4 pl-3 text-sm font-medium text-foreground shadow-lg animate-in fade-in-0 slide-in-from-top-2"
    >
      <Loader2 className="size-4 animate-spin text-[#1D9BF0]" aria-hidden="true" />
      {t('feed.refreshing', 'Refreshing…')}
    </div>
  );
}
