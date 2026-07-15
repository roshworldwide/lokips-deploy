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
}

export interface UpdatePostPayload {
  content?: string;
  media?: string[];
  replyPermission?: 'everyone' | 'following' | 'mentioned' | 'verified';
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

export async function fetchFeed(opts: { cursor?: string; limit?: number } = {}): Promise<PostPage> {
  const r = await apiGet<{ posts: ApiPost[]; nextCursor: string | null }>(`/feed${qs(opts)}`);
  return { posts: r.posts.map(adaptApiPost), nextCursor: r.nextCursor };
}

export async function fetchFollowingFeed(opts: { cursor?: string; limit?: number } = {}): Promise<PostPage> {
  const r = await apiGet<{ posts: ApiPost[]; nextCursor: string | null }>(`/feed/following${qs(opts)}`);
  return { posts: r.posts.map(adaptApiPost), nextCursor: r.nextCursor };
}

export async function fetchTrendingFeed(opts: { limit?: number } = {}): Promise<Post[]> {
  const r = await apiGet<{ posts: ApiPost[] }>(`/feed/trending${qs(opts)}`);
  return r.posts.map(adaptApiPost);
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

export async function logImpression(id: string): Promise<void> {
  try {
    await apiPost(`/posts/${encodeURIComponent(id)}/impression`);
  } catch {
    /* fire-and-forget */
  }
}
