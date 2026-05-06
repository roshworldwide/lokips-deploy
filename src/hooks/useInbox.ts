import { useCallback, useEffect, useState } from 'react';
import {
  ApiConversation,
  fetchConversations,
  findOrCreateConversation,
  markConversationReadApi,
} from '@/lib/api/messages';
import { supabase } from '@/lib/supabaseClient';

/**
 * Inbox conversation list backed by Supabase Realtime.
 *
 * The previous version polled GET /conversations every 10s. Now we fetch once
 * on mount, then subscribe to INSERTs on `messages` and refetch the list when
 * a new message arrives. The realtime channel auto-disconnects on unmount.
 */
export function useInbox() {
  const [conversations, setConversations] = useState<ApiConversation[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      const convos = await fetchConversations();
      setConversations(convos);
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;

    setLoading(true);
    void refresh().finally(() => {
      if (!cancelled) setLoading(false);
    });

    // Subscribe to all message inserts; the participant filter happens in the refetch.
    // RLS already restricts what a non-participant can see, so this is safe.
    const channel = supabase
      .channel('inbox-messages')
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'messages' },
        () => {
          void refresh();
        },
      )
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'conversation_participants' },
        () => {
          void refresh();
        },
      )
      .subscribe();

    return () => {
      cancelled = true;
      void supabase.removeChannel(channel);
    };
  }, [refresh]);

  /** Optimistically mark a conversation's unread counter to 0, then call API. */
  const markRead = useCallback(async (conversationId: string) => {
    setConversations((prev) =>
      prev.map((c) => (c.id === conversationId ? { ...c, unreadCount: 0 } : c)),
    );
    try {
      await markConversationReadApi(conversationId);
    } catch {
      /* non-critical — realtime UPDATE event will eventually correct the badge */
    }
  }, []);

  const openWith = useCallback(
    async (targetUserId: string): Promise<string> => {
      const { conversationId } = await findOrCreateConversation(targetUserId);
      await refresh();
      return conversationId;
    },
    [refresh],
  );

  const totalUnread = conversations.reduce((n, c) => n + c.unreadCount, 0);

  return { conversations, loading, error, refresh, markRead, openWith, totalUnread };
}
