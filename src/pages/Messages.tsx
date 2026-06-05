import React, { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '@/hooks/useAuth';
import { useToast } from '@/hooks/use-toast';
import { SEO } from '@/components/SEO';
import { Loader2 } from 'lucide-react';
import { useInbox } from '@/hooks/useInbox';
import { useChat, ChatMessage } from '@/hooks/useChat';
import { useDebounce } from '@/hooks/useDebounce';
import { ApiConversation, findOrCreateConversation } from '@/lib/api/messages';
import { searchUsers } from '@/lib/api/users';

// ─── Helpers ─────────────────────────────────────────────────────────────────

function getOtherParticipant(conv: ApiConversation, myId: string) {
  return conv.participants.find((p) => p.id !== myId) ?? conv.participants[0];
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

function NewMessageModal({ myId, onClose, onStart }: {
  myId: string;
  onClose: () => void;
  onStart: (convId: string) => void;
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
      const { conversationId } = await findOrCreateConversation(userId);
      onStart(conversationId);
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
              <div style={{
                width: 48, height: 48, borderRadius: '50%', background: '#1D9BF0',
                color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center',
                fontWeight: 600, fontSize: 18, flexShrink: 0, overflow: 'hidden',
              }}>
                {other.avatar
                  ? <img src={other.avatar} alt="" style={{ width: '100%', height: '100%', borderRadius: '50%', objectFit: 'cover' }} />
                  : (other.name || '?')[0].toUpperCase()
                }
              </div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 4 }}>
                  <span style={{ fontWeight: conv.unreadCount > 0 ? 800 : 600, color: '#0F1419', fontSize: 15 }}>{other.name}</span>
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
                    {conv.lastMessage?.body || 'Start chatting...'}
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

// ─── ChatView ─────────────────────────────────────────────────────────────────

function ChatView({ conv, myId, markRead, onBack }: {
  conv: ApiConversation;
  myId: string;
  markRead: (id: string) => void;
  onBack: () => void;
}) {
  const { toast } = useToast();
  const navigate = useNavigate();
  const { messages, loading, loadingOlder, hasOlder, loadOlderMessages, sendMessage } = useChat(conv.id);
  const [inputText, setInputText] = useState('');
  const [replyTo, setReplyTo] = useState<ChatMessage | null>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const other = getOtherParticipant(conv, myId);

  // Mark read on open and whenever conv changes.
  useEffect(() => {
    markRead(conv.id);
  }, [conv.id, markRead]);

  // Also mark read whenever a new message lands while the chat is open — otherwise
  // the inbox keeps a stale unread badge on a conversation the user is actively
  // viewing.
  useEffect(() => {
    if (messages.length === 0) return;
    const last = messages[messages.length - 1];
    if (last.senderId !== myId && last.readAt == null) {
      markRead(conv.id);
    }
  }, [messages, conv.id, markRead, myId]);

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
      (err) => toast({ title: 'Send failed', description: err, variant: 'destructive' }),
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
          return (
            <div key={msg.id} style={{ display: 'flex', justifyContent: isMe ? 'flex-end' : 'flex-start', marginBottom: 12 }}>
              <div
                onDoubleClick={() => setReplyTo(msg)}
                style={{
                  maxWidth: '75%', padding: '10px 14px',
                  borderRadius: isMe ? '18px 18px 4px 18px' : '18px 18px 18px 4px',
                  background: isMe ? '#1D9BF0' : '#EFF3F4',
                  color: isMe ? '#fff' : '#0F1419',
                  fontSize: 15, lineHeight: 1.4, wordBreak: 'break-word',
                  opacity: isSending ? 0.6 : 1,
                  transition: 'opacity 0.2s',
                }}
              >
                {repliedMsg && (
                  <div style={{
                    padding: '6px 10px', borderRadius: 8,
                    background: isMe ? 'rgba(255,255,255,0.2)' : 'rgba(0,0,0,0.05)',
                    marginBottom: 8, fontSize: 13, opacity: 0.8,
                  }}>
                    {repliedMsg.body.substring(0, 50)}…
                  </div>
                )}
                {msg.mediaUrl && (
                  <img src={msg.mediaUrl} alt="" style={{ width: '100%', borderRadius: 12, marginBottom: 8 }} />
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
                <div style={{ fontSize: 11, opacity: 0.7, textAlign: 'right', display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: 4 }}>
                  {isSending && <Loader2 className="animate-spin" style={{ width: 10, height: 10 }} />}
                  {new Date(msg.createdAt).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}
                </div>
              </div>
            </div>
          );
        })}
        <div ref={messagesEndRef} />
      </div>

      {/* Reply preview */}
      {replyTo && (
        <div style={{ padding: '8px 16px', background: '#F7F9F9', borderTop: '1px solid #EFF3F4', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div style={{ flex: 1 }}>
            <div style={{ fontSize: 12, color: '#536471', marginBottom: 2 }}>
              Replying to {replyTo.senderId === myId ? 'yourself' : other.name}
            </div>
            <div style={{ fontSize: 14, color: '#0F1419' }}>{replyTo.body.substring(0, 60)}…</div>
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
  const { user } = useAuth();
  const { conversations, loading, markRead, openWith } = useInbox();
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

  const chatPanel = activeConv ? (
    <ChatView
      key={activeConv.id}
      conv={activeConv}
      myId={user.id}
      markRead={markRead}
      onBack={() => setActiveConvId(null)}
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
    <div className="flex h-screen max-h-screen">
      <SEO
        title="Messages"
        description="Direct messages and conversations on Lokips"
        keywords="messages, DM, chat, conversations"
        canonical={`${window.location.origin}/messages`}
      />

      {isMobile ? (
        <div style={{ flex: 1, minWidth: 0, width: '100%', height: '100%' }}>
          {activeConv ? chatPanel : listPanel}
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
        />
      )}
    </div>
  );
}
