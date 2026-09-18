import { apiGet, apiPost } from '@/lib/apiClient';

export interface ConversationParticipant {
  id: string;
  name: string;
  username: string;
  avatar: string | null;
  subscriptionTier?: string | null;
  lastDeliveredAt?: number;
}

export interface ConversationLastMessage {
  body: string;
  senderId: string;
  createdAt: number;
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
  deletedForEveryone?: boolean;
}

export interface MessagePage {
  messages: ApiMessage[];
  nextCursor: string | null;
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
  body: { body: string; mediaUrl?: string | null; document?: { name: string; size: number }; replyTo?: string },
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
