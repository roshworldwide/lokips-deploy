import type { Post } from '@/lib/index';
import { apiDelete, apiGet, apiPatch, apiPost } from '@/lib/apiClient';
import { mediaMetaFor } from '@/lib/mediaMeasure';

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
  /** Parallel to `media` (migration 050); [] when unknown. Absent on old servers. */
  mediaMeta?: ({ width?: number | null; height?: number | null; duration?: number | null } | null)[];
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
  /**
   * Social feed only (`GET /feed` without `contentType=video`): the server's
   * clock (epoch ms) when it built this batch. The "N new posts" pill asks
   * `GET /feed/new?since=<servedAt>`, and its refresh passes it back as `since`.
   * Absent on servers that predate the pill (2026-10-03).
   */
  servedAt?: number;
}

/** `GET /feed/new`: unseen posts that went live after `since` (not the viewer's own). */
export interface NewPostsSummary {
  count: number;
  /** Up to three of their authors, newest post first — the pill's avatars. */
  authors: { id: string; name: string; username: string; avatar: string | null }[];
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
    mediaMeta: Array.isArray(p.mediaMeta) ? p.mediaMeta : undefined,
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
 * The backend `/feed`. Without `contentType` (or `social`) it is the social
 * feed: ONE server-built batch of ≤20 (followed → trending → everyone else),
 * stamped with `servedAt`; `since` (a previous `servedAt`) puts the unseen
 * posts that went live after it first — the "N new posts" pill's refresh.
 * `contentType: 'video'` is the endless Clips stream (cursor-paged; no cursor =
 * a new random session, unplayed clips first).
 */
export async function fetchFeed(
  opts: { cursor?: string; limit?: number; contentType?: 'social' | 'video'; since?: number } = {},
): Promise<PostPage> {
  const r = await apiGet<{ posts: ApiPost[]; nextCursor: string | null; servedAt?: number }>(`/feed${qs(opts)}`);
  return {
    posts: r.posts.map(adaptApiPost),
    nextCursor: r.nextCursor,
    ...(typeof r.servedAt === 'number' ? { servedAt: r.servedAt } : {}),
  };
}

/**
 * `GET /feed/new?since=<servedAt>` — how many unseen posts went live after the
 * viewer's feed was served, and up to three of their authors. Polled by the
 * Social page for its "N new posts" pill.
 */
export async function fetchNewPostsSummary(since: number): Promise<NewPostsSummary> {
  const r = await apiGet<Partial<NewPostsSummary>>(`/feed/new${qs({ since })}`);
  return {
    count: typeof r.count === 'number' && r.count > 0 ? r.count : 0,
    authors: Array.isArray(r.authors) ? r.authors.slice(0, 3) : [],
  };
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
  // Media spec §2. Attached here rather than in each composer: the dimensions
  // are already keyed by the URL the upload returned, so this is the one place
  // that sees the final `media` array and can align them index-for-index.
  // Omitted entirely when nothing was measured, so an unmeasured post sends
  // exactly the payload it sent before this existed.
  const media = (payload as { media?: unknown }).media;
  const mediaMeta = Array.isArray(media) ? mediaMetaFor(media as string[]) : undefined;
  const body = mediaMeta ? { ...payload, mediaMeta } : payload;
  const r = await apiPost<{ post: ApiPost }>('/posts', body);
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
