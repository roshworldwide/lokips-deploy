import { track } from '@/lib/analytics/analytics';
import type { Post } from '@/lib/index';
import { apiDelete, apiGet, apiPatch, apiPost } from '@/lib/apiClient';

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
 * The backend `/feed` is the personalized feed (followed users → interest-
 * matched → recent fallback, ranked server-side). `contentType: 'video'`
 * returns only video posts in that same priority order — this is what the
 * Videos page uses; omit it for the mixed social feed.
 */
export async function fetchFeed(
  opts: { cursor?: string; limit?: number; contentType?: 'social' | 'video' } = {},
): Promise<PostPage> {
  const r = await apiGet<{ posts: ApiPost[]; nextCursor: string | null }>(`/feed${qs(opts)}`);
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
  // Spec vocabulary: text / image / video / quote. Quoting is a separate
  // endpoint (repostPost) rather than a field on CreatePostPayload, so
  // 'quote' is unreachable here by design, not by omission.
  const type = payload.mediaType === 'video' ? 'video'
    : payload.mediaType === 'image' ? 'image'
    : 'text';
  track('post_created', { type });
  if (payload.clubId) track('club_post_created', { club_id: payload.clubId });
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
  // After the server confirms, not on the optimistic flip: a like that fails
  // and rolls back in the UI must not be counted.
  await apiPost<{ isLiked: boolean }>(`/posts/${encodeURIComponent(id)}/like`);
  track('post_liked', { post_id: id });
}
export async function unlikePost(id: string): Promise<void> {
  await apiDelete<{ isLiked: boolean }>(`/posts/${encodeURIComponent(id)}/like`);
  track('post_unliked', { post_id: id });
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

export async function logImpression(id: string): Promise<void> {
  try {
    await apiPost(`/posts/${encodeURIComponent(id)}/impression`);
  } catch {
    /* fire-and-forget */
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
