import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiMessage, fetchMessages, sendMessageApi } from '@/lib/api/messages';
import { getAuthToken } from '@/lib/apiClient';
import { useAuth } from '@/hooks/useAuth';

const POLL_MS = 5_000;
const PAGE_LIMIT = 30;

export interface ChatMessage extends ApiMessage {
  /** Client-only — present while the POST is in-flight. */
  _status?: 'sending' | 'error';
  /** Temporary local ID before the server responds. */
  _localId?: string;
}

/**
 * Manages message list for a single conversation with:
 *  - cursor-paginated history ("load older")
 *  - visibility-aware polling every 5s for new messages
 *  - optimistic send with rollback on failure
 *  - auto-scroll sentinel ref
 */
export function useChat(conversationId: string | null) {
  const { user } = useAuth();
  const myId = user?.id ?? null;
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [hasOlder, setHasOlder] = useState(false);
  const [olderCursor, setOlderCursor] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const polling = useRef(false);
  // Track the latest createdAt we've displayed to avoid re-processing old messages.
  const latestCreatedAt = useRef(0);

  // Drop chat state when the active account changes — Issue 11 defence.
  useEffect(() => {
    setMessages([]);
    setHasOlder(false);
    setOlderCursor(null);
    latestCreatedAt.current = 0;
  }, [myId]);

  // ── Initial load ────────────────────────────────────────────────────────────
  useEffect(() => {
    if (!conversationId) return;
    setMessages([]);
    setHasOlder(false);
    setOlderCursor(null);
    latestCreatedAt.current = 0;
    setLoading(true);
    setError(null);

    fetchMessages(conversationId, { limit: PAGE_LIMIT })
      .then((page) => {
        setMessages(page.messages);
        setHasOlder(!!page.nextCursor);
        setOlderCursor(page.nextCursor);
        if (page.messages.length > 0) {
          latestCreatedAt.current = page.messages[page.messages.length - 1].createdAt;
        }
      })
      .catch((e: Error) => setError(e.message))
      .finally(() => setLoading(false));
  }, [conversationId]);

  // ── Polling ─────────────────────────────────────────────────────────────────
  const pollNew = useCallback(async () => {
    if (!conversationId || polling.current || !getAuthToken()) return;
    polling.current = true;
    try {
      // Fetch the latest page (no cursor = newest messages).
      const page = await fetchMessages(conversationId, { limit: PAGE_LIMIT });
      setMessages((prev) => {
        const existingIds = new Set(prev.map((m) => m.id));
        const fresh = page.messages.filter((m) => !existingIds.has(m.id));
        if (fresh.length === 0) return prev;
        if (fresh.length > 0) {
          latestCreatedAt.current = Math.max(
            latestCreatedAt.current,
            fresh[fresh.length - 1].createdAt,
          );
        }
        // Merge: remove any optimistic with matching content that server confirmed,
        // then append truly new server messages.
        return [...prev, ...fresh];
      });
    } catch {
      /* polling failures are non-fatal */
    } finally {
      polling.current = false;
    }
  }, [conversationId]);

  const startPolling = useCallback(() => {
    if (timerRef.current || document.hidden) return;
    timerRef.current = setInterval(pollNew, POLL_MS);
  }, [pollNew]);

  const stopPolling = useCallback(() => {
    if (!timerRef.current) return;
    clearInterval(timerRef.current);
    timerRef.current = null;
  }, []);

  useEffect(() => {
    if (!conversationId) return;
    const onVisibility = () => {
      if (document.hidden) {
        stopPolling();
      } else {
        void pollNew();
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
  }, [conversationId, pollNew, startPolling, stopPolling]);

  // ── Load older messages ─────────────────────────────────────────────────────
  const loadOlderMessages = useCallback(() => {
    if (!conversationId || !olderCursor || loadingOlder) return;
    setLoadingOlder(true);
    fetchMessages(conversationId, { cursor: olderCursor, limit: PAGE_LIMIT })
      .then((page) => {
        setMessages((prev) => [...page.messages, ...prev]);
        setHasOlder(!!page.nextCursor);
        setOlderCursor(page.nextCursor);
      })
      .catch((e: Error) => setError(e.message))
      .finally(() => setLoadingOlder(false));
  }, [conversationId, olderCursor, loadingOlder]);

  // ── Optimistic send ─────────────────────────────────────────────────────────
  const sendMessage = useCallback(
    async (
      payload: { body: string; replyTo?: string },
      senderId: string,
      onError: (msg: string) => void,
    ): Promise<void> => {
      if (!conversationId || !payload.body.trim()) return;
      const localId = `local_${Date.now()}_${Math.random()}`;
      const optimistic: ChatMessage = {
        id: localId,
        conversationId,
        senderId,
        body: payload.body,
        mediaUrl: null,
        document: null,
        replyTo: payload.replyTo ?? null,
        createdAt: Date.now(),
        readAt: null,
        _status: 'sending',
        _localId: localId,
      };
      setMessages((prev) => [...prev, optimistic]);

      try {
        const real = await sendMessageApi(conversationId, { body: payload.body, replyTo: payload.replyTo });
        // Replace the optimistic entry with the confirmed server message.
        setMessages((prev) =>
          prev.map((m) => (m._localId === localId ? { ...real } : m)),
        );
        latestCreatedAt.current = Math.max(latestCreatedAt.current, real.createdAt);
      } catch (e) {
        setMessages((prev) => prev.filter((m) => m._localId !== localId));
        onError((e as Error).message || 'Message failed to send');
      }
    },
    [conversationId],
  );

  return {
    messages,
    loading,
    loadingOlder,
    hasOlder,
    loadOlderMessages,
    sendMessage,
    error,
  };
}
