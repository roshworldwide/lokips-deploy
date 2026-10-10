import React, { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '@/hooks/useAuth';
import { useLanguage } from '@/contexts/LanguageContext';
import { useToast } from '@/hooks/use-toast';
import { toast } from 'sonner';
import { SEO } from '@/components/SEO';
import { SharedPostCard } from '@/components/SharedPostCard';
import { AlertCircle, ArrowLeft, Check, CheckCheck, CornerUpLeft, FileText, Image as ImageIcon, Loader2, MoreHorizontal, SendHorizontal, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useInbox } from '@/hooks/useInbox';
import { useChat, ChatMessage } from '@/hooks/useChat';
import { useDebounce } from '@/hooks/useDebounce';
import { ApiConversation, ConversationLastMessage, ConversationParticipant, deleteMessageApi } from '@/lib/api/messages';
import { ImageViewer } from '@/components/ImageViewer';
import { searchUsers, uploadFile } from '@/lib/api/users';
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
  color: 'inherit',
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
 * Sits next to the time under the last bubble of a run.
 */
function MessageTicks({ readAt, deliveredAt, createdAt }: { readAt: number | null; deliveredAt: number; createdAt: number }) {
  const size = { width: 15, height: 15, flexShrink: 0 } as const;
  if (readAt != null) {
    // Under the bubble, on the page: the brand blue reads as "seen".
    return <CheckCheck style={{ ...size, color: '#1D9BF0' }} aria-label="Read" />;
  }
  if (deliveredAt >= createdAt) {
    return <CheckCheck style={{ ...size, opacity: 0.85 }} aria-label="Delivered" />;
  }
  return <Check style={{ ...size, opacity: 0.85 }} aria-label="Sent" />;
}

/**
 * The inbox line for the last message. The sender's words win; a body-less
 * message is labelled from what it carries (`GET /conversations`' additive
 * fields). The apps called every empty body "📷 Photo", so a shared clip read
 * as "photo sent / received" on both sides; this used to fall through to the
 * placeholder. Same rule as Android's `messagePreviewLabel` (Message.kt).
 */
function lastMessageLabel(m: ConversationLastMessage | null): string {
  if (!m) return '';
  if (m.body) return m.body;
  if (m.sharedPostId) return m.sharedPostMediaType === 'video' ? 'Shared a clip' : 'Shared a post';
  if (m.mediaUrl) return 'Photo';
  return '';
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

/** "Today", "Yesterday", a weekday this week, else "Oct 3" (+ year when not this year). */
function dayLabel(ts: number): string {
  const d = new Date(ts);
  const now = new Date();
  const days = Math.round((new Date(now.toDateString()).getTime() - new Date(d.toDateString()).getTime()) / 86_400_000);
  if (days === 0) return 'Today';
  if (days === 1) return 'Yesterday';
  if (days > 1 && days < 7) return d.toLocaleDateString('en-US', { weekday: 'long' });
  return d.toLocaleDateString('en-US', {
    month: 'short', day: 'numeric', year: d.getFullYear() === now.getFullYear() ? undefined : 'numeric',
  });
}

/** Same sender, under 5 minutes apart — drawn as one run of bubbles. */
const RUN_GAP_MS = 5 * 60 * 1000;
function sameRun(a: ChatMessage | undefined, b: ChatMessage | undefined): boolean {
  return !!a && !!b && a.senderId === b.senderId && Math.abs(b.createdAt - a.createdAt) < RUN_GAP_MS;
}

function ChatAvatar({ src, name, size }: { src: string | null | undefined; name: string; size: number }) {
  return (
    <div
      className="flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-[#1D9BF0] font-semibold text-white"
      style={{ width: size, height: size, fontSize: Math.round(size * 0.4) }}
    >
      {src ? <img src={src} alt="" className="size-full object-cover" /> : (name || '?')[0].toUpperCase()}
    </div>
  );
}

function groupByDate(msgs: ChatMessage[]) {
  const groups: Array<{ type: 'date'; date: string } | { type: 'message'; msg: ChatMessage }> = [];
  let lastDate = '';
  for (const msg of msgs) {
    const d = dayLabel(msg.createdAt);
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
  const { t } = useLanguage();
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
          <span style={{ fontSize: 20, fontWeight: 700, color: '#0F1419' }}>{t('messages.title', 'Messages')}</span>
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
          placeholder={t('messages.search_messages', 'Search messages...')}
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
            <div style={{ fontSize: 18, fontWeight: 600, color: '#0F1419', marginBottom: 8 }}>{t('messages.no_messages', 'No messages yet')}</div>
            <div style={{ fontSize: 14, color: '#536471', marginBottom: 20 }}>{t('messages.write_message', 'Start a conversation!')}</div>
            <button
              onClick={onNew}
              style={{
                padding: '10px 24px', borderRadius: 9999, background: '#1D9BF0',
                color: '#fff', fontSize: 15, fontWeight: 700, border: 'none', cursor: 'pointer',
              }}
            >{t('messages.new_message', 'New Message')}</button>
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
                    {conv.lastMessage?.senderId === myId ? 'You: ' : ''}
                    {lastMessageLabel(conv.lastMessage) || 'Start chatting...'}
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
  const { t } = useLanguage();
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
  // Tap a photo → full-screen viewer (Instagram). Decided by the bubble, not
  // by an onClick on the <img>: the bubble captures the pointer on press, and
  // Chrome and Firefox then fire the click at the bubble, so a handler on the
  // photo would never run. `photoTap` = the press began on the photo and has
  // been neither a swipe nor a long-press so far.
  const photoTap = useRef(false);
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
      touchStart.current = { x: e.clientX, y: e.clientY };
      photoTap.current = !!(e.target as Element).closest('[data-chat-photo]');
      // Capture the pointer so a fast drag that leaves the bubble's bounds
      // (very easy with a mouse) keeps streaming move events here instead of
      // aborting the swipe via pointerleave.
      try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* unsupported */ }
      cancelLongPress();
      longPressTimer.current = setTimeout(() => {
        photoTap.current = false;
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
      // Any real movement cancels the long-press (and the photo tap).
      if (Math.abs(dx) > 6 || Math.abs(dy) > 6) {
        cancelLongPress();
        photoTap.current = false;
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
      photoTap.current = false;
      setSwipeId(null);
      setSwipeDx(0);
      touchStart.current = null;
    },
    onClick: () => {
      if (photoTap.current && msg.mediaUrl) setViewerSrc(msg.mediaUrl);
      photoTap.current = false;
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
    messagesEndRef.current?.scrollIntoView({ behavior: messages.length <= 30 ? 'instant' : 'smooth' });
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

  // Photo messages: pick → POST /uploads → send with mediaUrl (and any typed
  // caption). The backend already accepts body-less media messages.
  const fileRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  async function handlePhoto(file: File | undefined) {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      toast.error('Only photos can be sent here');
      return;
    }
    setUploading(true);
    try {
      const mediaUrl = await uploadFile(file);
      const caption = inputText.trim();
      setInputText('');
      setReplyTo(null);
      await sendMessage(
        { body: caption, replyTo: replyTo?.id, mediaUrl },
        myId,
        (err) => uiToast({ title: 'Send failed', description: err, variant: 'destructive' }),
      );
    } catch (e) {
      toast.error(apiErrorMessage(e));
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  }

  const grouped = groupByDate(messages);
  const msgAt = (i: number) => {
    const item = grouped[i];
    return item && item.type === 'message' ? item.msg : undefined;
  };
  const timeOf = (m: ChatMessage) => new Date(m.createdAt).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
  const quoteText = (m: ChatMessage) => m.body || (m.mediaUrl ? 'Photo' : m.sharedPostId ? 'Shared a post' : 'Message');

  return (
    <div className="flex h-full flex-col bg-background text-foreground">
      {/* Header */}
      <div className="flex items-center gap-3 border-b border-border px-4 py-2.5">
        <button onClick={onBack} aria-label="Back" className="-ml-2 rounded-full p-2 hover:bg-muted lg:hidden">
          <ArrowLeft className="size-5" />
        </button>
        <button
          type="button"
          onClick={() => other.username && navigate(`/profile/${other.username}`)}
          className={cn('flex min-w-0 flex-1 items-center gap-3 text-left', other.username ? 'cursor-pointer' : 'cursor-default')}
        >
          <ChatAvatar src={other.avatar} name={other.name} size={40} />
          <div className="min-w-0">
            <div className="truncate text-[15px] font-bold leading-5">{other.name}</div>
            {other.username && <div className="truncate text-[13px] leading-4 text-muted-foreground">@{other.username}</div>}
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
      <div className="flex-1 overflow-y-auto px-4 py-4">
        {hasOlder && (
          <div className="mb-3 text-center">
            <button
              onClick={loadOlderMessages}
              disabled={loadingOlder}
              className="inline-flex items-center gap-1.5 rounded-full bg-muted px-4 py-1.5 text-[13px] font-semibold text-muted-foreground hover:text-foreground"
            >
              {loadingOlder && <Loader2 className="size-3.5 animate-spin" />}
              Load older messages
            </button>
          </div>
        )}

        {loading && messages.length === 0 ? (
          <div className="flex justify-center p-10">
            <Loader2 className="size-6 animate-spin text-[#1D9BF0]" />
          </div>
        ) : messages.length === 0 ? (
          <div className="flex flex-col items-center px-5 py-14 text-center">
            <ChatAvatar src={other.avatar} name={other.name} size={64} />
            <div className="mt-3 text-[17px] font-bold">{other.name}</div>
            {other.username && <div className="text-[15px] text-muted-foreground">@{other.username}</div>}
            <div className="mt-4 text-sm text-muted-foreground">Say hi — messages are private between you two.</div>
          </div>
        ) : grouped.map((item, i) => {
          if (item.type === 'date') {
            return (
              <div key={`date-${i}`} className="my-4 text-center text-[13px] font-medium text-muted-foreground">
                {item.date}
              </div>
            );
          }
          const { msg } = item;
          const isMe = msg.senderId === myId;
          const repliedMsg = msg.replyTo ? messages.find((m) => m.id === msg.replyTo) : null;
          const isSending = msg._status === 'sending';
          const isFailed = msg._status === 'error';
          const isDeleted = !!msg.deletedForEveryone;
          // A run = consecutive messages from one sender within 5 minutes. It
          // reads as one block: tight spacing, one tail, one timestamp, and the
          // other person's avatar once, at the bottom.
          const first = !sameRun(msgAt(i - 1), msg);
          const last = !sameRun(msg, msgAt(i + 1)) || isFailed;
          const meta = last && (
            <div className={cn('mt-1 flex items-center gap-1 text-[12px] text-muted-foreground', isMe ? 'justify-end' : 'justify-start pl-9')}>
              {isFailed ? (
                <span className="flex items-center gap-1 font-semibold text-[#F4212E]">
                  Failed to send <AlertCircle className="size-3" />
                </span>
              ) : (
                <>
                  {timeOf(msg)}
                  {isMe && !isDeleted && (isSending
                    ? <Loader2 className="size-3 animate-spin" />
                    : <MessageTicks readAt={msg.readAt} deliveredAt={otherDeliveredAt} createdAt={msg.createdAt} />)}
                </>
              )}
            </div>
          );

          if (!isDeleted && msg.sharedPostId) {
            return (
              <div key={msg.id} className={last ? 'mb-3' : 'mb-0.5'}>
                <div className={cn('flex flex-col gap-1.5', isMe ? 'items-end' : 'items-start pl-9')}>
                  {msg.body && (
                    <div className={cn('max-w-[75%] break-words rounded-[20px] px-3.5 py-2 text-[15px] leading-5', isMe ? 'bg-[#1D9BF0] text-white' : 'bg-muted text-foreground')}>
                      {msg.body}
                    </div>
                  )}
                  <SharedPostCard post={msg.sharedPost} />
                </div>
                {meta}
              </div>
            );
          }

          const hasPhoto = !!msg.mediaUrl && !msg.document && !isDeleted;
          const radius = isMe
            ? `20px ${first ? 20 : 6}px ${last ? 4 : 6}px 20px`
            : `${first ? 20 : 6}px 20px 20px ${last ? 4 : 6}px`;
          return (
            <div key={msg.id} className={last ? 'mb-3' : 'mb-0.5'}>
              <div className={cn('group flex items-end gap-2', isMe && 'flex-row-reverse')}>
                {!isMe && (last ? <ChatAvatar src={other.avatar} name={other.name} size={28} /> : <div className="w-7 shrink-0" />)}
                <div
                  {...(isDeleted ? {} : bubbleGestures(msg))}
                  title={timeOf(msg)}
                  className={cn(
                    'max-w-[75%] overflow-hidden break-words text-[15px] leading-5',
                    hasPhoto ? 'p-1' : 'px-3.5 py-2',
                    isDeleted
                      ? 'border border-border bg-transparent italic text-muted-foreground'
                      : isMe ? 'bg-[#1D9BF0] text-white' : 'bg-muted text-foreground',
                  )}
                  style={{
                    borderRadius: radius,
                    opacity: isSending ? 0.6 : 1,
                    transform: swipeId === msg.id ? `translateX(${swipeDx}px)` : undefined,
                    transition: swipeId === msg.id ? 'none' : 'transform 0.18s ease-out, opacity 0.2s',
                    touchAction: 'pan-y',
                    userSelect: 'none',
                    WebkitUserSelect: 'none',
                  }}
                >
                  {isDeleted ? 'This message was deleted' : (
                    <>
                      {repliedMsg && (
                        <div className={cn(
                          'mb-1.5 rounded-xl border-l-[3px] px-2.5 py-1.5 text-[13px] leading-[18px]',
                          isMe ? 'border-white/70 bg-white/15' : 'border-[#1D9BF0] bg-black/5 dark:bg-white/10',
                          hasPhoto && 'mx-1 mt-1',
                        )}>
                          <div className="font-semibold">{repliedMsg.senderId === myId ? 'You' : other.name}</div>
                          <div className="line-clamp-2 opacity-90">{quoteText(repliedMsg)}</div>
                        </div>
                      )}
                      {/* A document's file also rides in mediaUrl (Android's
                          messagePreviewLabel checks it first for that reason) — it
                          is not a photo. A tap opens the viewer; see `photoTap`. */}
                      {hasPhoto && (
                        <img
                          src={msg.mediaUrl!}
                          alt="Photo"
                          data-chat-photo
                          className="block max-h-80 w-full cursor-zoom-in rounded-2xl object-cover"
                        />
                      )}
                      {msg.document && (
                        <div className={cn('mb-1.5 flex items-center gap-3 rounded-xl px-3 py-2.5', isMe ? 'bg-white/15' : 'bg-black/5 dark:bg-white/10')}>
                          <FileText className="size-6 shrink-0" />
                          <div className="min-w-0">
                            <div className="truncate text-sm font-semibold">{msg.document.name}</div>
                            <div className="text-xs opacity-70">{(msg.document.size / 1024).toFixed(0)} KB</div>
                          </div>
                        </div>
                      )}
                      {msg.body && <div className={hasPhoto ? 'px-2.5 pb-1 pt-1.5' : undefined}>{msg.body}</div>}
                    </>
                  )}
                </div>
                {/* Hover actions for mouse users; touch keeps swipe-to-reply and long-press. */}
                {!isDeleted && !isSending && (
                  <div className="flex shrink-0 items-center gap-0.5 self-center opacity-0 transition-opacity group-hover:opacity-100 [@media(hover:none)]:hidden">
                    <button
                      type="button"
                      aria-label="Reply"
                      onClick={() => { setReplyTo(msg); inputRef.current?.focus(); }}
                      className="rounded-full p-1.5 text-muted-foreground hover:bg-muted hover:text-[#1D9BF0]"
                    >
                      <CornerUpLeft className="size-4" />
                    </button>
                    <button
                      type="button"
                      aria-label="More"
                      onClick={() => setActionMsg(msg)}
                      className="rounded-full p-1.5 text-muted-foreground hover:bg-muted hover:text-[#1D9BF0]"
                    >
                      <MoreHorizontal className="size-4" />
                    </button>
                  </div>
                )}
              </div>
              {meta}
            </div>
          );
        })}
        <div ref={messagesEndRef} />
      </div>

      <ImageViewer src={viewerSrc} onClose={() => setViewerSrc(null)} />

      {/* Long-press / "More" action sheet */}
      {actionMsg && (
        <div
          style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.35)', zIndex: 1000, display: 'flex', alignItems: 'flex-end', justifyContent: 'center' }}
          onClick={() => setActionMsg(null)}
        >
          <div
            className="bg-background text-foreground"
            style={{ width: '100%', maxWidth: 480, borderRadius: '16px 16px 0 0', padding: 8, boxShadow: '0 -4px 24px rgba(0,0,0,0.18)' }}
            onClick={(e) => e.stopPropagation()}
          >
            <button
              style={sheetBtn}
              className="hover:bg-muted"
              onClick={() => {
                setReplyTo(actionMsg);
                setActionMsg(null);
                inputRef.current?.focus();
              }}
            >
              Reply
            </button>
            {actionMsg.body && (
              <button
                style={sheetBtn}
                className="hover:bg-muted"
                onClick={() => {
                  void navigator.clipboard?.writeText(actionMsg.body ?? '').catch(() => {});
                  setActionMsg(null);
                  toast.success('Copied');
                }}
              >
                Copy
              </button>
            )}
            <button style={sheetBtn} className="hover:bg-muted" onClick={() => void runDelete('me')}>
              Delete for me
            </button>
            {actionMsg.senderId === myId && (
              <button style={{ ...sheetBtn, color: '#F4212E' }} className="hover:bg-muted" onClick={() => void runDelete('everyone')}>
                Delete for everyone
              </button>
            )}
            <button style={sheetBtn} className="text-muted-foreground hover:bg-muted" onClick={() => setActionMsg(null)}>
              Cancel
            </button>
          </div>
        </div>
      )}

      {/* Reply preview */}
      {replyTo && (
        <div className="flex items-center gap-3 border-t border-border px-4 py-2">
          <CornerUpLeft className="size-4 shrink-0 text-[#1D9BF0]" />
          <div className="min-w-0 flex-1 border-l-[3px] border-[#1D9BF0] pl-2.5">
            <div className="text-[12px] font-semibold text-[#1D9BF0]">
              Replying to {replyTo.senderId === myId ? 'yourself' : other.name}
            </div>
            <div className="truncate text-[14px]">{quoteText(replyTo)}</div>
          </div>
          <button aria-label="Cancel reply" onClick={() => setReplyTo(null)} className="rounded-full p-1.5 text-muted-foreground hover:bg-muted">
            <X className="size-4" />
          </button>
        </div>
      )}

      {/* Composer */}
      <div className="border-t border-border px-3 py-2.5">
        <div className="flex items-end gap-1 rounded-2xl bg-muted px-1.5 py-1">
          <input ref={fileRef} type="file" accept="image/*" hidden onChange={(e) => void handlePhoto(e.target.files?.[0])} />
          <button
            type="button"
            aria-label="Send a photo"
            disabled={uploading}
            onClick={() => fileRef.current?.click()}
            className="rounded-full p-2 text-[#1D9BF0] hover:bg-[#1D9BF0]/10 disabled:opacity-50"
          >
            {uploading ? <Loader2 className="size-5 animate-spin" /> : <ImageIcon className="size-5" />}
          </button>
          <textarea
            ref={inputRef}
            value={inputText}
            onChange={(e) => setInputText(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder={t('messages.type_message', 'Start a new message')}
            rows={1}
            className="max-h-[120px] flex-1 resize-none bg-transparent py-2 text-[15px] leading-5 outline-none placeholder:text-muted-foreground"
            onInput={(e: React.FormEvent<HTMLTextAreaElement>) => {
              const el = e.currentTarget;
              el.style.height = 'auto';
              el.style.height = Math.min(el.scrollHeight, 120) + 'px';
            }}
          />
          <button
            type="button"
            aria-label="Send"
            onClick={() => void handleSend()}
            disabled={!inputText.trim()}
            className="rounded-full p-2 text-[#1D9BF0] hover:bg-[#1D9BF0]/10 disabled:text-muted-foreground disabled:opacity-60 disabled:hover:bg-transparent"
          >
            <SendHorizontal className="size-5" />
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── MessagesPage ─────────────────────────────────────────────────────────────

export default function MessagesPage() {
  const location = useLocation();
  const { user } = useAuth();
  const { t } = useLanguage();
  const { conversations, loading, markRead, openWith, refresh } = useInbox();
  const [activeConvId, setActiveConvId] = useState<string | null>(null);
  const [showNewMessage, setShowNewMessage] = useState(false);
  const [isMobile, setIsMobile] = useState(window.innerWidth <= 768);

  useEffect(() => {
    const handle = () => setIsMobile(window.innerWidth <= 768);
    window.addEventListener('resize', handle);
    return () => window.removeEventListener('resize', handle);
  }, []);

  const activeConv = conversations.find((c) => c.id === activeConvId) ?? null;

  function selectConv(conv: ApiConversation) {
    setActiveConvId(conv.id);
    if (conv.unreadCount > 0) markRead(conv.id);
  }

  // Auto-open from URL params: ?user=<id>&name=…&username=… or ?to=<username>
  useEffect(() => {
    if (!user) return;
    const params = new URLSearchParams(location.search);
    const targetId = params.get('user');
    if (!targetId || targetId === user.id) return;
    openWith(targetId).then((convId) => setActiveConvId(convId)).catch(() => {});
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.search, user?.id]);

  async function handleNewStart(convId: string) {
    setShowNewMessage(false);
    setActiveConvId(convId);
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
      onBack={() => { setActiveConvId(null); void refresh(true); }}
    />
  ) : (
    <div className="flex flex-col items-center justify-center h-full p-10">
      <div className="text-6xl mb-5">✉️</div>
      <div className="text-2xl font-bold text-foreground mb-2">{t('messages.start_conversation', 'Select a message')}</div>
      <div className="text-sm text-muted-foreground text-center max-w-md">
        {t('messages.start_conversation_desc', 'Choose from your existing conversations or start a new one.')}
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
