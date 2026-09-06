import { track } from '@/lib/analytics/analytics';
import { apiDelete, apiGet, apiPost } from '@/lib/apiClient';

export interface ApiReply {
  id: string;
  postId: string;
  parentReplyId: string | null;
  userId: string;
  authorName: string;
  authorHandle: string;
  authorAvatar: string | null;
  /** Tier insignia for the reply author; null when the author is anonymised. */
  authorSubscriptionTier?: string | null;
  content: string;
  mentionedUsers: string[];
  isHidden: boolean;
  hiddenBy: string | null;
  timestamp: string;
  createdAt: number;
  likes: number;
  reposts: number;
  /** DIRECT children only — a reply is a full post with its own reply count. */
  repliesCount: number;
  isLiked: boolean;
  isReposted: boolean;
  isSaved: boolean;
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

export async function fetchReplies(
  postId: string,
  opts: { cursor?: string; limit?: number; parent?: string } = {},
): Promise<ReplyPage> {
  const params = new URLSearchParams();
  if (opts.cursor) params.set('cursor', opts.cursor);
  if (opts.limit) params.set('limit', String(opts.limit));
  // X.com model: one level per fetch. No parent → the post's direct replies;
  // with parent → that reply's direct children.
  if (opts.parent) params.set('parent', opts.parent);
  const qs = params.toString();
  return apiGet<ReplyPage>(`/posts/${encodeURIComponent(postId)}/replies${qs ? `?${qs}` : ''}`);
}

/** A single reply — used to open a reply as a full post (deep links included). */
export async function fetchReply(replyId: string): Promise<ApiReply> {
  const r = await apiGet<{ reply: ApiReply }>(`/replies/${encodeURIComponent(replyId)}`);
  return r.reply;
}

export async function createReply(postId: string, payload: CreateReplyPayload): Promise<ApiReply> {
  const r = await apiPost<{ reply: ApiReply }>(`/posts/${encodeURIComponent(postId)}/replies`, payload);
  track('reply_created', {
    post_id: postId,
    parent_id: payload.parentReplyId ?? postId,
    is_reply_to_reply: Boolean(payload.parentReplyId),
  });
  return r.reply;
}

export async function deleteReplyApi(replyId: string): Promise<void> {
  await apiDelete<{ ok: true }>(`/replies/${encodeURIComponent(replyId)}`);
}

export async function toggleReplyLikeApi(replyId: string): Promise<{ isLiked: boolean }> {
  return apiPost<{ isLiked: boolean }>(`/replies/${encodeURIComponent(replyId)}/like`);
}

/** Toggle the viewer's bookmark on a reply (a reply is a full post). */
export async function toggleReplySaveApi(replyId: string): Promise<{ isSaved: boolean }> {
  return apiPost<{ isSaved: boolean }>(`/replies/${encodeURIComponent(replyId)}/save`);
}

export async function toggleReplyRepostApi(replyId: string): Promise<{ isReposted: boolean }> {
  return apiPost<{ isReposted: boolean }>(`/replies/${encodeURIComponent(replyId)}/repost`);
}

export async function hideReplyApi(replyId: string): Promise<void> {
  await apiPost<{ ok: true }>(`/replies/${encodeURIComponent(replyId)}/hide`);
}
