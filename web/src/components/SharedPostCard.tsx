import { Image as ImageIcon, Play, Video } from 'lucide-react';
import { Link } from 'react-router-dom';
import type { SharedPost } from '@/lib/api/messages';

/**
 * Inbox share card — share spec §3. The card is the media and nothing else: no
 * caption block (the sender's note is a normal bubble above it), play button
 * only on video, type badge upper-right, @handle pill lower-right, tap opens the
 * original post. Fit, never crop (see lib/mediaAspect). Android:
 * `ConversationScreen.SharedPostCard`; iOS: `ConversationView.sharedPostCard`.
 */
export function SharedPostCard({ post }: { post: SharedPost | null | undefined }) {
  if (!post) {
    // id set but no post: deleted after sending — not the same as "never shared".
    return <div className="rounded-2xl bg-muted px-3 py-3 text-sm text-muted-foreground">This post is no longer available</div>;
  }
  const isVideo = post.mediaType === 'video';
  const src = post.media[0];
  return (
    <Link
      to={`/post/${post.id}`}
      className="relative block h-64 w-60 overflow-hidden rounded-2xl bg-black"
    >
      {src && (isVideo
        ? <video src={src} muted playsInline preload="metadata" className="size-full object-contain" />
        : <img src={src} alt="" className="size-full object-contain" />)}
      {isVideo && <Play className="absolute left-1/2 top-1/2 size-10 -translate-x-1/2 -translate-y-1/2 fill-white text-white" />}
      <span className="absolute right-1.5 top-1.5 grid size-6 place-items-center rounded-full bg-black/60 text-white">
        {isVideo ? <Video className="size-3" /> : <ImageIcon className="size-3" />}
      </span>
      {post.author && (
        <span className="absolute bottom-1.5 right-1.5 flex items-center gap-1 rounded-full bg-black/55 py-0.5 pl-0.5 pr-2 text-[11px] font-semibold text-white">
          {post.author.avatar
            ? <img src={post.author.avatar} alt="" className="size-4 rounded-full object-cover" />
            : <span className="size-4 rounded-full bg-white/30" />}
          @{post.author.username}
        </span>
      )}
    </Link>
  );
}
