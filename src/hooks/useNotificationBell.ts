import { useEffect, useState } from 'react';
import {
  ApiNotification,
  fetchNotifications,
  fetchUnreadCount,
} from '@/lib/api/notifications';
import { supabase } from '@/lib/supabaseClient';

/**
 * Notification badge state, backed by Supabase Realtime.
 *
 * One module-level controller (singleton) is shared across all subscribers via
 * a Set of listener callbacks. On the first mount we resolve the current
 * user, fetch the unread count, and subscribe to INSERTs on `notifications`
 * filtered by `user_id`. The legacy `lokips-new-notification` event is still
 * dispatched so any toast/alert listeners keep working.
 */

type Listener = (count: number) => void;

const listeners = new Set<Listener>();
let currentCount = 0;
let started = false;
let userId: string | null = null;
let channel: ReturnType<typeof supabase.channel> | null = null;

function broadcast() {
  for (const l of listeners) l(currentCount);
  try {
    window.dispatchEvent(new CustomEvent('lokips-unread-count', { detail: currentCount }));
  } catch {
    /* ignore */
  }
}

function setCount(next: number) {
  const clamped = Math.max(0, next);
  if (clamped === currentCount) return;
  currentCount = clamped;
  broadcast();
}

function dispatchLegacy(n: ApiNotification) {
  try {
    window.dispatchEvent(new CustomEvent('lokips-new-notification', { detail: n }));
  } catch {
    /* ignore */
  }
}

async function refresh(): Promise<void> {
  try {
    const next = await fetchUnreadCount();
    setCount(next);
  } catch {
    /* non-fatal */
  }
}

async function ensureStarted(): Promise<void> {
  if (started) return;
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return;
  const { data: row } = await supabase.from('users').select('id').eq('auth_id', auth.user.id).maybeSingle();
  userId = (row as { id: string } | null)?.id ?? null;
  if (!userId) return;
  started = true;

  await refresh();

  channel = supabase
    .channel(`notifications-${userId}`)
    .on(
      'postgres_changes',
      { event: 'INSERT', schema: 'public', table: 'notifications', filter: `user_id=eq.${userId}` },
      (payload) => {
        // Bump the badge and surface the new notification to legacy listeners.
        const n = payload.new as {
          id: string; type: string; actor_id: string | null; post_id: string | null;
          tool_id: string | null; club_id: string | null; conversation_id: string | null;
          payload_json: Record<string, unknown> | null; is_read: boolean; created_at: number;
        };
        if (!n.is_read) setCount(currentCount + 1);
        dispatchLegacy({
          id: n.id, type: n.type, actorId: n.actor_id, postId: n.post_id,
          toolId: n.tool_id, clubId: n.club_id, conversationId: n.conversation_id,
          payload: n.payload_json ?? {}, isRead: n.is_read, createdAt: n.created_at,
        });
      },
    )
    .on(
      'postgres_changes',
      { event: 'UPDATE', schema: 'public', table: 'notifications', filter: `user_id=eq.${userId}` },
      () => {
        // Updates (mark-as-read) — refetch the count.
        void refresh();
      },
    )
    .subscribe();

  // Subscribe to auth state changes so we tear down on sign-out.
  supabase.auth.onAuthStateChange(async (event) => {
    if (event === 'SIGNED_OUT') {
      if (channel) {
        await supabase.removeChannel(channel);
        channel = null;
      }
      started = false;
      userId = null;
      setCount(0);
    }
  });
}

/** Imperatively reduce the badge count (e.g. after an optimistic mark-as-read). */
export function decrementUnreadCount(by = 1) {
  setCount(currentCount - by);
}

export function clearUnreadCount() {
  setCount(0);
}

/** Force a refresh on demand. */
export function refreshUnreadCount() {
  return refresh();
}

/** Subscribe to the unread badge count. */
export function useNotificationBell(): number {
  const [count, setLocal] = useState(currentCount);

  useEffect(() => {
    void ensureStarted();
    listeners.add(setLocal);
    setLocal(currentCount);
    return () => {
      listeners.delete(setLocal);
    };
  }, []);

  return count;
}

// Defensive imports for type compatibility — fetchNotifications stays available
// for components that explicitly want the latest page (e.g. toast surfaces).
export { fetchNotifications };
