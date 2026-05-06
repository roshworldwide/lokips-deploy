import type { Post } from '@/lib/index';
import { supabase } from '@/lib/supabaseClient';

export interface ApiPost {
  id: string;
  userId: string;
  authorName: string;
  authorHandle: string;
  authorAvatar: string | null;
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

// ─── Helpers ────────────────────────────────────────────────────────────────

const POST_SELECT = `
  *,
  author:users!posts_user_id_fkey(id, name, username, avatar_url, is_verified),
  likes:post_likes(count),
  reposts:post_reposts(count),
  comments:replies(count),
  shares:post_shares(count),
  impressions:post_impressions(count)
`.trim();

export const POSTS_SELECT = POST_SELECT;

export interface PostRow {
  id: string;
  user_id: string;
  content: string;
  media_json: string[] | null;
  media_type: 'image' | 'video' | null;
  hashtags_json: string[] | null;
  club_id: string | null;
  thread_id: string | null;
  parent_id: string | null;
  is_thread_head: boolean;
  reply_permission: 'everyone' | 'following' | 'mentioned' | 'verified';
  created_at: number;
  deleted_at: number | null;
  author: { id: string; name: string; username: string; avatar_url: string | null; is_verified: boolean } | null;
  likes: { count: number }[];
  reposts: { count: number }[];
  comments: { count: number }[];
  shares: { count: number }[];
  impressions: { count: number }[];
}

function relativeTime(ms: number): string {
  const diff = Date.now() - ms;
  const sec = Math.floor(diff / 1000);
  if (sec < 60) return `${sec}s`;
  const min = Math.floor(sec / 60);
  if (min < 60) return `${min}m`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return `${hr}h`;
  const days = Math.floor(hr / 24);
  if (days < 7) return `${days}d`;
  return new Date(ms).toLocaleDateString();
}

async function getCurrentUserId(): Promise<string | null> {
  const { data } = await supabase.auth.getUser();
  if (!data.user) return null;
  const { data: row } = await supabase.from('users').select('id').eq('auth_id', data.user.id).maybeSingle();
  return (row as { id: string } | null)?.id ?? null;
}

/** Decorate raw rows with viewer-specific isLiked/isReposted/isSaved flags. */
export async function decorateRows(rows: PostRow[]): Promise<ApiPost[]> {
  if (rows.length === 0) return [];
  const viewerId = await getCurrentUserId();
  let liked = new Set<string>();
  let reposted = new Set<string>();
  let saved = new Set<string>();

  if (viewerId) {
    const ids = rows.map((r) => r.id);
    const [likesR, repostsR, savesR] = await Promise.all([
      supabase.from('post_likes').select('post_id').eq('user_id', viewerId).in('post_id', ids),
      supabase.from('post_reposts').select('post_id').eq('user_id', viewerId).in('post_id', ids),
      supabase.from('post_saves').select('post_id').eq('user_id', viewerId).in('post_id', ids),
    ]);
    liked = new Set((likesR.data ?? []).map((r: { post_id: string }) => r.post_id));
    reposted = new Set((repostsR.data ?? []).map((r: { post_id: string }) => r.post_id));
    saved = new Set((savesR.data ?? []).map((r: { post_id: string }) => r.post_id));
  }

  return rows.map((r): ApiPost => ({
    id: r.id,
    userId: r.user_id,
    authorName: r.author?.name ?? '',
    authorHandle: r.author?.username ?? '',
    authorAvatar: r.author?.avatar_url ?? null,
    content: r.content,
    media: Array.isArray(r.media_json) ? r.media_json : [],
    mediaType: r.media_type,
    hashtags: Array.isArray(r.hashtags_json) ? r.hashtags_json : [],
    clubId: r.club_id,
    threadId: r.thread_id,
    parentId: r.parent_id,
    isThreadHead: r.is_thread_head,
    replySettings: { permission: r.reply_permission, canChange: viewerId === r.user_id },
    timestamp: relativeTime(r.created_at),
    createdAt: r.created_at,
    likes: r.likes[0]?.count ?? 0,
    reposts: r.reposts[0]?.count ?? 0,
    comments: r.comments[0]?.count ?? 0,
    shares: r.shares[0]?.count ?? 0,
    impressions: r.impressions[0]?.count ?? 0,
    isLiked: liked.has(r.id),
    isReposted: reposted.has(r.id),
    isSaved: saved.has(r.id),
  }));
}

export function adaptApiPost(p: ApiPost): Post {
  const media: string | string[] | null = p.media.length === 0 ? null : p.media.length === 1 ? p.media[0] : p.media;
  return {
    id: p.id,
    userId: p.userId,
    authorName: p.authorName,
    authorHandle: p.authorHandle,
    authorAvatar: p.authorAvatar,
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

// ─── Cursor helpers ─────────────────────────────────────────────────────────
function encodeCursor(createdAt: number, id: string): string {
  return btoa(`${createdAt}_${id}`).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function decodeCursor(c?: string): { createdAt: number; id: string } | null {
  if (!c) return null;
  try {
    const padded = c.replace(/-/g, '+').replace(/_/g, '/') + '=='.slice((c.length * 3) % 4);
    const raw = atob(padded);
    const idx = raw.indexOf('_');
    if (idx < 0) return null;
    return { createdAt: Number(raw.slice(0, idx)), id: raw.slice(idx + 1) };
  } catch {
    return null;
  }
}

// ─── Public API ─────────────────────────────────────────────────────────────

export async function fetchFeed(opts: { cursor?: string; limit?: number } = {}): Promise<PostPage> {
  const limit = opts.limit ?? 20;
  let q = supabase.from('posts').select(POST_SELECT).is('deleted_at', null).order('created_at', { ascending: false }).limit(limit + 1);
  const cur = decodeCursor(opts.cursor);
  if (cur) q = q.lt('created_at', cur.createdAt);
  const { data, error } = await q;
  if (error) throw error;
  const rows = (data ?? []) as unknown as PostRow[];
  const trimmed = rows.slice(0, limit);
  const apiPosts = await decorateRows(trimmed);
  const nextCursor = rows.length > limit && trimmed.length > 0
    ? encodeCursor(trimmed[trimmed.length - 1].created_at, trimmed[trimmed.length - 1].id)
    : null;
  return { posts: apiPosts.map(adaptApiPost), nextCursor };
}

export async function fetchFollowingFeed(opts: { cursor?: string; limit?: number } = {}): Promise<PostPage> {
  const viewerId = await getCurrentUserId();
  if (!viewerId) return { posts: [], nextCursor: null };

  const { data: follows } = await supabase
    .from('follows')
    .select('followed_id')
    .eq('follower_id', viewerId)
    .eq('status', 'accepted');
  const followedIds = (follows ?? []).map((r: { followed_id: string }) => r.followed_id);
  if (followedIds.length === 0) return { posts: [], nextCursor: null };

  const limit = opts.limit ?? 20;
  let q = supabase.from('posts').select(POST_SELECT).is('deleted_at', null).in('user_id', followedIds).order('created_at', { ascending: false }).limit(limit + 1);
  const cur = decodeCursor(opts.cursor);
  if (cur) q = q.lt('created_at', cur.createdAt);
  const { data, error } = await q;
  if (error) throw error;
  const rows = (data ?? []) as unknown as PostRow[];
  const trimmed = rows.slice(0, limit);
  const apiPosts = await decorateRows(trimmed);
  const nextCursor = rows.length > limit && trimmed.length > 0
    ? encodeCursor(trimmed[trimmed.length - 1].created_at, trimmed[trimmed.length - 1].id)
    : null;
  return { posts: apiPosts.map(adaptApiPost), nextCursor };
}

export async function fetchTrendingFeed(opts: { limit?: number } = {}): Promise<Post[]> {
  // Approximation of the previous engagement-weighted last-48h ranking.
  // Server-side ranking would require a DB function; this client-side approx orders by recency
  // and lets the trigger-fed `likes` count surface engagement when present.
  const since = Date.now() - 48 * 60 * 60 * 1000;
  const { data, error } = await supabase
    .from('posts')
    .select(POST_SELECT)
    .is('deleted_at', null)
    .gte('created_at', since)
    .order('created_at', { ascending: false })
    .limit(opts.limit ?? 50);
  if (error) throw error;
  const rows = (data ?? []) as unknown as PostRow[];
  const apiPosts = await decorateRows(rows);
  return apiPosts.map(adaptApiPost);
}

export async function fetchPostsByUser(userId: string, opts: { cursor?: string; limit?: number } = {}): Promise<PostPage> {
  const limit = opts.limit ?? 20;
  let q = supabase.from('posts').select(POST_SELECT).is('deleted_at', null).eq('user_id', userId).order('created_at', { ascending: false }).limit(limit + 1);
  const cur = decodeCursor(opts.cursor);
  if (cur) q = q.lt('created_at', cur.createdAt);
  const { data, error } = await q;
  if (error) throw error;
  const rows = (data ?? []) as unknown as PostRow[];
  const trimmed = rows.slice(0, limit);
  const apiPosts = await decorateRows(trimmed);
  const nextCursor = rows.length > limit && trimmed.length > 0
    ? encodeCursor(trimmed[trimmed.length - 1].created_at, trimmed[trimmed.length - 1].id)
    : null;
  return { posts: apiPosts.map(adaptApiPost), nextCursor };
}

export async function fetchPostsByHashtag(tag: string, opts: { limit?: number } = {}): Promise<Post[]> {
  const t = tag.replace(/^#/, '');
  // hashtags_json is JSONB; use the @> contains operator via .contains()
  const { data, error } = await supabase
    .from('posts')
    .select(POST_SELECT)
    .is('deleted_at', null)
    .or(`hashtags_json.cs.["#${t}"],hashtags_json.cs.["${t}"]`)
    .order('created_at', { ascending: false })
    .limit(opts.limit ?? 50);
  if (error) throw error;
  const rows = (data ?? []) as unknown as PostRow[];
  const apiPosts = await decorateRows(rows);
  return apiPosts.map(adaptApiPost);
}

export async function fetchSavedPosts(opts: { limit?: number } = {}): Promise<Post[]> {
  const viewerId = await getCurrentUserId();
  if (!viewerId) return [];
  const { data: saves, error: savesErr } = await supabase
    .from('post_saves')
    .select('post_id, saved_at')
    .eq('user_id', viewerId)
    .order('saved_at', { ascending: false })
    .limit(opts.limit ?? 50);
  if (savesErr) throw savesErr;
  const ids = (saves ?? []).map((r: { post_id: string }) => r.post_id);
  if (ids.length === 0) return [];

  const { data, error } = await supabase.from('posts').select(POST_SELECT).is('deleted_at', null).in('id', ids);
  if (error) throw error;
  const rows = (data ?? []) as unknown as PostRow[];
  const apiPosts = await decorateRows(rows);
  // Preserve save order
  const order = new Map(ids.map((id: string, i: number) => [id, i]));
  apiPosts.sort((a, b) => (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0));
  return apiPosts.map(adaptApiPost);
}

export async function fetchPost(id: string): Promise<Post> {
  const { data, error } = await supabase.from('posts').select(POST_SELECT).eq('id', id).is('deleted_at', null).single();
  if (error) throw error;
  const apiPosts = await decorateRows([data as unknown as PostRow]);
  return adaptApiPost(apiPosts[0]);
}

export async function createPost(payload: CreatePostPayload): Promise<Post> {
  const viewerId = await getCurrentUserId();
  if (!viewerId) throw new Error('Not authenticated');

  const id = `pst_${Date.now().toString(36)}_${Math.random().toString(16).slice(2, 14)}`;
  const now = Date.now();
  const insertRow = {
    id,
    user_id: viewerId,
    content: payload.content,
    media_json: payload.media ?? [],
    media_type: payload.mediaType ?? null,
    hashtags_json: extractHashtags(payload.content),
    club_id: payload.clubId ?? null,
    thread_id: payload.threadId ?? null,
    parent_id: payload.parentId ?? null,
    is_thread_head: payload.isThreadHead ?? !payload.parentId,
    reply_permission: payload.replyPermission ?? 'everyone',
    created_at: now,
  };
  const { data, error } = await supabase.from('posts').insert(insertRow).select(POST_SELECT).single();
  if (error) throw error;
  const apiPosts = await decorateRows([data as unknown as PostRow]);
  return adaptApiPost(apiPosts[0]);
}

function extractHashtags(content: string): string[] {
  const matches = content.match(/#[\w]+/g);
  if (!matches) return [];
  return Array.from(new Set(matches.map((t) => t.toLowerCase())));
}

export async function updatePostApi(id: string, payload: UpdatePostPayload): Promise<Post> {
  const updates: Record<string, unknown> = {};
  if (payload.content !== undefined) {
    updates.content = payload.content;
    updates.hashtags_json = extractHashtags(payload.content);
  }
  if (payload.media !== undefined) updates.media_json = payload.media;
  if (payload.replyPermission !== undefined) updates.reply_permission = payload.replyPermission;

  const { data, error } = await supabase.from('posts').update(updates).eq('id', id).select(POST_SELECT).single();
  if (error) throw error;
  const apiPosts = await decorateRows([data as unknown as PostRow]);
  return adaptApiPost(apiPosts[0]);
}

export async function deletePostApi(id: string): Promise<void> {
  // Soft delete via deleted_at; matches previous backend semantics.
  const { error } = await supabase.from('posts').update({ deleted_at: Date.now() }).eq('id', id);
  if (error) throw error;
}

// ─── Engagement actions (notifications fire via DB triggers) ────────────────

export async function likePost(id: string): Promise<void> {
  const viewerId = await getCurrentUserId();
  if (!viewerId) throw new Error('Not authenticated');
  const { error } = await supabase.from('post_likes').upsert(
    { post_id: id, user_id: viewerId, created_at: Date.now() },
    { onConflict: 'post_id,user_id' },
  );
  if (error) throw error;
}

export async function unlikePost(id: string): Promise<void> {
  const viewerId = await getCurrentUserId();
  if (!viewerId) throw new Error('Not authenticated');
  const { error } = await supabase.from('post_likes').delete().match({ post_id: id, user_id: viewerId });
  if (error) throw error;
}

export async function savePost(id: string): Promise<void> {
  const viewerId = await getCurrentUserId();
  if (!viewerId) throw new Error('Not authenticated');
  const { error } = await supabase.from('post_saves').upsert(
    { post_id: id, user_id: viewerId, saved_at: Date.now() },
    { onConflict: 'post_id,user_id' },
  );
  if (error) throw error;
}

export async function unsavePost(id: string): Promise<void> {
  const viewerId = await getCurrentUserId();
  if (!viewerId) throw new Error('Not authenticated');
  const { error } = await supabase.from('post_saves').delete().match({ post_id: id, user_id: viewerId });
  if (error) throw error;
}

export async function repostPost(id: string): Promise<void> {
  const viewerId = await getCurrentUserId();
  if (!viewerId) throw new Error('Not authenticated');
  const { error } = await supabase.from('post_reposts').upsert(
    { post_id: id, user_id: viewerId, created_at: Date.now() },
    { onConflict: 'post_id,user_id' },
  );
  if (error) throw error;
}

export async function unrepostPost(id: string): Promise<void> {
  const viewerId = await getCurrentUserId();
  if (!viewerId) throw new Error('Not authenticated');
  const { error } = await supabase.from('post_reposts').delete().match({ post_id: id, user_id: viewerId });
  if (error) throw error;
}

export async function sharePost(id: string, channel?: string): Promise<void> {
  const viewerId = await getCurrentUserId();
  try {
    await supabase.from('post_shares').insert({ post_id: id, user_id: viewerId, channel: channel ?? null, created_at: Date.now() });
  } catch {
    /* fire-and-forget */
  }
}

export async function logImpression(id: string): Promise<void> {
  const viewerId = await getCurrentUserId();
  try {
    await supabase.from('post_impressions').insert({ post_id: id, user_id: viewerId, ts: Date.now() });
  } catch {
    /* fire-and-forget */
  }
}
