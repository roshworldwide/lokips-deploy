import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import type { ApiConversation } from '@/lib/api/messages';
import type { ChatMessage } from '@/hooks/useChat';

vi.mock('@/components/SEO', () => ({ SEO: () => null }));
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => ({ user: { id: 'me', name: 'Me', username: 'me', followingList: [] } }) }));
vi.mock('@/lib/api/blocks', () => ({
  blockUserApi: vi.fn(), fetchBlockedUsers: vi.fn(() => Promise.resolve([])), fetchMutedUsers: vi.fn(() => Promise.resolve([])),
  muteUserApi: vi.fn(), unblockUserApi: vi.fn(), unmuteUserApi: vi.fn(),
}));
vi.mock('@/lib/api/follows', () => ({ followUserApi: vi.fn(), unfollowUserApi: vi.fn() }));
vi.mock('@/lib/api/users', () => ({ searchUsers: vi.fn(() => Promise.resolve([])) }));
vi.mock('@/lib/api/messages', async (orig) => ({ ...(await orig<object>()), deleteMessageApi: vi.fn() }));

const inbox = { conversations: [] as ApiConversation[], loading: false, markRead: vi.fn(), openWith: vi.fn(), refresh: vi.fn() };
vi.mock('@/hooks/useInbox', () => ({ useInbox: () => inbox }));
const chat = {
  messages: [] as ChatMessage[], participants: [] as unknown[], loading: false, loadingOlder: false, hasOlder: false,
  loadOlderMessages: vi.fn(), sendMessage: vi.fn(), dropMessage: vi.fn(), tombstoneMessage: vi.fn(),
};
vi.mock('@/hooks/useChat', () => ({ useChat: () => chat }));

import MessagesPage from './Messages';

const bob = { id: 'bob', name: 'Bob', username: 'bob', avatar: null };
const meP = { id: 'me', name: 'Me', username: 'me', avatar: null, lastDeliveredAt: 0 };
const conv = (id: string, lastMessage: ApiConversation['lastMessage'], other = bob): ApiConversation => ({
  id, createdAt: 0, lastMessageAt: 0, unreadCount: 0, participants: [meP, other], lastMessage,
});
const msg = (over: Partial<ChatMessage>): ChatMessage => ({
  id: 'm1', conversationId: 'c1', senderId: 'me', body: '', mediaUrl: null, document: null, replyTo: null,
  createdAt: Date.UTC(2026, 9, 5, 9, 30), readAt: null, sharedPostId: null, sharedPost: null, ...over,
});

function Where() {
  const l = useLocation();
  return <p data-testid="where">{l.pathname + l.search}</p>;
}
function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/messages" element={<MessagesPage />} />
        <Route path="*" element={<Where />} />
      </Routes>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  inbox.conversations = [];
  chat.messages = [];
  chat.participants = [meP, bob];
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1280 });
});

describe('inbox labels (B1, P-f)', () => {
  it('labels each kind of last message the same way every client does', () => {
    inbox.conversations = [
      conv('c1', { body: '', senderId: 'bob', createdAt: 1, sharedPostId: 'p', sharedPostMediaType: 'video' }),
      conv('c2', { body: '', senderId: 'me', createdAt: 1, sharedPostId: 'p', sharedPostMediaType: 'image' }, { ...bob, id: 'carol', name: 'Carol' }),
      conv('c3', { body: '', senderId: 'bob', createdAt: 1, mediaUrl: 'https://x/p.jpg' }, { ...bob, id: 'dev', name: 'Dev' }),
      conv('c4', { body: '', senderId: 'bob', createdAt: 1, mediaUrl: 'https://x/f.pdf', documentName: 'Plan.pdf' }, { ...bob, id: 'esha', name: 'Esha' }),
      conv('c5', { body: '', senderId: 'bob', createdAt: 1, deletedForEveryone: true }, { ...bob, id: 'gita', name: 'Gita' }),
      conv('c6', { body: 'see this', senderId: 'bob', createdAt: 1, sharedPostId: 'p', sharedPostMediaType: 'video' }, { ...bob, id: 'hari', name: 'Hari' }),
    ];
    renderAt('/messages');
    expect(screen.getByText('📹 Shared a clip')).toBeInTheDocument();
    expect(screen.getByText(/You:\s*Shared a post/)).toBeInTheDocument();
    expect(screen.getByText('📷 Photo')).toBeInTheDocument();
    expect(screen.getByText('📎 Plan.pdf')).toBeInTheDocument();
    expect(screen.getByText('This message was deleted')).toBeInTheDocument();
    expect(screen.getByText('see this')).toBeInTheDocument();
    expect(screen.queryByText(/Photo sent|Photo received/i)).toBeNull();
  });
});

describe('a shared post in the chat (S9–S13, P-j)', () => {
  const clip = { id: 'p1', media: ['https://x/v.mp4'], mediaType: 'video', content: 'dal', author: { id: 'dev', username: 'dev', name: 'Dev', avatar: null } };

  it('the note is a normal (blue, mine) bubble ABOVE the card; time and ticks under the card', () => {
    inbox.conversations = [conv('c1', null)];
    chat.messages = [msg({ body: 'look at this', sharedPostId: 'p1', sharedPost: clip })];
    renderAt('/messages?c=c1');
    const group = screen.getByTestId('share-message');
    const note = within(group).getByTestId('share-note');
    const card = within(group).getByTestId('shared-post-card');
    expect(note).toHaveTextContent('look at this');
    expect(note.compareDocumentPosition(card) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(note.style.background).toBe('rgb(29, 155, 240)');
    const tick = within(group).getByLabelText('Sent');
    expect(card.compareDocumentPosition(tick) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(card).not.toHaveTextContent('dal');
  });

  it('the other side’s note is grey', () => {
    inbox.conversations = [conv('c1', null)];
    chat.messages = [msg({ senderId: 'bob', body: 'for you', sharedPostId: 'p1', sharedPost: clip })];
    renderAt('/messages?c=c1');
    expect(screen.getByTestId('share-note').style.background).toBe('rgb(239, 243, 244)');
    expect(screen.queryByLabelText('Sent')).toBeNull();
  });

  it('a tap on the card opens the clip in the Clips player — on either side', () => {
    inbox.conversations = [conv('c1', null)];
    chat.messages = [msg({ senderId: 'bob', sharedPostId: 'p1', sharedPost: clip })];
    renderAt('/messages?c=c1');
    const card = screen.getByTestId('shared-post-card');
    fireEvent.pointerDown(card, { pointerId: 1, pointerType: 'touch', button: 0, clientX: 10, clientY: 10 });
    fireEvent.pointerUp(card, { pointerId: 1, pointerType: 'touch', clientX: 10, clientY: 10 });
    fireEvent.click(card, { detail: 1 });
    expect(screen.getByTestId('where')).toHaveTextContent('/videos?post=p1');
  });

  it('a photo post opens its page', () => {
    inbox.conversations = [conv('c1', null)];
    chat.messages = [msg({ sharedPostId: 'p2', sharedPost: { ...clip, id: 'p2', media: ['https://x/p.jpg'], mediaType: 'image' } })];
    renderAt('/messages?c=c1');
    const card = screen.getByTestId('shared-post-card');
    fireEvent.pointerDown(card, { pointerId: 1, pointerType: 'mouse', button: 0, clientX: 10, clientY: 10 });
    fireEvent.pointerUp(card, { pointerId: 1, pointerType: 'mouse', clientX: 10, clientY: 10 });
    fireEvent.click(card, { detail: 1 });
    expect(screen.getByTestId('where')).toHaveTextContent('/post/p2');
  });

  it('a post that can’t be opened says so instead of a card', () => {
    inbox.conversations = [conv('c1', null)];
    chat.messages = [msg({ sharedPostId: 'gone', sharedPost: null })];
    renderAt('/messages?c=c1');
    expect(screen.getByText('This post is no longer available')).toBeInTheDocument();
  });

  describe('long press', () => {
    beforeEach(() => vi.useFakeTimers());
    afterEach(() => vi.useRealTimers());

    it('opens the message menu on a share card (Copy link, Delete for everyone) and doesn’t open the post', () => {
      inbox.conversations = [conv('c1', null)];
      chat.messages = [msg({ sharedPostId: 'p1', sharedPost: clip })];
      renderAt('/messages?c=c1');
      const card = screen.getByTestId('shared-post-card');
      fireEvent.pointerDown(card, { pointerId: 1, pointerType: 'touch', button: 0, clientX: 10, clientY: 10 });
      act(() => { vi.advanceTimersByTime(1600); });
      fireEvent.pointerUp(card, { pointerId: 1, pointerType: 'touch', clientX: 10, clientY: 10 });
      fireEvent.click(card, { detail: 1 });
      expect(screen.getByRole('button', { name: 'Copy link' })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Delete for everyone' })).toBeInTheDocument();
      expect(screen.queryByTestId('where')).toBeNull();
    });
  });
});
