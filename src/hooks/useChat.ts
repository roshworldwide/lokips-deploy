import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ApiMessage,
  ConversationParticipant,
  fetchMessages,
  sendMessageApi,
} from '@/lib/api/messages';
import { getAuthToken } from '@/lib/apiClient';
import { useAuth } from '@/hooks/useAuth';

const POLL_MS = 5_000;
const PAGE_LIMIT = 30;

export interface ChatMessage extends ApiMessage {
  _status?: 'sending' | 'error';
  _error?: string;
  _localId?: string;
}

export function useChat(conversationId: string | null) {
  const { user } = useAuth();
  const myId = user?.id ?? null;
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [participants, setParticipants] = useState<ConversationParticipant[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [hasOlder, setHasOlder] = useState(false);
  const [olderCursor, setOlderCursor] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const polling = useRef(false);
  const latestCreatedAt = useRef(0);

  useEffect(() => {
    setMessages([]);
    setParticipants([]);
    setHasOlder(false);
    setOlderCursor(null);
    latestCreatedAt.current = 0;
  }, [myId]);

  useEffect(() => {
    if (!conversationId) return;
    setMessages([]);
    setParticipants([]);
    setHasOlder(false);
    setOlderCursor(null);
    latestCreatedAt.current = 0;
    setLoading(true);
    setError(null);

    fetchMessages(conversationId, { limit: PAGE_LIMIT })
      .then((page) => {
        setMessages(page.messages);
        if (page.participants) setParticipants(page.participants);
        setHasOlder(!!page.nextCursor);
        setOlderCursor(page.nextCursor);
        if (page.messages.length > 0) {
          latestCreatedAt.current = page.messages[page.messages.length - 1].createdAt;
        }
      })
      .catch((e: Error) => setError(e.message))
      .finally(() => setLoading(false));
  }, [conversationId]);

  const pollNew = useCallback(async () => {
    if (!conversationId || polling.current || !getAuthToken()) return;
    polling.current = true;
    try {
      const page = await fetchMessages(conversationId, { limit: PAGE_LIMIT });
      if (page.participants) setParticipants(page.participants);
      setMessages((prev) => {
        const byServerId = new Map(page.messages.map((m) => [m.id, m]));
        let changed = false;
        const updated = prev.map((m) => {
          const server = byServerId.get(m.id);
          if (!server) return m;
          byServerId.delete(m.id);
          if (server.readAt !== m.readAt) {
            changed = true;
            return { ...m, ...server };
          }
          return m;
        });
        const fresh = page.messages.filter((m) => byServerId.has(m.id));
        if (fresh.length === 0 && !changed) return prev;
        if (fresh.length > 0) {
          latestCreatedAt.current = Math.max(
            latestCreatedAt.current,
            fresh[fresh.length - 1].createdAt,
          );
        }
        return [...updated, ...fresh];
      });
    } catch {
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
        setMessages((prev) =>
          prev.map((m) => (m._localId === localId ? { ...real } : m)),
        );
        latestCreatedAt.current = Math.max(latestCreatedAt.current, real.createdAt);
      } catch (e) {
        const msg = (e as Error).message || 'Message failed to send';
        setMessages((prev) =>
          prev.map((m) => (m._localId === localId ? { ...m, _status: 'error' as const, _error: msg } : m)),
        );
        onError(msg);
      }
    },
    [conversationId],
  );

  const dropMessage = useCallback((messageId: string) => {
    setMessages((prev) => prev.filter((m) => m.id !== messageId));
  }, []);

  const tombstoneMessage = useCallback((messageId: string) => {
    setMessages((prev) =>
      prev.map((m) =>
        m.id === messageId ? { ...m, body: '', mediaUrl: null, document: null, deletedForEveryone: true } : m,
      ),
    );
  }, []);

  return {
    messages,
    participants,
    loading,
    loadingOlder,
    hasOlder,
    loadOlderMessages,
    sendMessage,
    dropMessage,
    tombstoneMessage,
    error,
  };
}
