/**
 * Share spec v2 ("Lokips — Send video & inbox share (v2)", 1 Oct 2026) — the
 * rules the Send screen (`SendPostDialog`), the inbox card (`SharedPostCard`)
 * and the inbox list (`Messages`) must agree on, kept in one place because
 * iOS and Android carry the same rules and the three clients have to read the
 * same post the same way.
 */
import { ApiError, OFFLINE_MESSAGE, apiErrorMessage, isOfflineError } from '@/lib/apiClient';
import { feedCardAspect } from '@/lib/mediaAspect';

/** The exact text for a refused share (backend contract: 403 NotAcceptingMessages). */
export const NOT_ACCEPTING_MESSAGES = 'This account is not accepting messages.';

/** What a share card / the Clips player says when the post can't be opened. */
export const POST_UNAVAILABLE = 'This post is no longer available';

const VIDEO_PATH = /\.(mp4|mov|m4v|webm|avi)$/i;

/** First URL of a post's `media` (a string, an array, or nothing). */
export function firstMedia(media: string | readonly string[] | null | undefined): string | null {
  const first = Array.isArray(media) ? media[0] : media;
  return typeof first === 'string' && first.length > 0 ? first : null;
}

/**
 * Is this post a video? `mediaType === 'video'`, or — for legacy rows written
 * before posts carried a type — no type at all and a first media URL that ends
 * in a video extension (the query and fragment ignored). The same rule the
 * backend's `effectiveMediaType` applies. Checking only `mediaType` made an
 * old clip render as a photo (`<img src=…mp4>`), read "Shared a post" and open
 * the post page instead of the Clips player.
 */
export function isVideoPost(post: { mediaType?: string | null; media?: string | readonly string[] | null } | null | undefined): boolean {
  if (!post) return false;
  if (post.mediaType === 'video') return true;
  if (post.mediaType) return false;
  const first = firstMedia(post.media);
  return !!first && VIDEO_PATH.test(first.split(/[?#]/)[0]);
}

/** One entry of a post's `mediaMeta` (migration 050) — every field optional on read. */
export interface MediaMetaEntry {
  width?: number | null;
  height?: number | null;
  duration?: number | null;
}

/**
 * The share card's / Send preview's aspect from the post's stored dimensions
 * (`mediaMeta[0]`), clamped to 9:16 … 16:9 like a feed card. Null when the
 * server doesn't know them (an entry can be null, the array short or absent):
 * the caller measures the media on load instead.
 */
export function mediaMetaAspect(meta: readonly (MediaMetaEntry | null | undefined)[] | null | undefined): number | null {
  const first = Array.isArray(meta) ? meta[0] : null;
  if (!first || typeof first !== 'object') return null;
  return feedCardAspect(first.width, first.height);
}

/** The fields a one-line message preview is built from (inbox row, reply quote). */
export interface PreviewableMessage {
  body?: string | null;
  mediaUrl?: string | null;
  sharedPostId?: string | null;
  /** 'video' for a shared clip (the server normalises legacy rows). */
  sharedPostMediaType?: string | null;
  documentName?: string | null;
  deletedForEveryone?: boolean | null;
}

/**
 * The one-line label for a message — identical on every client (product rule
 * P-f): the sender's words win; otherwise a shared clip is "📹 Shared a clip",
 * any other shared post "Shared a post", a document "📎 <name>", a photo
 * "📷 Photo", and a message deleted for everyone "This message was deleted".
 * The caller adds its own "You: " prefix. The apps used to call every empty
 * body a photo, which is how a shared clip read as "photo sent / received".
 */
export function messagePreviewLabel(m: PreviewableMessage | null | undefined): string {
  if (!m) return '';
  if (m.deletedForEveryone) return 'This message was deleted';
  if (m.body) return m.body;
  if (m.sharedPostId) return m.sharedPostMediaType === 'video' ? '📹 Shared a clip' : 'Shared a post';
  // A document's file also rides in mediaUrl, so it's checked before the photo.
  if (m.documentName) return `📎 ${m.documentName}`;
  if (m.mediaUrl) return '📷 Photo';
  return '';
}

/**
 * Why a share to one person failed, as the Send screen words it (P-b): any 403
 * is exactly "This account is not accepting messages." (the recipient changed
 * who may message them after the list loaded, or blocked the sender); no
 * connection is the app's offline text; anything else is the server's own
 * message (e.g. "This post is no longer available.").
 */
export function shareFailureText(err: unknown): string {
  if (err instanceof ApiError && err.status === 403) return NOT_ACCEPTING_MESSAGES;
  if (isOfflineError(err)) return OFFLINE_MESSAGE;
  return apiErrorMessage(err);
}

/** Where a shared post opens: a clip in the Clips player (at that clip), anything else on its page. */
export function sharedPostHref(post: { id: string; mediaType?: string | null; media?: string | readonly string[] | null }): string {
  return isVideoPost(post) ? `/videos?post=${encodeURIComponent(post.id)}` : `/post/${encodeURIComponent(post.id)}`;
}
