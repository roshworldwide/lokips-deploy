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
  /** Client-only — present while the POST is in-flight, or after it failed. */
  _status?: 'sending' | 'error';
  /** Why the send failed (e.g. blocked) — shown next to the ! marker. */
  _error?: string;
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
  // The thread's own participant list. Lets a chat render its header even when
  // the inbox list hasn't caught up yet (e.g. a just-created conversation).
  const [participants, setParticipants] = useState<ConversationParticipant[]>([]);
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
    setParticipants([]);
    setHasOlder(false);
    setOlderCursor(null);
    latestCreatedAt.current = 0;
  }, [myId]);

  // ── Initial load ────────────────────────────────────────────────────────────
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

  // ── Polling ─────────────────────────────────────────────────────────────────
  const pollNew = useCallback(async () => {
    if (!conversationId || polling.current || !getAuthToken()) return;
    polling.current = true;
    try {
      // Fetch the latest page (no cursor = newest messages).
      const page = await fetchMessages(conversationId, { limit: PAGE_LIMIT });
      if (page.participants) setParticipants(page.participants);
      setMessages((prev) => {
        // UPSERT by id, not append-only: a message already in state can still
        // CHANGE server-side — readAt flips from null to a timestamp when the
        // other person opens the chat. The old id-filter merge discarded that,
        // so the sender's ticks could never turn blue.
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
      payload: { body: string; replyTo?: string; mediaUrl?: string },
      senderId: string,
      onError: (msg: string) => void,
    ): Promise<void> => {
      if (!conversationId || (!payload.body.trim() && !payload.mediaUrl)) return;
      const localId = `local_${Date.now()}_${Math.random()}`;
      const optimistic: ChatMessage = {
        id: localId,
        conversationId,
        senderId,
        body: payload.body,
        mediaUrl: payload.mediaUrl ?? null,
        document: null,
        replyTo: payload.replyTo ?? null,
        createdAt: Date.now(),
        readAt: null,
        _status: 'sending',
        _localId: localId,
      };
      setMessages((prev) => [...prev, optimistic]);

      try {
        const real = await sendMessageApi(conversationId, { body: payload.body, replyTo: payload.replyTo, mediaUrl: payload.mediaUrl });
        // Replace the optimistic entry with the confirmed server message.
        setMessages((prev) =>
          prev.map((m) => (m._localId === localId ? { ...real } : m)),
        );
        latestCreatedAt.current = Math.max(latestCreatedAt.current, real.createdAt);
      } catch (e) {
        // Keep the bubble and mark it FAILED (red "!") instead of making it
        // vanish — that's how the sender learns a block stopped delivery.
        const msg = (e as Error).message || 'Message failed to send';
        setMessages((prev) =>
          prev.map((m) => (m._localId === localId ? { ...m, _status: 'error' as const, _error: msg } : m)),
        );
        onError(msg);
      }
    },
    [conversationId],
  );

  /** Remove a message locally (after a successful server-side delete). */
  const dropMessage = useCallback((messageId: string) => {
    setMessages((prev) => prev.filter((m) => m.id !== messageId));
  }, []);

  /** Mark a message as tombstoned locally (delete for everyone). */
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
