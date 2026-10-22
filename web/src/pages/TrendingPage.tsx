import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { FeedErrorState, FeedSkeleton } from '@/components/feed/FeedStates';
import { fetchSearchTrending, type TrendingRow } from '@/lib/api/trending';
import { ApiError, friendlyErrorMessage, isOfflineError } from '@/lib/apiClient';
import { usePageMeta } from '@/seo/usePageMeta';
import { SITE } from '@/seo/home';

/**
 * `/trending` — the ranked hashtags, as a page.
 *
 * Spec: `Lokips_SEO_Implementation.md` sections 3.1 and 6.6. Always indexable
 * (section 4.4): it is a hub page, and its whole job is to give crawlers and
 * people one place that links onward to every active topic.
 *
 * Trending already existed as a sidebar widget (`components/TrendingTopics`)
 * and as a tab inside Search. Neither is addressable, so neither could be
 * indexed or shared — and `robots.txt` blocks `/search` outright. This is the
 * same data at its own URL.
 *
 * It reads `GET /trending`, which has no `preHandler` at all and so serves
 * signed-out visitors. `fetchSearchTrending` already falls back to
 * `/trending/topics` against an older backend, so this page degrades rather
 * than breaking.
 */
export default function TrendingPage() {
  const [rows, setRows] = useState<TrendingRow[] | null>(null);
  const [error, setError] = useState<ApiError | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const { list } = await fetchSearchTrending();
      setRows(list);
    } catch (err) {
      setError(
        err instanceof ApiError ? err : new ApiError(0, 'NetworkError', 'failed to load trending'),
      );
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  // In-app navigation only; the renderer owns the first load (section 9.4).
  usePageMeta({
    title: 'Trending on Lokips — what India is talking about',
    description:
      'The topics trending on Lokips right now, ranked by how many people are posting about them.',
    canonical: `${SITE}/trending`,
  });

  return (
    <div className="min-h-screen bg-background pb-24">
      <header className="sticky top-0 z-10 border-b border-border bg-background/80 backdrop-blur">
        <div className="mx-auto flex max-w-3xl items-center gap-3 px-4 py-3 sm:px-6">
          <Link
            to="/social"
            className="lk-reset flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
          >
            <ArrowLeft className="h-4 w-4" />
            Feed
          </Link>
          <h1 className="text-lg font-bold">Trending</h1>
        </div>
      </header>

      <main className="mx-auto max-w-3xl px-4 sm:px-6">
        {rows === null && !error ? <FeedSkeleton count={5} /> : null}

        {error ? (
          <div className="py-6">
            <FeedErrorState
              message={friendlyErrorMessage(error, "Couldn't load trending.")}
              isOffline={isOfflineError(error)}
              onRetry={() => void load()}
            />
          </div>
        ) : null}

        {rows !== null && rows.length === 0 ? (
          <p className="py-10 text-center text-muted-foreground">Nothing is trending right now.</p>
        ) : null}

        <ol className="divide-y divide-border">
          {rows?.map((row) => {
            // `hashtag` arrives WITH the leading '#'; the URL must not have it.
            const tag = row.hashtag.replace(/^#/, '').normalize('NFC').toLowerCase();
            return (
              <li key={`${row.rank}-${tag}`} className="py-3">
                {/* A real link to the tag's own page, which is the point of
                    this page existing: it is the crawl path to every topic. */}
                <Link to={`/hashtag/${encodeURIComponent(tag)}`} className="lk-reset block">
                  <div className="text-xs text-muted-foreground">
                    {row.rank}
                    {row.category ? ` · ${row.category}` : ''}
                  </div>
                  <div className="font-bold hover:underline">{row.hashtag}</div>
                  <div className="text-sm text-muted-foreground">
                    {row.post_count.toLocaleString('en-IN')} post
                    {row.post_count === 1 ? '' : 's'}
                  </div>
                </Link>
              </li>
            );
          })}
        </ol>
      </main>
    </div>
  );
}
