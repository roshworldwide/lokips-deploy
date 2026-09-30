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

/**
 * Manages the inbox conversation list with visibility-aware polling.
 * Polls GET /conversations every 10s only while the tab is visible.
 *
 * Conversations are also filtered client-side to ones the active user
 * actually participates in. The backend already scopes by JWT, so this
 * is a belt-and-suspenders guard against stale state if the active
 * user changes mid-session (Issue 11).
 */
export function useInbox() {
  const { user } = useAuth();
  const myId = user?.id ?? null;
  const [conversations, setConversations] = useState<ApiConversation[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const inFlight = useRef(false);

  // Drop any cached conversations whenever the active account changes —
  // we never want to render user A's inbox to user B, even for one frame.
  useEffect(() => {
    setConversations([]);
    setError(null);
  }, [myId]);

  /**
   * `force` bypasses the in-flight guard. The guard exists so the 10s poll
   * can't stack requests, but a caller that *needs* the result (openWith, right
   * after creating a conversation) must never be silently skipped — that's what
   * left a brand-new conversation missing from the list (Issue 11).
   */
  const refresh = useCallback(async (force = false) => {
    if (!getAuthToken()) return;
    if (inFlight.current && !force) return;
    inFlight.current = true;
    try {
      const convos = await fetchConversations();
      // Defensive filter: only keep conversations the active user is in.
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

  /** Optimistically zero a conversation's unread counter, then call the API. */
  const markRead = useCallback(async (conversationId: string) => {
    setConversations((prev) =>
      prev.map((c) => (c.id === conversationId ? { ...c, unreadCount: 0 } : c)),
    );
    try {
      await markConversationReadApi(conversationId);
    } catch {
      /* non-critical — next poll will correct the badge */
    }
  }, []);

  /** Find or create a 1-on-1 conversation, then refresh the inbox. */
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
