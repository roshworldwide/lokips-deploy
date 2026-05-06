import { supabase } from '@/lib/supabaseClient';

export interface ApiReply {
  id: string;
  postId: string;
  parentReplyId: string | null;
  userId: string;
  authorName: string;
  authorHandle: string;
  authorAvatar: string | null;
  content: string;
  mentionedUsers: string[];
  isHidden: boolean;
  hiddenBy: string | null;
  timestamp: string;
  createdAt: number;
  likes: number;
  reposts: number;
  isLiked: boolean;
  isReposted: boolean;
}

export interface ReplyPage {
  replies: ApiReply[];
  nextCursor: string | null;
}

export interface CreateReplyPayload {
  content: string;
  parentReplyId?: string;
  mentionedUsers?: string[];
}

const REPLY_SELECT = `
  *,
  author:users!replies_user_id_fkey(id, name, username, avatar_url),
  likes:reply_likes(count),
  reposts:reply_reposts(count)
`.trim();

interface ReplyRow {
  id: string;
  post_id: string;
  parent_reply_id: string | null;
  user_id: string;
  content: string;
  mentioned_users_json: string[] | null;
  is_hidden: boolean;
  hidden_by: string | null;
  created_at: number;
  author: { id: string; name: string; username: string; avatar_url: string | null } | null;
  likes: { count: number }[];
  reposts: { count: number }[];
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

async function decorateReplyRows(rows: ReplyRow[]): Promise<ApiReply[]> {
  if (rows.length === 0) return [];
  const viewerId = await getCurrentUserId();
  let liked = new Set<string>();
  let reposted = new Set<string>();

  if (viewerId) {
    const ids = rows.map((r) => r.id);
    const [likesR, repostsR] = await Promise.all([
      supabase.from('reply_likes').select('reply_id').eq('user_id', viewerId).in('reply_id', ids),
      supabase.from('reply_reposts').select('reply_id').eq('user_id', viewerId).in('reply_id', ids),
    ]);
    liked = new Set((likesR.data ?? []).map((r: { reply_id: string }) => r.reply_id));
    reposted = new Set((repostsR.data ?? []).map((r: { reply_id: string }) => r.reply_id));
  }

  return rows.map((r): ApiReply => ({
    id: r.id,
    postId: r.post_id,
    parentReplyId: r.parent_reply_id,
    userId: r.user_id,
    authorName: r.author?.name ?? '',
    authorHandle: r.author?.username ?? '',
    authorAvatar: r.author?.avatar_url ?? null,
    content: r.content,
    mentionedUsers: Array.isArray(r.mentioned_users_json) ? r.mentioned_users_json : [],
    isHidden: r.is_hidden,
    hiddenBy: r.hidden_by,
    timestamp: relativeTime(r.created_at),
    createdAt: r.created_at,
    likes: r.likes[0]?.count ?? 0,
    reposts: r.reposts[0]?.count ?? 0,
    isLiked: liked.has(r.id),
    isReposted: reposted.has(r.id),
  }));
}

export async function fetchReplies(
  postId: string,
  opts: { cursor?: string; limit?: number } = {},
): Promise<ReplyPage> {
  const limit = opts.limit ?? 50;
  let q = supabase.from('replies').select(REPLY_SELECT).eq('post_id', postId).order('created_at', { ascending: true }).limit(limit + 1);
  if (opts.cursor) {
    const ts = Number(opts.cursor);
    if (Number.isFinite(ts)) q = q.gt('created_at', ts);
  }
  const { data, error } = await q;
  if (error) throw error;
  const rows = (data ?? []) as unknown as ReplyRow[];
  const trimmed = rows.slice(0, limit);
  const replies = await decorateReplyRows(trimmed);
  const nextCursor = rows.length > limit && trimmed.length > 0
    ? String(trimmed[trimmed.length - 1].created_at)
    : null;
  return { replies, nextCursor };
}

export async function createReply(postId: string, payload: CreateReplyPayload): Promise<ApiReply> {
  const viewerId = await getCurrentUserId();
  if (!viewerId) throw new Error('Not authenticated');
  const id = `rpl_${Date.now().toString(36)}_${Math.random().toString(16).slice(2, 14)}`;
  const insertRow = {
    id,
    post_id: postId,
    parent_reply_id: payload.parentReplyId ?? null,
    user_id: viewerId,
    content: payload.content,
    mentioned_users_json: payload.mentionedUsers ?? [],
    created_at: Date.now(),
  };
  const { data, error } = await supabase.from('replies').insert(insertRow).select(REPLY_SELECT).single();
  if (error) throw error;
  const decorated = await decorateReplyRows([data as unknown as ReplyRow]);
  return decorated[0];
}

export async function deleteReplyApi(replyId: string): Promise<void> {
  const { error } = await supabase.from('replies').delete().eq('id', replyId);
  if (error) throw error;
}

export async function toggleReplyLikeApi(replyId: string): Promise<{ isLiked: boolean }> {
  const viewerId = await getCurrentUserId();
  if (!viewerId) throw new Error('Not authenticated');
  const { data: existing } = await supabase.from('reply_likes').select('reply_id').match({ reply_id: replyId, user_id: viewerId }).maybeSingle();
  if (existing) {
    await supabase.from('reply_likes').delete().match({ reply_id: replyId, user_id: viewerId });
    return { isLiked: false };
  } else {
    await supabase.from('reply_likes').insert({ reply_id: replyId, user_id: viewerId, created_at: Date.now() });
    return { isLiked: true };
  }
}

export async function toggleReplyRepostApi(replyId: string): Promise<{ isReposted: boolean }> {
  const viewerId = await getCurrentUserId();
  if (!viewerId) throw new Error('Not authenticated');
  const { data: existing } = await supabase.from('reply_reposts').select('reply_id').match({ reply_id: replyId, user_id: viewerId }).maybeSingle();
  if (existing) {
    await supabase.from('reply_reposts').delete().match({ reply_id: replyId, user_id: viewerId });
    return { isReposted: false };
  } else {
    await supabase.from('reply_reposts').insert({ reply_id: replyId, user_id: viewerId, created_at: Date.now() });
    return { isReposted: true };
  }
}

export async function hideReplyApi(replyId: string): Promise<void> {
  const viewerId = await getCurrentUserId();
  if (!viewerId) throw new Error('Not authenticated');
  const { error } = await supabase
    .from('replies')
    .update({ is_hidden: true, hidden_by: viewerId })
    .eq('id', replyId);
  if (error) throw error;
}
