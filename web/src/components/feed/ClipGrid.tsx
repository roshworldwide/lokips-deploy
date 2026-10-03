import React from 'react';
import { useNavigate } from 'react-router-dom';
import { Clapperboard } from 'lucide-react';
import { ROUTE_PATHS, formatImpressions, type Post } from '@/lib/index';

/** Best-effort video URL for an API post (media[] / videos[] / media string). */
export function apiPostVideoUrl(post: Post): string | null {
  const anyPost = post as unknown as { videos?: string[]; media?: string | string[]; mediaType?: string };
  if (Array.isArray(anyPost.videos) && anyPost.videos[0]) return anyPost.videos[0];
  const media = anyPost.media;
  const first = Array.isArray(media) ? media[0] : media;
  if (!first) return null;
  const looksVideo =
    anyPost.mediaType === 'video' ||
    /\.(mp4|webm|ogg|mov)(\?|$)/i.test(first) ||
    first.startsWith('data:video/') ||
    first.includes('video');
  return looksVideo ? first : null;
}

/**
 * Instagram-style grid of clips (Search → Clips, and the search results' Clips
 * tab): three 9:16 tiles per row showing each clip's first frame, a clip badge
 * and its view count. A tap opens the Clips page on that clip, and the viewer
 * scrolls on from there exactly as in the Clips section.
 *
 * Styled inline on purpose: the legacy mobile CSS turns any `.grid` into one
 * column and forces anything with `cover` in its class 120px tall, and
 * `.lk-reset` keeps its button padding / font rules off the tiles (see
 * context/web.md "Gotchas").
 */
export function ClipGrid({ posts }: { posts: Post[] }) {
  const navigate = useNavigate();
  return (
    <div className="lk-reset" data-testid="clip-grid" style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 2 }}>
      {posts.map((post) => {
        const url = apiPostVideoUrl(post);
        if (!url) return null;
        return (
          <button
            key={post.id}
            type="button"
            aria-label={post.content ? `Play clip: ${post.content.slice(0, 80)}` : 'Play clip'}
            onClick={() => navigate(`${ROUTE_PATHS.VIDEOS}?post=${encodeURIComponent(post.id)}`)}
            className="relative block w-full overflow-hidden bg-muted p-0"
            style={{ aspectRatio: '9 / 16' }}
          >
            {/* No poster exists server-side; `#t=0.1` makes browsers (Safari
                included) paint the first frame from metadata alone. */}
            <video
              src={url.includes('#') ? url : `${url}#t=0.1`}
              preload="metadata"
              muted
              playsInline
              tabIndex={-1}
              className="pointer-events-none absolute inset-0 h-full w-full"
              style={{ objectFit: 'cover' }}
            />
            <Clapperboard className="absolute right-2 top-2 h-5 w-5 text-white drop-shadow" />
            <span
              className="absolute bottom-0 left-0 right-0 px-2 pb-1.5 pt-6 text-left text-xs font-semibold text-white"
              style={{ background: 'linear-gradient(transparent, rgba(0,0,0,0.55))' }}
            >
              {formatImpressions(post.impressions)}
            </span>
          </button>
        );
      })}
    </div>
  );
}
