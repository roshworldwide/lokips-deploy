import { Image as ImageIcon, Play, Video } from 'lucide-react';
import { Link } from 'react-router-dom';
import { ROUTE_PATHS } from '@/lib/index';
import type { SharedPost } from '@/lib/api/messages';
import { useLanguage } from '@/contexts/LanguageContext';

/**
 * Inbox share card — share spec §3. The card is the media and nothing else: no
 * caption block (the sender's note is a normal bubble above it), play button
 * only on video, type badge upper-right, @handle pill lower-right. Fit, never
 * crop (see lib/mediaAspect). Android: `ConversationScreen.SharedPostCard`;
 * iOS: `ConversationView.sharedPostCard`.
 *
 * A tap opens a clip in the Clips player (`/videos?post=<id>` plays that clip
 * first — the same link a Search clip tile uses) and any other post on its own
 * page. The media is `pointer-events-none` so the tap always lands on the link:
 * the <video> filled the whole card, and a tap on a bare <video> isn't reliably
 * handed to an enclosing link by mobile browsers (iOS Safari keeps it), so the
 * card did nothing on either side of the chat. ClipGrid's tiles do the same.
 */
export function SharedPostCard({ post }: { post: SharedPost | null | undefined }) {
  const { t } = useLanguage();
  if (!post) {
    // id set but no post: deleted after sending — not the same as "never shared".
    return <div className="rounded-2xl bg-muted px-3 py-3 text-sm text-muted-foreground">{t('feed.post_unavailable', 'This post is no longer available')}</div>;
  }
  const isVideo = post.mediaType === 'video';
  const src = post.media[0];
  return (
    <Link
      to={isVideo ? `${ROUTE_PATHS.VIDEOS}?post=${encodeURIComponent(post.id)}` : `/post/${post.id}`}
      aria-label={isVideo ? 'Play shared clip' : 'Open shared post'}
      className="relative block h-64 w-60 overflow-hidden rounded-2xl bg-black"
    >
      {/* `#t=0.1`: no poster exists server-side; this makes browsers (Safari
          included) paint the first frame from metadata instead of black. */}
      {src && (isVideo
        ? <video src={src.includes('#') ? src : `${src}#t=0.1`} muted playsInline preload="metadata" tabIndex={-1} className="pointer-events-none size-full object-contain" />
        : <img src={src} alt="" className="pointer-events-none size-full object-contain" />)}
      {isVideo && <Play className="pointer-events-none absolute left-1/2 top-1/2 size-10 -translate-x-1/2 -translate-y-1/2 fill-white text-white" />}
      <span className="pointer-events-none absolute right-1.5 top-1.5 grid size-6 place-items-center rounded-full bg-black/60 text-white">
        {isVideo ? <Video className="size-3" /> : <ImageIcon className="size-3" />}
      </span>
      {post.author && (
        <span className="pointer-events-none absolute bottom-1.5 right-1.5 flex items-center gap-1 rounded-full bg-black/55 py-0.5 pl-0.5 pr-2 text-[11px] font-semibold text-white">
          {post.author.avatar
            // objectFit inline: a class containing "cover" is forced 120px tall ≤768px.
            ? <img src={post.author.avatar} alt="" className="size-4 rounded-full" style={{ objectFit: 'cover' }} />
            : <span className="size-4 rounded-full bg-white/30" />}
          @{post.author.username}
        </span>
      )}
    </Link>
  );
}
