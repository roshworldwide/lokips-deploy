import { apiGet, apiPost } from '@/lib/apiClient';

export interface ApiNotification {
  id: string;
  type: string;
  actorId: string | null;
  postId: string | null;
  toolId: string | null;
  clubId: string | null;
  conversationId: string | null;
  payload: Record<string, unknown>;
  isRead: boolean;
  createdAt: number;
  /** Resolved from the actor at read time; present only for bot actors while the badge is on. */
  actorIsBot?: boolean;
  actorBotLabel?: string;
}

export interface NotificationPage {
  notifications: ApiNotification[];
  nextCursor: string | null;
}

export type NotificationFilter = 'all' | 'interactions' | 'comments' | 'follows' | 'messages';

export async function fetchNotifications(opts: {
  filter?: NotificationFilter;
  cursor?: string;
  limit?: number;
} = {}): Promise<NotificationPage> {
  const params = new URLSearchParams();
  if (opts.filter) params.set('filter', opts.filter);
  if (opts.cursor) params.set('cursor', opts.cursor);
  if (opts.limit) params.set('limit', String(opts.limit));
  const qs = params.toString();
  return apiGet<NotificationPage>(`/notifications${qs ? `?${qs}` : ''}`);
}

export async function fetchUnreadCount(): Promise<number> {
  const r = await apiGet<{ count: number }>('/notifications/unread-count');
  return r.count;
}

/** Bulk mark-seen — sent as notifications scroll into view. */
export async function markNotificationsSeen(ids: string[]): Promise<void> {
  if (!ids.length) return;
  await apiPost<{ ok: true }>('/notifications/read', { ids });
}

export async function markNotificationRead(id: string): Promise<void> {
  await apiPost<{ ok: true }>(`/notifications/${encodeURIComponent(id)}/read`);
}

export async function markAllNotificationsRead(): Promise<void> {
  await apiPost<{ ok: true }>('/notifications/read-all');
}
