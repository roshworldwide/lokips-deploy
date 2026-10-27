import type { Post } from '@/lib/index';
import { ApiError, apiDelete, apiGet, apiPatch, apiPost } from '@/lib/apiClient';
import { mutedWordsParam } from '@/lib/mutedWords';

export interface ApiPost {
  id: string;
  userId: string;
  authorName: string;
  authorHandle: string;
  authorAvatar: string | null;
  authorSubscriptionTier?: string;
  content: string;
  media: string[];
  mediaType: 'image' | 'video' | null;
  hashtags: string[];
  clubId: string | null;
  threadId: string | null;
  parentId: string | null;
  isThreadHead: boolean;
  replySettings: { permission: 'everyone' | 'following' | 'mentioned' | 'verified'; canChange: boolean };
  timestamp: string;
  createdAt: number;
  likes: number;
  reposts: number;
  comments: number;
  shares: number;
  impressions: number;
  isLiked: boolean;
  isReposted: boolean;
  isSaved: boolean;
  /** Epoch millis (UTC) the post goes live, or null when already live. */
  scheduledAt?: number | null;
  isScheduled?: boolean;
}

export interface PostPage {
  posts: Post[];
  nextCursor: string | null;
}

export interface CreatePostPayload {
  content: string;
  media?: string[];
  mediaType?: 'image' | 'video';
  clubId?: string;
  threadId?: string;
  parentId?: string;
  isThreadHead?: boolean;
  replyPermission?: 'everyone' | 'following' | 'mentioned' | 'verified';
  /** Epoch millis (UTC). Omit / past instant = publish immediately. */
  scheduledAt?: number;
}

export interface UpdatePostPayload {
  content?: string;
  media?: string[];
  replyPermission?: 'everyone' | 'following' | 'mentioned' | 'verified';
  /** `null` publishes a scheduled post immediately. */
  scheduledAt?: number | null;
}

/** Translate API → legacy frontend Post. */
export function adaptApiPost(p: ApiPost): Post {
  const media: string | string[] | null = p.media.length === 0 ? null : p.media.length === 1 ? p.media[0] : p.media;
  return {
    id: p.id,
    userId: p.userId,
    authorName: p.authorName,
    authorHandle: p.authorHandle,
    authorAvatar: p.authorAvatar,
    authorSubscriptionTier: p.authorSubscriptionTier,
    content: p.content,
    media,
    mediaType: p.mediaType ?? undefined,
    likes: p.likes,
    reposts: p.reposts,
    comments: p.comments,
    shares: p.shares,
    impressions: p.impressions,
    timestamp: p.timestamp,
    isLiked: p.isLiked,
    isReposted: p.isReposted,
    isSaved: p.isSaved,
    likedBy: [],
    repostedBy: [],
    savedBy: [],
    hashtags: p.hashtags,
    threadId: p.threadId ?? undefined,
    parentId: p.parentId ?? null,
    isThreadHead: p.isThreadHead,
    clubId: p.clubId ?? undefined,
    isClubPost: !!p.clubId,
    replySettings: p.replySettings,
    images: p.mediaType === 'image' ? p.media : undefined,
    videos: p.mediaType === 'video' ? p.media : undefined,
    scheduledAt: p.scheduledAt ?? null,
    isScheduled: p.isScheduled ?? false,
  };
}

function qs(params: Record<string, string | number | undefined>): string {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null && v !== '') sp.set(k, String(v));
  }
  const s = sp.toString();
  return s ? `?${s}` : '';
}

/**
 * The backend `/feed`, built and ordered server-side.
 *
 * Social feed (no `contentType`): ONE feed of at most 20 posts per request
 * (unseen posts from followed accounts → trending topics → everyone else),
 * always with `nextCursor: null`. The user refreshes for a new feed; there is
 * no load-more (a cursor request returns an empty page).
 *
 * `contentType: 'video'`: the Videos page. Keeps cursor paging — unseen videos
 * first, authors scattered — so pass `cursor` to continue scrolling.
 *
 * "Seen" is whatever the app reported through `logImpression`.
 *
 * Every request carries the viewer's muted words (Settings → Muted Words) as
 * `muted`, so the server leaves out posts containing them.
 */
export async function fetchFeed(
  opts: { cursor?: string; limit?: number; contentType?: 'social' | 'video' } = {},
): Promise<PostPage> {
  type FeedResponse = { posts: ApiPost[]; nextCursor: string | null };
  const muted = mutedWordsParam();
  let r: FeedResponse;
  try {
    r = await apiGet<FeedResponse>(`/feed${qs({ ...opts, muted })}`);
  } catch (err) {
    // A server from before `muted` existed rejects any query key it doesn't
    // know (400). Ask again without it rather than show no feed at all.
    if (!muted || !(err instanceof ApiError) || err.status !== 400) throw err;
    r = await apiGet<FeedResponse>(`/feed${qs(opts)}`);
  }
  return { posts: r.posts.map(adaptApiPost), nextCursor: r.nextCursor };
}

export async function fetchFollowingFeed(
  opts: { cursor?: string; limit?: number; contentType?: 'social' | 'video' } = {},
): Promise<PostPage> {
  const r = await apiGet<{ posts: ApiPost[]; nextCursor: string | null }>(`/feed/following${qs(opts)}`);
  return { posts: r.posts.map(adaptApiPost), nextCursor: r.nextCursor };
}

export async function fetchTrendingFeed(opts: { limit?: number } = {}): Promise<Post[]> {
  const r = await apiGet<{ posts: ApiPost[] }>(`/feed/trending${qs(opts)}`);
  return r.posts.map(adaptApiPost);
}

/** GET /posts/news — posts tagged with news-ish hashtags, paged (same shape as /feed). */
export async function fetchNewsPosts(opts: { cursor?: string; limit?: number } = {}): Promise<PostPage> {
  const r = await apiGet<{ posts: ApiPost[]; nextCursor: string | null }>(`/posts/news${qs(opts)}`);
  return { posts: r.posts.map(adaptApiPost), nextCursor: r.nextCursor };
}

export async function fetchPostsByUser(userId: string, opts: { cursor?: string; limit?: number } = {}): Promise<PostPage> {
  const r = await apiGet<{ posts: ApiPost[]; nextCursor: string | null }>(
    `/posts/by-user/${encodeURIComponent(userId)}${qs(opts)}`,
  );
  return { posts: r.posts.map(adaptApiPost), nextCursor: r.nextCursor };
}

export async function fetchPostsByHashtag(tag: string, opts: { limit?: number } = {}): Promise<Post[]> {
  const t = tag.replace(/^#/, '');
  const r = await apiGet<{ posts: ApiPost[] }>(`/posts/by-hashtag/${encodeURIComponent(t)}${qs(opts)}`);
  return r.posts.map(adaptApiPost);
}

export async function fetchSavedPosts(opts: { limit?: number } = {}): Promise<Post[]> {
  const r = await apiGet<{ posts: ApiPost[] }>(`/posts/saved${qs(opts)}`);
  return r.posts.map(adaptApiPost);
}

/** The caller's queued (not-yet-live) posts, soonest first. */
export async function fetchScheduledPosts(): Promise<Post[]> {
  const r = await apiGet<{ posts: ApiPost[]; nextCursor: string | null }>('/posts/scheduled');
  return r.posts.map(adaptApiPost);
}

export async function fetchPost(id: string): Promise<Post> {
  const r = await apiGet<{ post: ApiPost }>(`/posts/${encodeURIComponent(id)}`);
  return adaptApiPost(r.post);
}

export async function createPost(payload: CreatePostPayload): Promise<Post> {
  const r = await apiPost<{ post: ApiPost }>('/posts', payload);
  return adaptApiPost(r.post);
}

export async function updatePostApi(id: string, payload: UpdatePostPayload): Promise<Post> {
  const r = await apiPatch<{ post: ApiPost }>(`/posts/${encodeURIComponent(id)}`, payload);
  return adaptApiPost(r.post);
}

export async function deletePostApi(id: string): Promise<void> {
  await apiDelete<{ ok: true }>(`/posts/${encodeURIComponent(id)}`);
}

// ─── Engagement ────────────────────────────────────────────────────────────

export async function likePost(id: string): Promise<void> {
  await apiPost<{ isLiked: boolean }>(`/posts/${encodeURIComponent(id)}/like`);
}
export async function unlikePost(id: string): Promise<void> {
  await apiDelete<{ isLiked: boolean }>(`/posts/${encodeURIComponent(id)}/like`);
}
export async function savePost(id: string): Promise<void> {
  await apiPost<{ isSaved: boolean }>(`/posts/${encodeURIComponent(id)}/save`);
}
export async function unsavePost(id: string): Promise<void> {
  await apiDelete<{ isSaved: boolean }>(`/posts/${encodeURIComponent(id)}/save`);
}
export async function repostPost(id: string): Promise<void> {
  await apiPost<{ isReposted: boolean }>(`/posts/${encodeURIComponent(id)}/repost`);
}
export async function unrepostPost(id: string): Promise<void> {
  await apiDelete<{ isReposted: boolean }>(`/posts/${encodeURIComponent(id)}/repost`);
}

export async function sharePost(id: string, channel?: string): Promise<void> {
  try {
    await apiPost(`/posts/${encodeURIComponent(id)}/share`, { channel });
  } catch {
    /* fire-and-forget */
  }
}

/** What became of an impression: taken, worth sending again later, or turned down for good. */
export type ImpressionResult = 'ok' | 'retry' | 'drop';

/**
 * Tell the server the viewer was shown this post. Resolves `'retry'` when it
 * didn't take for a reason that passes (offline, rate-limited (429), a 5xx)
 * so the caller can try again later: the feeds are built from posts the
 * viewer hasn't been shown, so a lost impression brings the post back. Any
 * other 4xx (a deleted post, a malformed id) resolves `'drop'`: sending it
 * again can't succeed. Callers go through `@/lib/impressions`.
 */
export async function logImpression(id: string): Promise<ImpressionResult> {
  try {
    await apiPost(`/posts/${encodeURIComponent(id)}/impression`);
    return 'ok';
  } catch (err) {
    // Network errors surface as status 0.
    const status = err instanceof ApiError ? err.status : 0;
    return status >= 400 && status < 500 && status !== 429 ? 'drop' : 'retry';
  }
}

/** Pin this post to the author's profile (replaces any previous pin). */
export async function pinPost(id: string): Promise<void> {
  await apiPost(`/posts/${encodeURIComponent(id)}/pin`);
}

export async function unpinPost(id: string): Promise<void> {
  await apiDelete(`/posts/${encodeURIComponent(id)}/pin`);
}

/** Report a post to the Lokips moderation team. */
export async function reportPost(id: string, reason: string, details?: string): Promise<void> {
  await apiPost(`/posts/${encodeURIComponent(id)}/report`, { reason, ...(details ? { details } : {}) });
}
