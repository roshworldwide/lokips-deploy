import { apiGet, apiPost } from '@/lib/apiClient';
import type { MediaMetaEntry } from '@/lib/sharedPost';

export interface ConversationParticipant {
  id: string;
  name: string;
  username: string;
  avatar: string | null;
  /** Epoch-ms of this participant's last inbox/thread fetch — the "delivered"
   *  watermark for messages sent TO them. 0/absent on older backends. */
  lastDeliveredAt?: number;
}

export interface ConversationLastMessage {
  body: string;
  senderId: string;
  createdAt: number;
  /** Additive (2026-10-04), absent on older servers — they let the inbox label
   *  a body-less message instead of showing nothing. */
  mediaUrl?: string | null;
  sharedPostId?: string | null;
  /** The shared post's mediaType ('video', 'image'); null when nothing was
   *  shared or the post has since been deleted. Normalised server-side for
   *  legacy rows with no stored type (a clip is 'video' by its file). */
  sharedPostMediaType?: string | null;
  /** Additive (2026-10-05): a tombstone ("This message was deleted") — body
   *  is '' and the media/share fields are null. */
  deletedForEveryone?: boolean;
  /** Additive (2026-10-05): the file name when the message is a document. */
  documentName?: string | null;
}

export interface ApiConversation {
  id: string;
  createdAt: number;
  lastMessageAt: number;
  unreadCount: number;
  participants: ConversationParticipant[];
  lastMessage: ConversationLastMessage | null;
}

export interface ApiMessage {
  id: string;
  conversationId: string;
  senderId: string;
  body: string;
  mediaUrl: string | null;
  document: { name: string; size: number } | null;
  replyTo: string | null;
  createdAt: number;
  readAt: number | null;
  /** Tombstoned by "delete for everyone" — render "This message was deleted". */
  deletedForEveryone?: boolean;
  /** Share spec §3. Both null = nothing shared; id + null object = post deleted since. */
  sharedPostId?: string | null;
  sharedPost?: SharedPost | null;
}

export interface SharedPost {
  id: string;
  media: string[];
  mediaType: string | null;
  content: string;
  author: { id: string; username: string; name: string; avatar: string | null } | null;
  /** Additive (2026-10-05): per-item `{ width, height, duration? }` parallel to
   *  `media` (entries may be null; [] when unknown) — sizes the card before
   *  the media loads. */
  mediaMeta?: (MediaMetaEntry | null)[];
}

export interface ShareRecipient {
  id: string;
  name: string;
  username: string;
  avatar: string | null;
  isVerified?: boolean;
  /** They follow the sender — the list puts these first. */
  followsMe?: boolean;
}

/** "Search people" list — eligibility-filtered, followers first. Not /search. */
export async function fetchShareRecipients(
  opts: { q?: string; cursor?: string | null } = {},
): Promise<{ recipients: ShareRecipient[]; nextCursor: string | null }> {
  const params = new URLSearchParams({ limit: '30' });
  if (opts.q?.trim()) params.set('q', opts.q.trim());
  if (opts.cursor) params.set('cursor', opts.cursor);
  return apiGet(`/share-recipients?${params}`);
}

export interface MessagePage {
  messages: ApiMessage[];
  nextCursor: string | null;
  /**
   * Everyone in the thread. Travels with every page so a brand-new
   * (message-less) conversation can paint its header without waiting for the
   * inbox list to be primed.
   */
  participants?: ConversationParticipant[];
}

export async function fetchConversations(): Promise<ApiConversation[]> {
  const r = await apiGet<{ conversations: ApiConversation[] }>('/conversations');
  return r.conversations;
}

export async function findOrCreateConversation(
  targetUserId: string,
): Promise<{ conversationId: string; created: boolean }> {
  return apiPost('/conversations', { targetUserId });
}

export async function fetchMessages(
  conversationId: string,
  opts: { cursor?: string; limit?: number } = {},
): Promise<MessagePage> {
  const params = new URLSearchParams();
  if (opts.cursor) params.set('cursor', opts.cursor);
  if (opts.limit) params.set('limit', String(opts.limit));
  const qs = params.toString();
  return apiGet<MessagePage>(
    `/conversations/${encodeURIComponent(conversationId)}/messages${qs ? `?${qs}` : ''}`,
  );
}

export async function sendMessageApi(
  conversationId: string,
  body: { body: string; mediaUrl?: string | null; document?: { name: string; size: number }; replyTo?: string; sharedPostId?: string },
): Promise<ApiMessage> {
  const r = await apiPost<{ message: ApiMessage }>(
    `/conversations/${encodeURIComponent(conversationId)}/messages`,
    body,
  );
  return r.message;
}

export async function markConversationReadApi(conversationId: string): Promise<void> {
  await apiPost(`/conversations/${encodeURIComponent(conversationId)}/read`);
}

/** WhatsApp-style deletion: 'me' hides it for you, 'everyone' tombstones it. */
export async function deleteMessageApi(
  conversationId: string,
  messageId: string,
  scope: 'me' | 'everyone',
): Promise<void> {
  await apiPost(
    `/conversations/${encodeURIComponent(conversationId)}/messages/${encodeURIComponent(messageId)}/delete`,
    { scope },
  );
}
