import { useState } from 'react';
import { Play } from 'lucide-react';
import { Link } from 'react-router-dom';
import { AuthorHandleTag, MediaKindBadge } from '@/components/ShareMediaMarks';
import { feedCardAspect } from '@/lib/mediaAspect';
import { POST_UNAVAILABLE, firstMedia, isVideoPost, mediaMetaAspect, sharedPostHref } from '@/lib/sharedPost';
import type { SharedPost } from '@/lib/api/messages';

/** The card's fixed width (P-g: 240 pt/dp/px on every client); the height follows the media. */
export const SHARE_CARD_WIDTH = 240;

/**
 * Inbox share card — share spec v2 §S9–S12. The card is the photo or the
 * video and nothing else: no caption block (the sender's note is a normal
 * bubble above it), a play button only on video, the type badge upper-right
 * and the author's @handle lower-right, both ON the media. It is 240px wide
 * and as tall as the media's aspect makes it (from `mediaMeta`, else measured
 * when it loads, clamped 9:16 … 16:9) — a fixed box letterboxed every clip and
 * left the overlays on the bars. A text-only post is a compact text card, not
 * an empty black box. Android: `ConversationScreen.SharedPostCard`; iOS:
 * `ConversationView.sharedPostCard`.
 *
 * A tap opens a clip in the Clips player at that clip (`/videos?post=<id>`)
 * and any other post on its page. In a chat the bubble around the card owns
 * the pointer (swipe to reply, hold for the menu) and decides what a tap is,
 * so with `tapHandledByParent` pointer clicks on the link are left to it; a
 * keyboard activation (Enter — `detail` 0) still follows the link here.
 */
export function SharedPostCard({
  post,
  tapHandledByParent = false,
}: {
  post: SharedPost | null | undefined;
  tapHandledByParent?: boolean;
}) {
  const [measured, setMeasured] = useState<number | null>(null);
  // The chat is drawn in fixed light colours (Messages.tsx: a white pane, the
  // other side's bubbles #EFF3F4) in light AND dark theme, so the two cards
  // without media use those colours too — theme tokens turned them into dark
  // boxes on the white chat in dark mode.
  if (!post) {
    // id set but no post: deleted since, or not visible to this viewer.
    return (
      <div data-testid="shared-post-unavailable" className="rounded-2xl bg-[#EFF3F4] px-3 py-3 text-sm text-[#536471]" style={{ width: SHARE_CARD_WIDTH }}>
        {POST_UNAVAILABLE}
      </div>
    );
  }
  const isVideo = isVideoPost(post);
  const src = firstMedia(post.media);
  const handle = post.author?.username;
  const onClick = (e: React.MouseEvent) => {
    if (tapHandledByParent && e.detail !== 0) e.preventDefault();
  };
  const common = {
    to: sharedPostHref(post),
    onClick,
    draggable: false,
    'data-share-card': true,
    'data-testid': 'shared-post-card',
  } as const;

  if (!src) {
    return (
      <Link
        {...common}
        aria-label="Open shared post"
        className="relative block rounded-2xl border border-[#CFD9DE] bg-white px-3 pb-9 pt-2.5 text-left text-[#0F1419]"
        style={{ width: SHARE_CARD_WIDTH }}
      >
        <p className="line-clamp-4 whitespace-pre-wrap break-words text-sm leading-snug">{post.content}</p>
        {handle && <AuthorHandleTag small handle={handle} avatar={post.author?.avatar} />}
      </Link>
    );
  }

  const aspect = mediaMetaAspect(post.mediaMeta) ?? measured ?? (isVideo ? 9 / 16 : 1);
  return (
    <Link
      {...common}
      aria-label={isVideo ? 'Play shared clip' : 'Open shared post'}
      className="relative block overflow-hidden rounded-2xl bg-black"
      style={{ width: SHARE_CARD_WIDTH, aspectRatio: String(aspect) }}
    >
      {/* The media is `pointer-events-none` so a tap is always the card's: a
          bare <video> isn't reliably handed to an enclosing link on phones.
          `#t=0.1` paints the clip's own first frame (no poster exists). */}
      {isVideo ? (
        <video
          src={src.includes('#') ? src : `${src}#t=0.1`}
          muted
          playsInline
          preload="metadata"
          tabIndex={-1}
          draggable={false}
          onLoadedMetadata={(e) => setMeasured(feedCardAspect(e.currentTarget.videoWidth, e.currentTarget.videoHeight))}
          className="lk-fill pointer-events-none"
        />
      ) : (
        <img
          src={src}
          alt=""
          draggable={false}
          onLoad={(e) => setMeasured(feedCardAspect(e.currentTarget.naturalWidth, e.currentTarget.naturalHeight))}
          className="lk-fill pointer-events-none"
        />
      )}
      {isVideo && (
        <span className="pointer-events-none absolute left-1/2 top-1/2 grid size-12 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full bg-black/45">
          <Play className="ml-0.5 size-6 fill-white text-white" />
        </span>
      )}
      <MediaKindBadge small video={isVideo} />
      {handle && <AuthorHandleTag small handle={handle} avatar={post.author?.avatar} />}
    </Link>
  );
}
