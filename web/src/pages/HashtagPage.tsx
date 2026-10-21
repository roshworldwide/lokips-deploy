import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { PostCard } from '@/components/Cards';
import { FeedEmpty, FeedErrorState, FeedSkeleton } from '@/components/feed/FeedStates';
import { fetchPostsByHashtag } from '@/lib/api/posts';
import { ApiError, friendlyErrorMessage, isOfflineError } from '@/lib/apiClient';
import { usePageMeta, markNotFound } from '@/seo/usePageMeta';
import { SITE } from '@/seo/home';
import type { Post } from '@/lib/index';

/**
 * `/hashtag/:tag` — every public post carrying one tag.
 *
 * Spec: `Lokips_SEO_Implementation.md` sections 3.1 and 4.4. It is a **hub
 * page**: the route that lets a crawler walk from one post to the rest of a
 * topic, and the thing people actually type into Google ("lokips <topic>").
 *
 * It had to exist. `linkify` (`seo/escape.ts`) turns every `#tag` in every
 * post, bio and tool description into `/hashtag/<tag>`, and the server-rendered
 * homepage links the top ten tags the same way — so without this route the
 * renderer answered 404 for all of them and the site emitted dead internal
 * links at scale, which is worse than having no tag links at all.
 *
 * Not to be confused with `pages/HashtagSearch.tsx`, which is mounted at
 * `/search`, is built entirely on `demoPosts` fixtures, and is noindex. This
 * page reads `GET /posts/by-hashtag/:tag`, which runs on `optionalUser` and so
 * serves signed-out visitors.
 */
export default function HashtagPage() {
  const { tag: raw } = useParams<{ tag: string }>();

  /**
   * The canonical form: NFC-normalised and lowercased (spec 3.1).
   *
   * NFC matters for Devanagari and other scripts — the same visible tag can
   * arrive decomposed from one client and composed from another, and they must
   * resolve to one page rather than two.
   */
  const tag = useMemo(() => (raw ?? '').normalize('NFC').toLowerCase(), [raw]);

  const [posts, setPosts] = useState<Post[] | null>(null);
  const [error, setError] = useState<ApiError | null>(null);

  const load = useCallback(async () => {
    if (!tag) return;
    setError(null);
    try {
      setPosts(await fetchPostsByHashtag(tag, { limit: 30 }));
    } catch (err) {
      const e = err instanceof ApiError ? err : new ApiError(0, 'NetworkError', 'failed to load');
      setError(e);
      // Only a real 404 — a network blip must not tell Google to drop the page
      // (section 9.5).
      if (e.status === 404) markNotFound();
    }
  }, [tag]);

  useEffect(() => {
    void load();
  }, [load]);

  /**
   * Head for in-app navigation only — on a direct load the renderer already
   * set it and `usePageMeta` deliberately does nothing (section 9.4).
   *
   * No robots value is set here: whether a tag is indexable depends on how
   * many indexable posts carry it (3+ in the last 30 days, section 4.4), which
   * only the server knows.
   */
  usePageMeta({
    title: `#${tag} — posts on Lokips`,
    description: `Posts tagged #${tag} on Lokips. See what people in India are saying.`,
    canonical: `${SITE}/hashtag/${encodeURIComponent(tag)}`,
  });

  return (
    <div className="min-h-screen bg-background pb-24">
      <header className="sticky top-0 z-10 border-b border-border bg-background/80 backdrop-blur">
        <div className="mx-auto flex max-w-3xl items-center gap-3 px-4 py-3 sm:px-6">
          {/* A real link, not history.back(): a crawler follows this to the
              feed, and it works for someone who arrived from a search result
              with no history to go back to. */}
          <Link
            to="/social"
            className="lk-reset flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
          >
            <ArrowLeft className="h-4 w-4" />
            Feed
          </Link>
          <h1 className="truncate text-lg font-bold">#{tag}</h1>
        </div>
      </header>

      <main className="mx-auto max-w-3xl px-0 sm:px-6">
        {posts === null && !error ? <FeedSkeleton count={4} /> : null}

        {error ? (
          <div className="px-4 py-6">
            <FeedErrorState
              message={friendlyErrorMessage(error, `Couldn't load #${tag}.`)}
              isOffline={isOfflineError(error)}
              onRetry={() => void load()}
            />
          </div>
        ) : null}

        {posts !== null && posts.length === 0 ? (
          <FeedEmpty message={`No posts tagged #${tag} yet.`} />
        ) : null}

        {posts?.map((post) => <PostCard key={post.id} post={post} />)}
      </main>
    </div>
  );
}
