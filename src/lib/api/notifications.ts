import { supabase } from '@/lib/supabaseClient';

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
}

export interface NotificationPage {
  notifications: ApiNotification[];
  nextCursor: string | null;
}

export type NotificationFilter = 'all' | 'interactions' | 'comments' | 'follows' | 'messages';

interface Row {
  id: string;
  type: string;
  actor_id: string | null;
  post_id: string | null;
  tool_id: string | null;
  club_id: string | null;
  conversation_id: string | null;
  payload_json: Record<string, unknown> | null;
  is_read: boolean;
  created_at: number;
}

async function getCurrentUserId(): Promise<string> {
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) throw new Error('Not authenticated');
  const { data, error } = await supabase.from('users').select('id').eq('auth_id', auth.user.id).single();
  if (error) throw error;
  return (data as { id: string }).id;
}

function adapt(r: Row): ApiNotification {
  return {
    id: r.id,
    type: r.type,
    actorId: r.actor_id,
    postId: r.post_id,
    toolId: r.tool_id,
    clubId: r.club_id,
    conversationId: r.conversation_id,
    payload: r.payload_json ?? {},
    isRead: r.is_read,
    createdAt: r.created_at,
  };
}

const FILTER_TYPES: Record<NotificationFilter, string[] | null> = {
  all: null,
  interactions: ['post_like', 'reply_like', 'tool_like', 'tool_save', 'post_save', 'repost'],
  comments: ['reply'],
  follows: ['follow', 'follow_request', 'follow_accepted'],
  messages: ['message'],
};

export async function fetchNotifications(opts: {
  filter?: NotificationFilter;
  cursor?: string;
  limit?: number;
} = {}): Promise<NotificationPage> {
  const me = await getCurrentUserId();
  const limit = opts.limit ?? 30;
  let q = supabase.from('notifications').select('*').eq('user_id', me).order('created_at', { ascending: false }).limit(limit + 1);

  const types = opts.filter ? FILTER_TYPES[opts.filter] : null;
  if (types) q = q.in('type', types);

  if (opts.cursor) {
    const ts = Number(opts.cursor);
    if (Number.isFinite(ts)) q = q.lt('created_at', ts);
  }

  const { data, error } = await q;
  if (error) throw error;
  const rows = (data ?? []) as Row[];
  const trimmed = rows.slice(0, limit);
  const nextCursor = rows.length > limit && trimmed.length > 0
    ? String(trimmed[trimmed.length - 1].created_at)
    : null;
  return { notifications: trimmed.map(adapt), nextCursor };
}

export async function fetchUnreadCount(): Promise<number> {
  const me = await getCurrentUserId();
  const { count, error } = await supabase
    .from('notifications')
    .select('*', { count: 'exact', head: true })
    .eq('user_id', me)
    .eq('is_read', false);
  if (error) throw error;
  return count ?? 0;
}

export async function markNotificationRead(id: string): Promise<void> {
  const { error } = await supabase.from('notifications').update({ is_read: true }).eq('id', id);
  if (error) throw error;
}

export async function markAllNotificationsRead(): Promise<void> {
  const me = await getCurrentUserId();
  const { error } = await supabase.from('notifications').update({ is_read: true }).eq('user_id', me).eq('is_read', false);
  if (error) throw error;
}
