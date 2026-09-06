import { track } from '@/lib/analytics/analytics';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bell, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { NotificationItem } from '@/components/NotificationItem';
import { Notification } from '@/lib/notifications';
import {
  ApiNotification,
  NotificationFilter,
  fetchNotifications,
  markNotificationsSeen,
  markAllNotificationsRead,
  markNotificationRead,
} from '@/lib/api/notifications';
import {
  clearUnreadCount,
  decrementUnreadCount,
  refreshUnreadCount,
} from '@/hooks/useNotificationBell';
import {
  acceptFollowRequest,
  declineFollowRequest,
  fetchPendingFollowRequests,
  type FollowRequester,
} from '@/lib/api/follows';
import { Check, X } from 'lucide-react';

const PAGE_LIMIT = 20;

const FILTERS: { id: NotificationFilter; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'interactions', label: 'Likes & Reposts' },
  { id: 'comments', label: 'Replies' },
  { id: 'follows', label: 'Followers' },
  { id: 'messages', label: 'Messages' },
];

/** Adapt the wire shape to the legacy {@link Notification} that NotificationItem expects. */
function toLegacy(n: ApiNotification): Notification {
  const p = n.payload || {};
  const get = (k: string) => (p as Record<string, unknown>)[k];
  return {
    id: n.id,
    type: n.type as Notification['type'],
    userId: (n.actorId ?? (get('userId') as string) ?? '') as string,
    userName: (get('userName') as string) ?? 'Unknown User',
    userAvatar: (get('userAvatar') as string | null) ?? null,
    userHandle: (get('userHandle') as string) ?? '',
    postId: n.postId,
    postPreview: (get('postPreview') as string | null) ?? null,
    postImage: (get('postImage') as string | null) ?? null,
    toolId: n.toolId,
    toolName: (get('toolName') as string | null) ?? null,
    commentText: (get('commentText') as string | null) ?? null,
    messagePreview: (get('messagePreview') as string | null) ?? null,
    clubId: n.clubId,
    clubName: (get('clubName') as string | null) ?? null,
    projectName: (get('projectName') as string | null) ?? null,
    conversationId: n.conversationId,
    message: (get('message') as string | null) ?? null,
    isRead: n.isRead,
    createdAt: n.createdAt,
  };
}

export default function Notifications() {
  const navigate = useNavigate();
  const [items, setItems] = useState<ApiNotification[]>([]);
  const [filter, setFilter] = useState<NotificationFilter>('all');
  const [cursor, setCursor] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(true);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const sentinelRef = useRef<HTMLDivElement | null>(null);
  // Tracks the most recent in-flight request so late responses from a
  // superseded filter don't clobber the current view.
  const reqIdRef = useRef(0);
  const [pendingRequests, setPendingRequests] = useState<FollowRequester[]>([]);
  const [pendingBusy, setPendingBusy] = useState<Record<string, 'accepting' | 'declining' | null>>({});

  const loadPendingRequests = useCallback(async () => {
    try {
      const reqs = await fetchPendingFollowRequests();
      setPendingRequests(reqs);
    } catch {
      /* fail silently — section just won't render */
    }
  }, []);

  useEffect(() => {
    void loadPendingRequests();
  }, [loadPendingRequests]);

  /**
   * Find the follow_request notification this requester sent and mark it read,
   * so the badge count doesn't show a phantom after we remove the row from the
   * pending section.
   */
  async function markRequestNotifRead(requesterId: string) {
    const target = items.find((n) => n.type === 'follow_request' && n.actorId === requesterId && !n.isRead);
    if (!target) return;
    setItems((prev) => prev.map((n) => (n.id === target.id ? { ...n, isRead: true } : n)));
    decrementUnreadCount(1);
    try {
      await markNotificationRead(target.id);
    } catch {
      void refreshUnreadCount();
    }
  }

  async function handleAcceptRequest(req: FollowRequester) {
    setPendingBusy((b) => ({ ...b, [req.id]: 'accepting' }));
    try {
      await acceptFollowRequest(req.id);
      setPendingRequests((prev) => prev.filter((r) => r.id !== req.id));
      void markRequestNotifRead(req.id);
    } catch {
      /* leave row visible */
    } finally {
      setPendingBusy((b) => ({ ...b, [req.id]: null }));
    }
  }

  async function handleDeclineRequest(req: FollowRequester) {
    setPendingBusy((b) => ({ ...b, [req.id]: 'declining' }));
    try {
      await declineFollowRequest(req.id);
      setPendingRequests((prev) => prev.filter((r) => r.id !== req.id));
      void markRequestNotifRead(req.id);
    } catch {
      /* leave row visible */
    } finally {
      setPendingBusy((b) => ({ ...b, [req.id]: null }));
    }
  }

  const loadFirstPage = useCallback(async (f: NotificationFilter) => {
    const myReq = ++reqIdRef.current;
    setLoading(true);
    setError(null);
    try {
      const page = await fetchNotifications({ filter: f, limit: PAGE_LIMIT });
      if (reqIdRef.current !== myReq) return;
      setItems(page.notifications);
      setCursor(page.nextCursor);
      setHasMore(!!page.nextCursor);
    } catch (e) {
      if (reqIdRef.current !== myReq) return;
      setError((e as Error).message || 'Failed to load notifications');
      setItems([]);
      setHasMore(false);
    } finally {
      if (reqIdRef.current === myReq) setLoading(false);
    }
  }, []);

  const loadNextPage = useCallback(async () => {
    if (!cursor || loadingMore || loading) return;
    const myReq = reqIdRef.current;
    setLoadingMore(true);
    try {
      const page = await fetchNotifications({ filter, cursor, limit: PAGE_LIMIT });
      if (reqIdRef.current !== myReq) return;
      setItems((prev) => [...prev, ...page.notifications]);
      setCursor(page.nextCursor);
      setHasMore(!!page.nextCursor);
    } catch (e) {
      if (reqIdRef.current !== myReq) return;
      setError((e as Error).message || 'Failed to load more');
    } finally {
      if (reqIdRef.current === myReq) setLoadingMore(false);
    }
  }, [cursor, filter, loading, loadingMore]);

  useEffect(() => {
    void loadFirstPage(filter);
  }, [filter, loadFirstPage]);

  // Refresh the bell on mount so the badge matches what we just rendered.
  useEffect(() => {
    void refreshUnreadCount();
  }, []);

  // Surface real-time push events from the bell poller into the open list.
  useEffect(() => {
    function onNew(e: Event) {
      const detail = (e as CustomEvent<ApiNotification>).detail;
      if (!detail || !detail.id) return;
      setItems((prev) => (prev.some((n) => n.id === detail.id) ? prev : [detail, ...prev]));
    }
    window.addEventListener('lokips-new-notification', onNew);
    return () => window.removeEventListener('lokips-new-notification', onNew);
  }, []);

  // ── Seen-on-view ──────────────────────────────────────────────────────────
  // A notification is marked SEEN the moment it is actually on screen (≥60%
  // visible), not only when clicked. Scrolling through the page clears the
  // unread state batch-by-batch; the rows stay in place, just marked read.
  const seenObserverRef = useRef<IntersectionObserver | null>(null);
  const pendingSeenRef = useRef<Set<string>>(new Set());
  const seenFlushTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const itemsRef = useRef(items);
  itemsRef.current = items;

  const flushSeen = useCallback(() => {
    const ids = [...pendingSeenRef.current];
    pendingSeenRef.current.clear();
    if (!ids.length) return;
    const unseen = ids.filter((id) => itemsRef.current.some((n) => n.id === id && !n.isRead));
    if (!unseen.length) return;
    setItems((prev) => prev.map((n) => (unseen.includes(n.id) ? { ...n, isRead: true } : n)));
    decrementUnreadCount(unseen.length);
    markNotificationsSeen(unseen).catch(() => { void refreshUnreadCount(); });
  }, []);

  const registerSeen = useCallback((el: HTMLDivElement | null, id: string, isRead: boolean) => {
    if (!el || isRead) return;
    if (!seenObserverRef.current) {
      seenObserverRef.current = new IntersectionObserver(
        (entries) => {
          let queued = false;
          for (const entry of entries) {
            if (entry.intersectionRatio >= 0.6) {
              const nid = (entry.target as HTMLElement).dataset.nid;
              if (nid) {
                pendingSeenRef.current.add(nid);
                seenObserverRef.current?.unobserve(entry.target);
                queued = true;
              }
            }
          }
          if (queued) {
            if (seenFlushTimer.current) clearTimeout(seenFlushTimer.current);
            seenFlushTimer.current = setTimeout(flushSeen, 700);
          }
        },
        { threshold: [0.6] },
      );
    }
    el.dataset.nid = id;
    seenObserverRef.current.observe(el);
  }, [flushSeen]);

  useEffect(() => () => {
    seenObserverRef.current?.disconnect();
    if (seenFlushTimer.current) clearTimeout(seenFlushTimer.current);
  }, []);

  // Infinite scroll via IntersectionObserver on the sentinel below the list.
  useEffect(() => {
    const el = sentinelRef.current;
    if (!el || !hasMore) return;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) void loadNextPage();
      },
      { rootMargin: '200px' },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [hasMore, loadNextPage]);

  async function handleClick(legacy: Notification) {
    // The in-app notification list. A web push tap is a separate surface and
    // is not wired here; this is the "user taps notification" the spec means
    // for anyone reading the feed rather than the OS banner.
    track('notification_opened', { type: legacy.type ?? 'unknown' });
    // Optimistic UI: flip the row + decrement the bell instantly.
    const wasUnread = !legacy.isRead;
    setItems((prev) => prev.map((n) => (n.id === legacy.id ? { ...n, isRead: true } : n)));
    if (wasUnread) decrementUnreadCount(1);

    if (wasUnread) {
      try {
        await markNotificationRead(legacy.id);
      } catch {
        // Roll back on failure so the badge and row stay in sync.
        setItems((prev) => prev.map((n) => (n.id === legacy.id ? { ...n, isRead: false } : n)));
        void refreshUnreadCount();
      }
    }

    switch (legacy.type) {
      case 'like':
      case 'comment':
      case 'reply':
      case 'repost':
      case 'mention':
        navigate(legacy.postId ? `/social?post=${legacy.postId}` : '/social');
        break;
      case 'tool_like':
        if (legacy.toolId) navigate(`/tool/${legacy.toolId}`);
        break;
      case 'follow':
        if (legacy.userHandle) navigate(`/profile/${legacy.userHandle}`);
        break;
      case 'message':
        navigate('/messages');
        break;
      case 'club_post':
        if (legacy.clubId) navigate(`/clubs/${legacy.clubId}`);
        break;
    }
  }

  async function markAllRead() {
    const before = items;
    setItems((prev) => prev.map((n) => ({ ...n, isRead: true })));
    clearUnreadCount();
    try {
      await markAllNotificationsRead();
    } catch {
      setItems(before);
      void refreshUnreadCount();
    }
  }

  const unreadCount = items.reduce((acc, n) => acc + (n.isRead ? 0 : 1), 0);
  const showEmpty = !loading && items.length === 0 && !error;

  return (
    <div className="min-h-screen bg-background">
      <div className="sticky top-0 z-10 bg-background/80 backdrop-blur-sm border-b">
        <div className="max-w-2xl mx-auto px-4 py-4 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <h1 className="text-2xl font-bold">Notifications</h1>
            {unreadCount > 0 && (
              <Badge variant="default" className="bg-primary text-primary-foreground">
                {unreadCount}
              </Badge>
            )}
          </div>
          {unreadCount > 0 && (
            <Button
              variant="ghost"
              size="sm"
              onClick={markAllRead}
              className="text-primary hover:text-primary"
            >
              Mark all read
            </Button>
          )}
        </div>
      </div>

      <div className="border-b overflow-x-auto">
        <div className="max-w-2xl mx-auto flex">
          {FILTERS.map((f) => (
            <button
              key={f.id}
              onClick={() => setFilter(f.id)}
              className="px-5 py-3 text-sm font-medium whitespace-nowrap transition-colors"
              style={{
                fontWeight: filter === f.id ? 700 : 500,
                color: filter === f.id ? '#0F1419' : '#536471',
                borderBottom: filter === f.id ? '3px solid #1D9BF0' : '3px solid transparent',
              }}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      <div className="max-w-2xl mx-auto">
        {error && (
          <div className="px-4 py-3 text-sm text-red-600 border-b border-red-200 bg-red-50">
            {error}
          </div>
        )}

        {/* Follow Requests section — only renders when there are pending requests */}
        {(filter === 'all' || filter === 'follows') && pendingRequests.length > 0 && (
          <div className="border-b">
            <div className="px-4 py-3 text-sm font-semibold text-foreground">
              Follow requests · {pendingRequests.length}
            </div>
            {pendingRequests.map((req) => {
              const busy = pendingBusy[req.id];
              return (
                <div key={req.id} className="px-4 py-3 flex items-center gap-3 border-t border-border/40">
                  <div
                    onClick={() => navigate(`/profile/${req.username}`)}
                    className="w-10 h-10 rounded-full bg-muted flex items-center justify-center overflow-hidden cursor-pointer flex-shrink-0"
                  >
                    {req.avatar ? (
                      <img src={req.avatar} alt="" className="w-full h-full object-cover" />
                    ) : (
                      <span className="text-sm font-semibold text-muted-foreground">
                        {(req.name || req.username).charAt(0).toUpperCase()}
                      </span>
                    )}
                  </div>
                  <div className="flex-1 min-w-0 cursor-pointer" onClick={() => navigate(`/profile/${req.username}`)}>
                    <div className="text-sm font-semibold truncate">{req.name}</div>
                    <div className="text-xs text-muted-foreground truncate">@{req.username} · wants to follow you</div>
                  </div>
                  <button
                    aria-label="Accept and follow back"
                    title="Accept & follow back"
                    onClick={() => handleAcceptRequest(req)}
                    disabled={!!busy}
                    className="w-9 h-9 rounded-full bg-[#1D9BF0] text-white flex items-center justify-center disabled:opacity-50 hover:bg-[#1a8cd8] transition-colors"
                  >
                    <Check className="w-5 h-5" />
                  </button>
                  <button
                    aria-label="Decline"
                    title="Decline"
                    onClick={() => handleDeclineRequest(req)}
                    disabled={!!busy}
                    className="w-9 h-9 rounded-full bg-muted text-foreground flex items-center justify-center disabled:opacity-50 hover:bg-muted/70 transition-colors"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>
              );
            })}
          </div>
        )}

        {loading && items.length === 0 ? (
          <div className="py-16 flex justify-center">
            <Loader2 className="w-6 h-6 animate-spin text-muted-foreground" />
          </div>
        ) : showEmpty ? (
          <div className="py-16 px-6 text-center">
            <div className="w-16 h-16 mx-auto mb-4 rounded-full bg-muted flex items-center justify-center">
              <Bell className="w-8 h-8 text-muted-foreground" />
            </div>
            <h3 className="text-xl font-semibold mb-2">No notifications yet</h3>
            <p className="text-muted-foreground max-w-sm mx-auto">
              When someone interacts with your posts or profile, you'll see it here.
            </p>
          </div>
        ) : (
          <>
            {items
              .filter((n) => n.type !== 'follow_request')
              .map((n) => (
                <div key={n.id} ref={(el) => registerSeen(el, n.id, n.isRead)}>
                  <NotificationItem notification={toLegacy(n)} onClick={handleClick} />
                </div>
              ))}
            <div ref={sentinelRef} />
            {loadingMore && (
              <div className="py-6 flex justify-center">
                <Loader2 className="w-5 h-5 animate-spin text-muted-foreground" />
              </div>
            )}
            {!hasMore && items.length > 0 && (
              <div className="py-6 text-center text-xs text-muted-foreground">
                You're all caught up
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
