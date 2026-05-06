import { supabase } from '@/lib/supabaseClient';

export interface ConversationParticipant {
  id: string;
  name: string;
  username: string;
  avatar: string | null;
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
}

export interface MessagePage {
  messages: ApiMessage[];
  nextCursor: string | null;
}

async function getCurrentUserId(): Promise<string> {
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) throw new Error('Not authenticated');
  const { data, error } = await supabase.from('users').select('id').eq('auth_id', auth.user.id).single();
  if (error) throw error;
  return (data as { id: string }).id;
}

export async function fetchConversations(): Promise<ApiConversation[]> {
  const me = await getCurrentUserId();
  // 1) my participations (gives unread + conversation list)
  const { data: parts, error: partsErr } = await supabase
    .from('conversation_participants')
    .select('conversation_id, unread_count')
    .eq('user_id', me);
  if (partsErr) throw partsErr;
  const ids = (parts ?? []).map((r: { conversation_id: string }) => r.conversation_id);
  if (ids.length === 0) return [];
  const unreadByConv = new Map<string, number>(
    (parts ?? []).map((r: { conversation_id: string; unread_count: number }) => [r.conversation_id, r.unread_count]),
  );

  // 2) conversation rows
  const { data: convs, error: convsErr } = await supabase
    .from('conversations')
    .select('*')
    .in('id', ids)
    .order('last_message_at', { ascending: false });
  if (convsErr) throw convsErr;

  // 3) all participants of these conversations (other side)
  const { data: allParts, error: allPErr } = await supabase
    .from('conversation_participants')
    .select('conversation_id, user:users!conversation_participants_user_id_fkey(id, name, username, avatar_url)')
    .in('conversation_id', ids);
  if (allPErr) throw allPErr;
  const participantsByConv = new Map<string, ConversationParticipant[]>();
  for (const r of (allParts ?? []) as unknown as Array<{
    conversation_id: string; user: { id: string; name: string; username: string; avatar_url: string | null };
  }>) {
    const cur = participantsByConv.get(r.conversation_id) ?? [];
    cur.push({ id: r.user.id, name: r.user.name, username: r.user.username, avatar: r.user.avatar_url });
    participantsByConv.set(r.conversation_id, cur);
  }

  // 4) last message per conversation (one query, then pick latest by conv)
  const { data: msgs } = await supabase
    .from('messages')
    .select('id, conversation_id, sender_id, body, created_at')
    .in('conversation_id', ids)
    .order('created_at', { ascending: false });
  const lastByConv = new Map<string, ConversationLastMessage>();
  for (const m of (msgs ?? []) as Array<{ conversation_id: string; sender_id: string; body: string; created_at: number }>) {
    if (!lastByConv.has(m.conversation_id)) {
      lastByConv.set(m.conversation_id, { body: m.body, senderId: m.sender_id, createdAt: m.created_at });
    }
  }

  return ((convs ?? []) as Array<{ id: string; created_at: number; last_message_at: number }>).map((c) => ({
    id: c.id,
    createdAt: c.created_at,
    lastMessageAt: c.last_message_at,
    unreadCount: unreadByConv.get(c.id) ?? 0,
    participants: (participantsByConv.get(c.id) ?? []).filter((p) => p.id !== me),
    lastMessage: lastByConv.get(c.id) ?? null,
  }));
}

export async function findOrCreateConversation(targetUserId: string): Promise<{ conversationId: string; created: boolean }> {
  const { data, error } = await supabase.rpc('get_or_create_conversation', { target_user_id: targetUserId });
  if (error) throw error;
  return { conversationId: data as string, created: false };
}

export async function fetchMessages(
  conversationId: string,
  opts: { cursor?: string; limit?: number } = {},
): Promise<MessagePage> {
  const limit = opts.limit ?? 50;
  let q = supabase
    .from('messages')
    .select('*')
    .eq('conversation_id', conversationId)
    .order('created_at', { ascending: false })
    .limit(limit + 1);
  if (opts.cursor) {
    const ts = Number(opts.cursor);
    if (Number.isFinite(ts)) q = q.lt('created_at', ts);
  }
  const { data, error } = await q;
  if (error) throw error;
  const rows = (data ?? []) as Array<{
    id: string; conversation_id: string; sender_id: string; body: string;
    media_url: string | null; document_json: { name: string; size: number } | null;
    reply_to: string | null; created_at: number; read_at: number | null;
  }>;
  const trimmed = rows.slice(0, limit);
  const nextCursor = rows.length > limit && trimmed.length > 0
    ? String(trimmed[trimmed.length - 1].created_at)
    : null;
  return {
    messages: trimmed.map((r) => ({
      id: r.id,
      conversationId: r.conversation_id,
      senderId: r.sender_id,
      body: r.body,
      mediaUrl: r.media_url,
      document: r.document_json,
      replyTo: r.reply_to,
      createdAt: r.created_at,
      readAt: r.read_at,
    })),
    nextCursor,
  };
}

export async function sendMessageApi(
  conversationId: string,
  body: { body: string; mediaUrl?: string | null; document?: { name: string; size: number }; replyTo?: string },
): Promise<ApiMessage> {
  const me = await getCurrentUserId();
  const id = `msg_${Date.now().toString(36)}_${Math.random().toString(16).slice(2, 14)}`;
  const now = Date.now();
  const { data, error } = await supabase.from('messages').insert({
    id,
    conversation_id: conversationId,
    sender_id: me,
    body: body.body,
    media_url: body.mediaUrl ?? null,
    document_json: body.document ?? null,
    reply_to: body.replyTo ?? null,
    created_at: now,
    read_at: null,
  }).select('*').single();
  if (error) throw error;

  // Bump conversation last_message_at and other participants' unread_count.
  await supabase.from('conversations').update({ last_message_at: now }).eq('id', conversationId);
  // Increment unread for everyone else (single SQL would be cleaner via RPC; we approximate client-side).
  const { data: parts } = await supabase
    .from('conversation_participants')
    .select('user_id, unread_count')
    .eq('conversation_id', conversationId)
    .neq('user_id', me);
  for (const p of (parts ?? []) as Array<{ user_id: string; unread_count: number }>) {
    await supabase
      .from('conversation_participants')
      .update({ unread_count: p.unread_count + 1 })
      .match({ conversation_id: conversationId, user_id: p.user_id });
  }

  const r = data as { id: string; conversation_id: string; sender_id: string; body: string; media_url: string | null; document_json: { name: string; size: number } | null; reply_to: string | null; created_at: number; read_at: number | null };
  return {
    id: r.id,
    conversationId: r.conversation_id,
    senderId: r.sender_id,
    body: r.body,
    mediaUrl: r.media_url,
    document: r.document_json,
    replyTo: r.reply_to,
    createdAt: r.created_at,
    readAt: r.read_at,
  };
}

export async function markConversationReadApi(conversationId: string): Promise<void> {
  const me = await getCurrentUserId();
  const { error } = await supabase
    .from('conversation_participants')
    .update({ unread_count: 0 })
    .match({ conversation_id: conversationId, user_id: me });
  if (error) throw error;
}
