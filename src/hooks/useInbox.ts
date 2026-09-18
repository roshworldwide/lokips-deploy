import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ApiConversation,
  fetchConversations,
  findOrCreateConversation,
  markConversationReadApi,
} from '@/lib/api/messages';
import { getAuthToken } from '@/lib/apiClient';
import { useAuth } from '@/hooks/useAuth';

const POLL_MS = 10_000;

export function useInbox() {
  const { user } = useAuth();
  const myId = user?.id ?? null;
  const [conversations, setConversations] = useState<ApiConversation[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const inFlight = useRef(false);

  useEffect(() => {
    setConversations([]);
    setError(null);
  }, [myId]);

  const refresh = useCallback(async (force = false) => {
    if (!getAuthToken()) return;
    if (inFlight.current && !force) return;
    inFlight.current = true;
    try {
      const convos = await fetchConversations();
      const scoped = myId
        ? convos.filter((c) => c.participants.some((p) => p.id === myId))
        : convos;
      setConversations(scoped);
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      inFlight.current = false;
    }
  }, [myId]);

  const startPolling = useCallback(() => {
    if (timerRef.current || (typeof document !== 'undefined' && document.hidden)) return;
    timerRef.current = setInterval(refresh, POLL_MS);
  }, [refresh]);

  const stopPolling = useCallback(() => {
    if (!timerRef.current) return;
    clearInterval(timerRef.current);
    timerRef.current = null;
  }, []);

  useEffect(() => {
    setLoading(true);
    refresh().finally(() => setLoading(false));

    const onVisibility = () => {
      if (document.hidden) {
        stopPolling();
      } else {
        void refresh();
        startPolling();
      }
    };

    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('focus', onVisibility);
    if (!document.hidden) startPolling();

    return () => {
      stopPolling();
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('focus', onVisibility);
    };
  }, [refresh, startPolling, stopPolling]);

  const markRead = useCallback(async (conversationId: string) => {
    setConversations((prev) =>
      prev.map((c) => (c.id === conversationId ? { ...c, unreadCount: 0 } : c)),
    );
    try {
      await markConversationReadApi(conversationId);
    } catch {
    }
  }, []);

  const openWith = useCallback(
    async (targetUserId: string): Promise<string> => {
      const { conversationId } = await findOrCreateConversation(targetUserId);
      await refresh(true);
      return conversationId;
    },
    [refresh],
  );

  const totalUnread = conversations.reduce((n, c) => n + c.unreadCount, 0);

  return { conversations, loading, error, refresh, markRead, openWith, totalUnread };
}
