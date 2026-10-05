import React, { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '@/hooks/useAuth';
import { useToast } from '@/hooks/use-toast';
import { toast } from 'sonner';
import { SEO } from '@/components/SEO';
import { SharedPostCard } from '@/components/SharedPostCard';
import { AlertCircle, Check, CheckCheck, Loader2, MoreHorizontal } from 'lucide-react';
import { useInbox } from '@/hooks/useInbox';
import { useChat, ChatMessage } from '@/hooks/useChat';
import { useDebounce } from '@/hooks/useDebounce';
import { ApiConversation, ConversationParticipant, deleteMessageApi } from '@/lib/api/messages';
import { isVideoPost, messagePreviewLabel, sharedPostHref } from '@/lib/sharedPost';
import { ImageViewer } from '@/components/ImageViewer';
import { searchUsers } from '@/lib/api/users';
import {
  blockUserApi,
  fetchBlockedUsers,
  fetchMutedUsers,
  muteUserApi,
  unblockUserApi,
  unmuteUserApi,
} from '@/lib/api/blocks';
import { followUserApi, unfollowUserApi } from '@/lib/api/follows';
import { apiErrorMessage } from '@/lib/apiClient';

// ─── Helpers ─────────────────────────────────────────────────────────────────

function getOtherParticipant(conv: ApiConversation, myId: string) {
  return conv.participants.find((p) => p.id !== myId) ?? conv.participants[0];
}

/** Pick the person we're talking to out of any participant list. */
/** Shared style for rows in the long-press action sheet. */
const sheetBtn: React.CSSProperties = {
  width: '100%',
  padding: '14px 16px',
  background: 'transparent',
  border: 'none',
  textAlign: 'left',
  fontSize: 16,
  fontWeight: 600,
  color: '#0F1419',
  cursor: 'pointer',
  borderRadius: 12,
};

function otherOf(participants: ConversationParticipant[], myId: string) {
  return participants.find((p) => p.id !== myId) ?? participants[0] ?? null;
}

/**
 * WhatsApp-style status ticks for the sender's own bubbles:
 *   read      → two blue ticks (recipient opened the chat)
 *   delivered → two ticks (recipient's app fetched the message)
 *   sent      → one tick (accepted by the server)
 * Sits next to the time in the bubble's lower-right corner.
 */
function MessageTicks({ readAt, deliveredAt, createdAt, onLight = false }: {
  readAt: number | null;
  deliveredAt: number;
  createdAt: number;
  /** Drawn on the chat background (under a share card), not on the blue bubble. */
  onLight?: boolean;
}) {
  const size = { width: 15, height: 15, flexShrink: 0 } as const;
  if (readAt != null) {
    // Blue that stays visible on the sender's blue bubble — WhatsApp's read-blue
    // on a light chip; here the bubble is #1D9BF0, so use a light cyan.
    return <CheckCheck style={{ ...size, color: onLight ? '#1D9BF0' : '#7FFFEF' }} aria-label="Read" />;
  }
  if (deliveredAt >= createdAt) {
    return <CheckCheck style={{ ...size, opacity: 0.85 }} aria-label="Delivered" />;
  }
  return <Check style={{ ...size, opacity: 0.85 }} aria-label="Sent" />;
}

/**
 * A message's one-line label (reply quotes, the "Replying to" bar) — the same
 * rule as the inbox row (`messagePreviewLabel`, lib/sharedPost.ts), fed from
 * the full message instead of `GET /conversations`' summary fields.
 */
function chatMessageLabel(m: ChatMessage): string {
  return messagePreviewLabel({
    body: m.body,
    mediaUrl: m.mediaUrl,
    sharedPostId: m.sharedPostId,
    sharedPostMediaType: m.sharedPost && isVideoPost(m.sharedPost) ? 'video' : null,
    documentName: m.document?.name ?? null,
    deletedForEveryone: m.deletedForEveryone,
  });
}

function clip(text: string, max: number): string {
  return text.length > max ? `${text.slice(0, max)}…` : text;
}

function fmtTime(ts: number | undefined | null): string {
  if (!ts) return '';
  const seconds = Math.floor((Date.now() - ts) / 1000);
  if (seconds < 60) return 'now';
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m`;
  if (seconds < 86400) return `${Math.floor(seconds / 3600)}h`;
  if (seconds < 604800) return `${Math.floor(seconds / 86400)}d`;
  return new Date(ts).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

function groupByDate(msgs: ChatMessage[]) {
  const groups: Array<{ type: 'date'; date: string } | { type: 'message'; msg: ChatMessage }> = [];
  let lastDate = '';
  for (const msg of msgs) {
    const d = new Date(msg.createdAt).toLocaleDateString('en-US', {
      month: 'short', day: 'numeric', year: 'numeric',
    });
    if (d !== lastDate) { groups.push({ type: 'date', date: d }); lastDate = d; }
    groups.push({ type: 'message', msg });
  }
  return groups;
}

// ─── NewMessageModal ──────────────────────────────────────────────────────────

function NewMessageModal({ myId, onClose, onStart, openWith }: {
  myId: string;
  onClose: () => void;
  onStart: (convId: string) => void;
  /** `useInbox().openWith` — creates the conversation AND refreshes the inbox. */
  openWith: (targetUserId: string) => Promise<string>;
}) {
  const [q, setQ] = useState('');
  const dq = useDebounce(q, 300);
  const [users, setUsers] = useState<{ id: string; name: string; username: string; avatar: string | null }[]>([]);
  const [searching, setSearching] = useState(false);
  const [starting, setStarting] = useState<string | null>(null);

  useEffect(() => {
    const term = dq.trim();
    if (!term) { setUsers([]); return; }
    let cancelled = false;
    setSearching(true);
    searchUsers(term, 10)
      .then((res) => {
        if (cancelled) return;
        setUsers(res.filter((u) => u.id !== myId).map((u) => ({
          id: u.id, name: u.name, username: u.username, avatar: u.avatar,
        })));
      })
      .catch(() => { if (!cancelled) setUsers([]); })
      .finally(() => { if (!cancelled) setSearching(false); });
    return () => { cancelled = true; };
  }, [dq, myId]);

  async function handleStart(userId: string) {
    setStarting(userId);
    try {
      // Go through the inbox hook rather than POSTing directly: it also
      // refreshes the conversation list, so the new thread is present by the
      // time we select it (Issue 11).
      const conversationId = await openWith(userId);
      onStart(conversationId);
    } catch (e) {
      // The server enforces the recipient's "who can message me" setting and
      // returns the exact copy to show (e.g. "Follow @x to send a message").
      const err = e as { status?: number; message?: string };
      toast.error(
        err?.status === 403 && err.message ? err.message : 'Could not start this conversation',
      );
    } finally {
      setStarting(null);
    }
  }

  return (
    <div style={{
      position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)',
      display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 9999,
    }}>
      <div style={{ background: '#fff', borderRadius: 16, width: '100%', maxWidth: 480, padding: 24 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 16 }}>
          <span style={{ fontWeight: 700, fontSize: 18 }}>New Message</span>
          <button onClick={onClose} style={{ background: 'none', border: 'none', fontSize: 20, cursor: 'pointer' }}>✕</button>
        </div>
        <div style={{ position: 'relative', marginBottom: 12 }}>
          {searching && <Loader2 style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)', width: 16, height: 16, color: '#1D9BF0' }} className="animate-spin" />}
          <input
            autoFocus
            placeholder="Search people..."
            value={q}
            onChange={(e) => setQ(e.target.value)}
            style={{
              width: '100%', padding: '8px 12px 8px 36px', borderRadius: 20,
              border: '1px solid #EFF3F4', background: '#EFF3F4', fontSize: 14, outline: 'none',
            }}
          />
        </div>
        <div style={{ maxHeight: 300, overflowY: 'auto' }}>
          {users.length === 0 && dq.trim() && !searching && (
            <div style={{ textAlign: 'center', padding: 24, color: '#536471' }}>No users found</div>
          )}
          {users.map((u) => (
            <button
              key={u.id}
              disabled={starting === u.id}
              onClick={() => handleStart(u.id)}
              style={{
                display: 'flex', alignItems: 'center', gap: 12, width: '100%',
                padding: '10px 12px', border: 'none', background: 'transparent',
                cursor: 'pointer', borderRadius: 8, textAlign: 'left',
              }}
              onMouseEnter={(e) => (e.currentTarget.style.background = '#F7F9F9')}
              onMouseLeave={(e) => (e.currentTarget.style.background = 'transparent')}
            >
              <div style={{
                width: 40, height: 40, borderRadius: '50%', background: '#1D9BF0',
                color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center',
                fontWeight: 600, fontSize: 16, flexShrink: 0, overflow: 'hidden',
              }}>
                {u.avatar
                  ? <img src={u.avatar} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                  : (u.name || '?')[0].toUpperCase()
                }
              </div>
              <div>
                <div style={{ fontWeight: 600, color: '#0F1419', fontSize: 15 }}>{u.name}</div>
                <div style={{ fontSize: 13, color: '#536471' }}>@{u.username}</div>
              </div>
              {starting === u.id && <Loader2 className="animate-spin ml-auto" style={{ width: 16, height: 16, color: '#1D9BF0' }} />}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

// ─── ConversationList ─────────────────────────────────────────────────────────

function ConversationList({ myId, conversations, loading, onSelect, activeConvId, onNew }: {
  myId: string;
  conversations: ApiConversation[];
  loading: boolean;
  onSelect: (conv: ApiConversation) => void;
  activeConvId: string | null;
  onNew: () => void;
}) {
  const [filter, setFilter] = useState('');

  const filtered = conversations.filter((c) => {
    if (!filter) return true;
    const other = getOtherParticipant(c, myId);
    return (
      other.name.toLowerCase().includes(filter.toLowerCase()) ||
      other.username.toLowerCase().includes(filter.toLowerCase())
    );
  });

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
      <div style={{ padding: '16px 20px', borderBottom: '1px solid #EFF3F4' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
          <span style={{ fontSize: 20, fontWeight: 700, color: '#0F1419' }}>Messages</span>
          <button
            onClick={onNew}
            style={{
              width: 32, height: 32, borderRadius: '50%', border: 'none',
              background: '#1D9BF0', color: '#fff', fontSize: 18, cursor: 'pointer',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
            }}
          >+</button>
        </div>
        <input
          placeholder="Search messages..."
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          style={{
            width: '100%', padding: '8px 12px', borderRadius: 20,
            border: '1px solid #EFF3F4', background: '#EFF3F4', fontSize: 14, outline: 'none',
          }}
        />
      </div>

      <div style={{ flex: 1, overflowY: 'auto' }}>
        {loading && conversations.length === 0 ? (
          <div style={{ display: 'flex', justifyContent: 'center', padding: 40 }}>
            <Loader2 className="animate-spin" style={{ color: '#1D9BF0', width: 24, height: 24 }} />
          </div>
        ) : filtered.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '60px 20px' }}>
            <div style={{ fontSize: 48, marginBottom: 16 }}>✉️</div>
            <div style={{ fontSize: 18, fontWeight: 600, color: '#0F1419', marginBottom: 8 }}>No messages yet</div>
            <div style={{ fontSize: 14, color: '#536471', marginBottom: 20 }}>Start a conversation!</div>
            <button
              onClick={onNew}
              style={{
                padding: '10px 24px', borderRadius: 9999, background: '#1D9BF0',
                color: '#fff', fontSize: 15, fontWeight: 700, border: 'none', cursor: 'pointer',
              }}
            >New Message</button>
          </div>
        ) : filtered.map((conv) => {
          const other = getOtherParticipant(conv, myId);
          const isActive = conv.id === activeConvId;
          return (
            <div
              key={conv.id}
              onClick={() => onSelect(conv)}
              style={{
                display: 'flex', alignItems: 'center', gap: 12, padding: '12px 16px',
                cursor: 'pointer', background: isActive ? '#F0F8FF' : 'transparent',
                borderBottom: '1px solid #EFF3F4', transition: 'background 0.1s',
              }}
              onMouseEnter={(e) => { if (!isActive) e.currentTarget.style.background = '#F7F9F9'; }}
              onMouseLeave={(e) => { if (!isActive) e.currentTarget.style.background = 'transparent'; }}
            >
              {/* The ENTIRE inbox row opens the chat — the avatar and name are
                  intentionally not links here. Profile navigation lives in the
                  open chat's header instead. */}
              <div
                style={{
                  width: 48, height: 48, borderRadius: '50%', background: '#1D9BF0',
                  color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center',
                  fontWeight: 600, fontSize: 18, flexShrink: 0, overflow: 'hidden',
                }}
              >
                {other.avatar
                  ? <img src={other.avatar} alt="" style={{ width: '100%', height: '100%', borderRadius: '50%', objectFit: 'cover' }} />
                  : (other.name || '?')[0].toUpperCase()
                }
              </div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 4 }}>
                  <span
                    style={{
                      fontWeight: conv.unreadCount > 0 ? 800 : 600, color: '#0F1419', fontSize: 15,
                      overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
                    }}
                  >{other.name}</span>
                  <span style={{ fontSize: 13, color: '#536471', flexShrink: 0, marginLeft: 8 }}>
                    {fmtTime(conv.lastMessage?.createdAt ?? conv.lastMessageAt)}
                  </span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <div style={{
                    fontSize: 14,
                    color: conv.unreadCount > 0 ? '#0F1419' : '#536471',
                    fontWeight: conv.unreadCount > 0 ? 600 : 400,
                    overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
                  }}>
                    {/* P-f, the same on every client: "📹 Shared a clip",
                        "Shared a post", "📷 Photo", "📎 <file>", "This message
                        was deleted" — the apps used to call every empty body a
                        photo, so a shared clip read "photo sent / received". */}
                    {conv.lastMessage?.senderId === myId ? 'You: ' : ''}
                    {messagePreviewLabel(conv.lastMessage) || 'Start chatting...'}
                  </div>
                  {conv.unreadCount > 0 && (
                    <div style={{
                      minWidth: 20, height: 20, borderRadius: 10, background: '#1D9BF0',
                      color: '#fff', fontSize: 12, fontWeight: 700,
                      display: 'flex', alignItems: 'center', justifyContent: 'center',
                      padding: '0 6px', marginLeft: 8,
                    }}>{conv.unreadCount}</div>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ─── ChatHeaderMenu ───────────────────────────────────────────────────────────

const menuItemStyle: React.CSSProperties = {
  display: 'block', width: '100%', padding: '10px 16px', border: 'none',
  background: 'transparent', textAlign: 'left', fontSize: 14, color: '#0F1419',
  cursor: 'pointer', whiteSpace: 'nowrap',
};

/** Overflow menu in the chat header: block, follow, mute, view profile. */
function ChatHeaderMenu({ otherId, otherUsername, onBlocked }: {
  otherId: string;
  otherUsername: string;
  /** Fired after a successful block so the caller can close the thread. */
  onBlocked: () => void;
}) {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [isBlocked, setIsBlocked] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [isFollowing, setIsFollowing] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  // Follow state comes from the live auth user, same as the profile page does.
  useEffect(() => {
    setIsFollowing(!!user?.followingList?.includes(otherId));
  }, [user?.followingList, otherId]);

  // Block/mute state isn't carried on the conversation payload, so read the
  // viewer's own lists — but only once the menu is actually opened.
  useEffect(() => {
    if (!open || !otherId) return;
    let cancelled = false;
    Promise.all([fetchBlockedUsers(), fetchMutedUsers()])
      .then(([blocked, muted]) => {
        if (cancelled) return;
        setIsBlocked(blocked.some((u) => u.id === otherId));
        setIsMuted(muted.some((u) => u.id === otherId));
      })
      .catch(() => { /* menu still works; labels just show the default state */ });
    return () => { cancelled = true; };
  }, [open, otherId]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [open]);

  async function run(key: string, fn: () => Promise<void>) {
    if (busy) return;
    setBusy(key);
    try {
      await fn();
    } catch (e) {
      toast.error(apiErrorMessage(e));
    } finally {
      setBusy(null);
    }
  }

  const handleBlock = () => run('block', async () => {
    if (isBlocked) {
      await unblockUserApi(otherId);
      setIsBlocked(false);
      toast.success(`Unblocked @${otherUsername}`);
      setOpen(false);
      return;
    }
    await blockUserApi(otherId);
    setIsBlocked(true);
    toast.success(`Blocked @${otherUsername}`);
    setOpen(false);
    onBlocked();
  });

  const handleFollow = () => run('follow', async () => {
    if (isFollowing) {
      await unfollowUserApi(otherId);
      setIsFollowing(false);
      toast.success(`Unfollowed @${otherUsername}`);
    } else {
      const { status } = await followUserApi(otherId);
      setIsFollowing(status === 'accepted');
      toast.success(status === 'pending' ? 'Follow request sent' : `Following @${otherUsername}`);
    }
    setOpen(false);
  });

  const handleMute = () => run('mute', async () => {
    if (isMuted) {
      await unmuteUserApi(otherId);
      setIsMuted(false);
      toast.success(`Unmuted @${otherUsername}`);
    } else {
      await muteUserApi(otherId);
      setIsMuted(true);
      toast.success(`Muted @${otherUsername}`);
    }
    setOpen(false);
  });

  return (
    <div ref={rootRef} style={{ position: 'relative', marginLeft: 'auto' }}>
      <button
        type="button"
        aria-label="Conversation options"
        onClick={() => setOpen((v) => !v)}
        style={{
          width: 34, height: 34, borderRadius: '50%', border: 'none', background: 'none',
          display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer',
          color: '#536471',
        }}
      >
        <MoreHorizontal style={{ width: 20, height: 20 }} />
      </button>

      {open && (
        <div style={{
          position: 'absolute', top: 40, right: 0, zIndex: 50, minWidth: 190,
          background: '#fff', border: '1px solid #EFF3F4', borderRadius: 12,
          boxShadow: '0 8px 24px rgba(0,0,0,0.12)', padding: '6px 0', overflow: 'hidden',
        }}>
          <button
            type="button"
            onClick={handleBlock}
            disabled={busy !== null}
            style={{ ...menuItemStyle, color: '#F4212E' }}
          >
            {busy === 'block' ? '…' : isBlocked ? `Unblock @${otherUsername}` : `Block @${otherUsername}`}
          </button>
          <button type="button" onClick={handleFollow} disabled={busy !== null} style={menuItemStyle}>
            {busy === 'follow' ? '…' : isFollowing ? `Unfollow @${otherUsername}` : `Follow @${otherUsername}`}
          </button>
          <button type="button" onClick={handleMute} disabled={busy !== null} style={menuItemStyle}>
            {busy === 'mute' ? '…' : isMuted ? 'Unmute' : 'Mute'}
          </button>
          <button
            type="button"
            onClick={() => { setOpen(false); if (otherUsername) navigate(`/profile/${otherUsername}`); }}
            style={menuItemStyle}
          >
            View profile
          </button>
        </div>
      )}
    </div>
  );
}

// ─── ChatView ─────────────────────────────────────────────────────────────────

function ChatView({ convId, conv, myId, markRead, onBack }: {
  convId: string;
  /** Inbox row for this thread — null while the list hasn't caught up yet. */
  conv: ApiConversation | null;
  myId: string;
  markRead: (id: string) => void;
  onBack: () => void;
}) {
  const { toast: uiToast } = useToast();
  const navigate = useNavigate();
  const { messages, participants, loading, loadingOlder, hasOlder, loadOlderMessages, sendMessage, dropMessage, tombstoneMessage } = useChat(convId);
  // ── Chat gestures (WhatsApp parity) ────────────────────────────────────
  // Swipe a bubble sideways → reply to that specific message.
  // Press and hold 1.5s → action sheet with Delete for me / Delete for
  // everyone / Copy.
  const [swipeId, setSwipeId] = useState<string | null>(null);
  const [swipeDx, setSwipeDx] = useState(0);
  const [actionMsg, setActionMsg] = useState<ChatMessage | null>(null);
  const touchStart = useRef<{ x: number; y: number } | null>(null);
  const longPressTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Tap a photo → full-screen viewer (Instagram); tap a share card → the clip
  // in the Clips player, or the post. Decided by the bubble, not by an onClick
  // on the <img> or the card's link: the bubble captures the pointer on press,
  // and Chrome and Firefox then fire the click at the bubble, so a handler on
  // the photo or the card would never run. `tapOn` = what the press began on,
  // while it has been neither a swipe nor a long-press so far.
  const tapOn = useRef<'photo' | 'card' | null>(null);
  const [viewerSrc, setViewerSrc] = useState<string | null>(null);
  const SWIPE_TRIGGER = 44; // px before the swipe counts as "reply"
  const LONG_PRESS_MS = 1500;

  const cancelLongPress = () => {
    if (longPressTimer.current) {
      clearTimeout(longPressTimer.current);
      longPressTimer.current = null;
    }
  };

  /** Pointer handlers applied to every (non-deleted) bubble. */
  const bubbleGestures = (msg: ChatMessage) => ({
    onPointerDown: (e: React.PointerEvent) => {
      // A right-click is the browser's context menu, not a press-and-hold.
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      touchStart.current = { x: e.clientX, y: e.clientY };
      const target = e.target as Element;
      tapOn.current = target.closest('[data-chat-photo]') ? 'photo' : target.closest('[data-share-card]') ? 'card' : null;
      // Capture the pointer so a fast drag that leaves the bubble's bounds
      // (very easy with a mouse) keeps streaming move events here instead of
      // aborting the swipe via pointerleave.
      try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* unsupported */ }
      cancelLongPress();
      longPressTimer.current = setTimeout(() => {
        tapOn.current = null;
        setActionMsg(msg);
        setSwipeId(null);
        setSwipeDx(0);
        touchStart.current = null;
      }, LONG_PRESS_MS);
    },
    onPointerMove: (e: React.PointerEvent) => {
      const start = touchStart.current;
      if (!start) return;
      const dx = e.clientX - start.x;
      const dy = e.clientY - start.y;
      // Any real movement cancels the long-press (and the tap).
      if (Math.abs(dx) > 6 || Math.abs(dy) > 6) {
        cancelLongPress();
        tapOn.current = null;
      }
      // Horizontal drag only; vertical wins go to the scroller.
      if (Math.abs(dx) > Math.abs(dy) && Math.abs(dx) > 6) {
        setSwipeId(msg.id);
        setSwipeDx(Math.max(-90, Math.min(90, dx)));
      }
    },
    onPointerUp: () => {
      cancelLongPress();
      if (swipeId === msg.id && Math.abs(swipeDx) >= SWIPE_TRIGGER) setReplyTo(msg);
      setSwipeId(null);
      setSwipeDx(0);
      touchStart.current = null;
    },
    // The browser cancels the pointer stream when it claims the gesture for
    // scrolling — reset cleanly instead of leaving a half-dragged bubble.
    onPointerCancel: () => {
      cancelLongPress();
      tapOn.current = null;
      setSwipeId(null);
      setSwipeDx(0);
      touchStart.current = null;
    },
    onClick: () => {
      if (tapOn.current === 'photo' && msg.mediaUrl) setViewerSrc(msg.mediaUrl);
      // S13: the same on the sender's and the receiver's side.
      else if (tapOn.current === 'card' && msg.sharedPost) navigate(sharedPostHref(msg.sharedPost));
      tapOn.current = null;
    },
    // Holding a photo or a card must open OUR menu, not the browser's
    // (Android fires contextmenu on a long touch; iOS shows a link callout).
    onContextMenu: (e: React.MouseEvent) => {
      if (touchStart.current) e.preventDefault();
    },
    // Desktop affordance retained.
    onDoubleClick: () => setReplyTo(msg),
  });

  const runDelete = async (scope: 'me' | 'everyone') => {
    const target = actionMsg;
    setActionMsg(null);
    if (!target || !convId) return;
    try {
      await deleteMessageApi(convId, target.id, scope);
      if (scope === 'everyone') tombstoneMessage(target.id);
      else dropMessage(target.id);
    } catch (e) {
      toast.error(apiErrorMessage(e));
    }
  };
  const [inputText, setInputText] = useState('');
  const [replyTo, setReplyTo] = useState<ChatMessage | null>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  // Prefer the inbox row, but fall back to the participants the messages
  // endpoint returns so a just-created conversation still shows the person
  // instead of a placeholder (Issue 11).
  const other = (conv ? getOtherParticipant(conv, myId) : null)
    ?? otherOf(participants, myId)
    ?? { id: '', name: 'Conversation', username: '', avatar: null };
  // Delivery watermark for MY outgoing messages = the thread participants'
  // entry for the OTHER person (only the /messages endpoint carries it).
  const otherDeliveredAt = otherOf(participants, myId)?.lastDeliveredAt ?? 0;

  // Mark read on open and whenever conv changes.
  useEffect(() => {
    markRead(convId);
  }, [convId, markRead]);

  // Also mark read whenever a new message lands while the chat is open — otherwise
  // the inbox keeps a stale unread badge on a conversation the user is actively
  // viewing.
  useEffect(() => {
    if (messages.length === 0) return;
    const last = messages[messages.length - 1];
    if (last.senderId !== myId && last.readAt == null) {
      markRead(convId);
    }
  }, [messages, convId, markRead, myId]);

  // Auto-scroll: on first load and whenever the message list grows.
  useEffect(() => {
    // Scroll the message list itself, not every ancestor: `scrollIntoView`
    // also scrolled the app shell, sliding the chat's own header (name, back)
    // under the phone top bar.
    const box = messagesEndRef.current?.parentElement;
    box?.scrollTo?.({ top: box.scrollHeight, behavior: messages.length <= 30 ? 'instant' : 'smooth' });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [messages.length]);

  async function handleSend() {
    const text = inputText.trim();
    if (!text) return;
    setInputText('');
    setReplyTo(null);
    inputRef.current?.focus();
    await sendMessage(
      { body: text, replyTo: replyTo?.id },
      myId,
      (err) => uiToast({ title: 'Send failed', description: err, variant: 'destructive' }),
    );
  }

  function handleKeyDown(e: React.KeyboardEvent) {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); void handleSend(); }
  }

  const grouped = groupByDate(messages);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', background: '#fff' }}>
      {/* Header */}
      <div style={{ padding: '12px 16px', borderBottom: '1px solid #EFF3F4', display: 'flex', alignItems: 'center', gap: 12 }}>
        <button onClick={onBack} className="lg:hidden" style={{ background: 'none', border: 'none', fontSize: 20, cursor: 'pointer', color: '#0F1419', padding: 4 }}>←</button>
        <button
          type="button"
          onClick={() => other.username && navigate(`/profile/${other.username}`)}
          style={{
            display: 'flex', alignItems: 'center', gap: 12,
            background: 'none', border: 'none', padding: 0, cursor: other.username ? 'pointer' : 'default',
            textAlign: 'left',
          }}
        >
          <div style={{
            width: 40, height: 40, borderRadius: '50%', background: '#1D9BF0',
            color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center',
            fontWeight: 600, fontSize: 16, overflow: 'hidden', flexShrink: 0,
          }}>
            {other.avatar
              ? <img src={other.avatar} alt="" style={{ width: '100%', height: '100%', borderRadius: '50%', objectFit: 'cover' }} />
              : (other.name || '?')[0].toUpperCase()
            }
          </div>
          <div>
            <div style={{ fontWeight: 700, color: '#0F1419', fontSize: 15 }}>{other.name}</div>
            <div style={{ fontSize: 13, color: '#536471' }}>@{other.username}</div>
          </div>
        </button>

        {other.id && (
          <ChatHeaderMenu
            otherId={other.id}
            otherUsername={other.username}
            onBlocked={onBack}
          />
        )}
      </div>

      {/* Messages area */}
      <div style={{ flex: 1, overflowY: 'auto', padding: '16px 20px' }}>
        {/* Load older button */}
        {hasOlder && (
          <div style={{ textAlign: 'center', marginBottom: 12 }}>
            <button
              onClick={loadOlderMessages}
              disabled={loadingOlder}
              style={{
                padding: '6px 18px', borderRadius: 9999, fontSize: 13, fontWeight: 600,
                background: '#EFF3F4', border: 'none', cursor: 'pointer', color: '#536471',
                display: 'inline-flex', alignItems: 'center', gap: 6,
              }}
            >
              {loadingOlder && <Loader2 className="animate-spin" style={{ width: 14, height: 14 }} />}
              Load older messages
            </button>
          </div>
        )}

        {loading && messages.length === 0 ? (
          <div style={{ display: 'flex', justifyContent: 'center', padding: 40 }}>
            <Loader2 className="animate-spin" style={{ color: '#1D9BF0', width: 24, height: 24 }} />
          </div>
        ) : messages.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '60px 20px' }}>
            <div style={{ fontSize: 48, marginBottom: 16 }}>✉️</div>
            <div style={{ fontSize: 16, fontWeight: 600, color: '#0F1419', marginBottom: 8 }}>
              Start a conversation with {other.name}
            </div>
            <div style={{ fontSize: 14, color: '#536471' }}>Messages are private between you two.</div>
          </div>
        ) : grouped.map((item, i) => {
          if (item.type === 'date') {
            return (
              <div key={`date-${i}`} style={{ textAlign: 'center', margin: '20px 0' }}>
                <span style={{ display: 'inline-block', padding: '4px 12px', borderRadius: 12, background: '#EFF3F4', fontSize: 13, color: '#536471' }}>{item.date}</span>
              </div>
            );
          }
          const { msg } = item;
          const isMe = msg.senderId === myId;
          const repliedMsg = msg.replyTo ? messages.find((m) => m.id === msg.replyTo) : null;
          const isSending = msg._status === 'sending';
          const isFailed = msg._status === 'error';
          const isDeleted = !!msg.deletedForEveryone;
          if (!isDeleted && msg.sharedPostId) {
            // A share (S9–S11, P-j): the sender's note is an ordinary message
            // bubble — blue on the sender's side — ABOVE the card, the card is
            // the media alone, and the time / ticks sit under the card. The
            // whole group takes the bubble gestures, so a share can be replied
            // to, copied and unsent like any message.
            return (
              <div key={msg.id} style={{ display: 'flex', justifyContent: isMe ? 'flex-end' : 'flex-start', marginBottom: 12 }}>
                <div
                  {...bubbleGestures(msg)}
                  data-testid="share-message"
                  style={{
                    display: 'flex', flexDirection: 'column', alignItems: isMe ? 'flex-end' : 'flex-start', gap: 4,
                    maxWidth: '75%',
                    opacity: isSending ? 0.6 : 1,
                    transform: swipeId === msg.id ? `translateX(${swipeDx}px)` : undefined,
                    transition: swipeId === msg.id ? 'none' : 'transform 0.18s ease-out, opacity 0.2s',
                    touchAction: 'pan-y',
                    userSelect: 'none',
                    WebkitUserSelect: 'none',
                    WebkitTouchCallout: 'none',
                  }}
                >
                  {msg.body && (
                    <div
                      data-testid="share-note"
                      style={{
                        padding: '10px 14px',
                        borderRadius: isMe ? '18px 18px 4px 18px' : '18px 18px 18px 4px',
                        background: isMe ? '#1D9BF0' : '#EFF3F4',
                        color: isMe ? '#fff' : '#0F1419',
                        fontSize: 15, lineHeight: 1.4, wordBreak: 'break-word',
                      }}
                    >
                      {msg.body}
                    </div>
                  )}
                  <SharedPostCard post={msg.sharedPost} tapHandledByParent />
                  <div style={{ fontSize: 11, color: '#536471', display: 'flex', alignItems: 'center', gap: 4 }}>
                    {isFailed ? (
                      <span style={{ color: '#F4212E', fontWeight: 700, display: 'flex', alignItems: 'center', gap: 3 }}>
                        Failed
                        <AlertCircle style={{ width: 12, height: 12 }} />
                      </span>
                    ) : (
                      <>
                        {new Date(msg.createdAt).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}
                        {isMe && (isSending
                          ? <Loader2 className="animate-spin" style={{ width: 11, height: 11 }} />
                          : <MessageTicks onLight readAt={msg.readAt} deliveredAt={otherDeliveredAt} createdAt={msg.createdAt} />)}
                      </>
                    )}
                  </div>
                </div>
              </div>
            );
          }
          return (
            <div
              key={msg.id}
              style={{ display: 'flex', justifyContent: isMe ? 'flex-end' : 'flex-start', marginBottom: 12 }}
            >
              <div
                {...(isDeleted ? {} : bubbleGestures(msg))}
                style={{
                  maxWidth: '75%', padding: '10px 14px',
                  borderRadius: isMe ? '18px 18px 4px 18px' : '18px 18px 18px 4px',
                  background: isDeleted ? 'transparent' : isMe ? '#1D9BF0' : '#EFF3F4',
                  border: isDeleted ? '1px solid #CFD9DE' : undefined,
                  color: isDeleted ? '#536471' : isMe ? '#fff' : '#0F1419',
                  fontSize: 15, lineHeight: 1.4, wordBreak: 'break-word',
                  opacity: isSending ? 0.6 : 1,
                  fontStyle: isDeleted ? 'italic' : undefined,
                  transform: swipeId === msg.id ? `translateX(${swipeDx}px)` : undefined,
                  transition: swipeId === msg.id ? 'none' : 'transform 0.18s ease-out, opacity 0.2s',
                  touchAction: 'pan-y',
                  userSelect: 'none',
                  WebkitUserSelect: 'none',
                  WebkitTouchCallout: 'none',
                }}
              >
                {isDeleted && <div>This message was deleted</div>}
                {!isDeleted && repliedMsg && (
                  <div style={{
                    padding: '6px 10px', borderRadius: 8,
                    background: isMe ? 'rgba(255,255,255,0.2)' : 'rgba(0,0,0,0.05)',
                    marginBottom: 8, fontSize: 13, opacity: 0.8,
                  }}>
                    {clip(chatMessageLabel(repliedMsg), 50)}
                  </div>
                )}
                {/* A document's file also rides in mediaUrl (Android's
                    messagePreviewLabel checks it first for that reason) — it
                    is not a photo. A tap opens the viewer; see `tapOn`. */}
                {msg.mediaUrl && !msg.document && (
                  <img
                    src={msg.mediaUrl}
                    alt="Photo"
                    data-chat-photo
                    draggable={false}
                    style={{ width: '100%', borderRadius: 12, marginBottom: 8, cursor: 'zoom-in' }}
                  />
                )}
                {msg.document && (
                  <div style={{
                    display: 'flex', alignItems: 'center', gap: 12, padding: '10px 12px', borderRadius: 8,
                    background: isMe ? 'rgba(255,255,255,0.2)' : 'rgba(0,0,0,0.05)', marginBottom: 8,
                  }}>
                    <span style={{ fontSize: 24 }}>📄</span>
                    <div>
                      <div style={{ fontWeight: 600, fontSize: 14 }}>{msg.document.name}</div>
                      <div style={{ fontSize: 12, opacity: 0.7 }}>{(msg.document.size / 1024).toFixed(0)} KB</div>
                    </div>
                  </div>
                )}
                {msg.body && <div style={{ marginBottom: 4 }}>{msg.body}</div>}
                {/* Lower-right meta row: sent time (with AM/PM) then, for my
                    messages, WhatsApp-style ticks — ✓ sent, ✓✓ delivered,
                    ✓✓ blue once the recipient opens the chat, or a red "!"
                    when delivery failed (e.g. the recipient blocked me). */}
                <div style={{ fontSize: 11, opacity: 0.85, textAlign: 'right', display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: 4 }}>
                  {isFailed ? (
                    <span style={{ color: '#F4212E', fontWeight: 700, display: 'flex', alignItems: 'center', gap: 3 }}>
                      Failed
                      <AlertCircle style={{ width: 12, height: 12 }} />
                    </span>
                  ) : (
                    <>
                      {new Date(msg.createdAt).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}
                      {isMe && !isDeleted && (isSending
                        ? <Loader2 className="animate-spin" style={{ width: 11, height: 11 }} />
                        : <MessageTicks readAt={msg.readAt} deliveredAt={otherDeliveredAt} createdAt={msg.createdAt} />)}
                    </>
                  )}
                </div>
              </div>
            </div>
          );
        })}
        <div ref={messagesEndRef} />
      </div>

      <ImageViewer src={viewerSrc} onClose={() => setViewerSrc(null)} />

      {/* Long-press action sheet (WhatsApp-style) */}
      {actionMsg && (
        <div
          style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.35)', zIndex: 1000, display: 'flex', alignItems: 'flex-end', justifyContent: 'center' }}
          onClick={() => setActionMsg(null)}
        >
          <div
            style={{ width: '100%', maxWidth: 480, background: '#fff', borderRadius: '16px 16px 0 0', padding: 8, boxShadow: '0 -4px 24px rgba(0,0,0,0.18)' }}
            onClick={(e) => e.stopPropagation()}
          >
            <button
              style={sheetBtn}
              onClick={() => {
                // A share with no note copies the post's link.
                const link = !actionMsg.body && actionMsg.sharedPostId
                  ? `${window.location.origin}/post/${actionMsg.sharedPostId}`
                  : null;
                void navigator.clipboard?.writeText(link ?? actionMsg.body ?? '').catch(() => {});
                setActionMsg(null);
                toast.success(link ? 'Link copied' : 'Copied');
              }}
            >
              {!actionMsg.body && actionMsg.sharedPostId ? 'Copy link' : 'Copy'}
            </button>
            <button style={sheetBtn} onClick={() => void runDelete('me')}>
              Delete for me
            </button>
            {actionMsg.senderId === myId && (
              <button style={{ ...sheetBtn, color: '#F4212E' }} onClick={() => void runDelete('everyone')}>
                Delete for everyone
              </button>
            )}
            <button style={{ ...sheetBtn, color: '#536471' }} onClick={() => setActionMsg(null)}>
              Cancel
            </button>
          </div>
        </div>
      )}

      {/* Reply preview */}
      {replyTo && (
        <div style={{ padding: '8px 16px', background: '#F7F9F9', borderTop: '1px solid #EFF3F4', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div style={{ flex: 1 }}>
            <div style={{ fontSize: 12, color: '#536471', marginBottom: 2 }}>
              Replying to {replyTo.senderId === myId ? 'yourself' : other.name}
            </div>
            <div style={{ fontSize: 14, color: '#0F1419' }}>{clip(chatMessageLabel(replyTo), 60)}</div>
          </div>
          <button onClick={() => setReplyTo(null)} style={{ background: 'none', border: 'none', fontSize: 16, cursor: 'pointer', color: '#536471' }}>✕</button>
        </div>
      )}

      {/* Input area */}
      <div style={{ padding: '12px 16px', borderTop: '1px solid #EFF3F4', display: 'flex', alignItems: 'flex-end', gap: 8 }}>
        <textarea
          ref={inputRef}
          value={inputText}
          onChange={(e) => setInputText(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder="Type a message..."
          rows={1}
          style={{
            flex: 1, resize: 'none', border: '1px solid #EFF3F4', borderRadius: 20,
            padding: '8px 14px', fontSize: 15, outline: 'none', maxHeight: 120,
            overflowY: 'auto', lineHeight: 1.4, background: '#EFF3F4',
          }}
          onInput={(e: React.FormEvent<HTMLTextAreaElement>) => {
            const el = e.currentTarget;
            el.style.height = 'auto';
            el.style.height = Math.min(el.scrollHeight, 120) + 'px';
          }}
        />
        <button
          onClick={() => void handleSend()}
          disabled={!inputText.trim()}
          style={{
            width: 36, height: 36, borderRadius: '50%', border: 'none',
            background: inputText.trim() ? '#1D9BF0' : '#CFD9DE',
            color: '#fff', fontSize: 16, cursor: inputText.trim() ? 'pointer' : 'not-allowed',
            display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0,
          }}
        >➤</button>
      </div>
    </div>
  );
}

// ─── MessagesPage ─────────────────────────────────────────────────────────────

export default function MessagesPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { conversations, loading, markRead, openWith, refresh } = useInbox();
  // The open chat lives in the URL (`?c=<id>`), so coming back from a clip or
  // post opened from a share card (S13) lands in the same chat, not the inbox.
  const activeConvId = new URLSearchParams(location.search).get('c');
  const [showNewMessage, setShowNewMessage] = useState(false);
  const [isMobile, setIsMobile] = useState(window.innerWidth <= 768);

  useEffect(() => {
    const handle = () => setIsMobile(window.innerWidth <= 768);
    window.addEventListener('resize', handle);
    return () => window.removeEventListener('resize', handle);
  }, []);

  const activeConv = conversations.find((c) => c.id === activeConvId) ?? null;

  /**
   * Open a chat. From the inbox it's a new history entry (marked `fromInbox`,
   * so the chat's back arrow can simply pop it); switching from one open chat
   * to another replaces the entry instead of stacking chats behind each other.
   */
  function openConv(id: string, opts: { replace?: boolean } = {}) {
    const replace = opts.replace ?? !!activeConvId;
    const fromInbox = replace ? !!(location.state as { fromInbox?: boolean } | null)?.fromInbox : true;
    navigate(`${location.pathname}?c=${encodeURIComponent(id)}`, { replace, state: { fromInbox } });
  }

  function closeConv() {
    if ((location.state as { fromInbox?: boolean } | null)?.fromInbox) navigate(-1);
    else navigate(location.pathname, { replace: true });
  }

  function selectConv(conv: ApiConversation) {
    openConv(conv.id);
    if (conv.unreadCount > 0) markRead(conv.id);
  }

  // Auto-open from URL params: ?user=<id>&name=…&username=… or ?to=<username>
  // The `?user=` entry is replaced by the chat's own, so back doesn't reopen it.
  useEffect(() => {
    if (!user) return;
    const params = new URLSearchParams(location.search);
    const targetId = params.get('user');
    if (!targetId || targetId === user.id) return;
    openWith(targetId).then((convId) => openConv(convId, { replace: true })).catch(() => {});
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.search, user?.id]);

  async function handleNewStart(convId: string) {
    setShowNewMessage(false);
    openConv(convId);
  }

  if (!user) {
    return (
      <div className="flex h-screen items-center justify-center">
        <Loader2 className="animate-spin w-8 h-8 text-primary" />
      </div>
    );
  }

  const listPanel = (
    <ConversationList
      myId={user.id}
      conversations={conversations}
      loading={loading}
      onSelect={selectConv}
      activeConvId={activeConvId}
      onNew={() => setShowNewMessage(true)}
    />
  );

  // Keyed on the id, not on the inbox row: a conversation that isn't in the
  // list yet still gets a chat pane (it fills its header from the thread's own
  // participants) instead of dropping through to the placeholder (Issue 11).
  const chatPanel = activeConvId ? (
    <ChatView
      key={activeConvId}
      convId={activeConvId}
      conv={activeConv}
      myId={user.id}
      markRead={markRead}
      onBack={() => { closeConv(); void refresh(true); }}
    />
  ) : (
    <div className="flex flex-col items-center justify-center h-full p-10">
      <div className="text-6xl mb-5">✉️</div>
      <div className="text-2xl font-bold text-foreground mb-2">Select a message</div>
      <div className="text-sm text-muted-foreground text-center max-w-md">
        Choose from your existing conversations or start a new one.
      </div>
    </div>
  );

  return (
    // dvh (dynamic viewport height) so the layout contracts when the mobile
    // on-screen keyboard opens, keeping the chat input row visible (issue #6).
    <div className="flex h-[100dvh] max-h-[100dvh]">
      <SEO
        title="Messages"
        description="Direct messages and conversations on Lokips"
        keywords="messages, DM, chat, conversations"
        canonical={`${window.location.origin}/messages`}
      />

      {isMobile ? (
        <div style={{ flex: 1, minWidth: 0, width: '100%', height: '100%' }}>
          {activeConvId ? chatPanel : listPanel}
        </div>
      ) : (
        <>
          <div className="w-full lg:w-[400px] flex-shrink-0 lg:border-r lg:border-border">{listPanel}</div>
          <div className="flex-1">{chatPanel}</div>
        </>
      )}

      {showNewMessage && (
        <NewMessageModal
          myId={user.id}
          onClose={() => setShowNewMessage(false)}
          onStart={handleNewStart}
          openWith={openWith}
        />
      )}
    </div>
  );
}
