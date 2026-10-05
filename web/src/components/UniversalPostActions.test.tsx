import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';

const interaction = { liked: false, reposted: false, saved: false, likes: 0, reposts: 0, comments: 0, saves: 0 };
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => ({ user: { id: 'u_me', username: 'me' } }) }));
vi.mock('@/contexts/UniversalPostActionsContext', () => ({
  useUniversalPostActions: () => ({
    getPostInteraction: () => interaction,
    hydratePost: () => {},
    toggleLike: vi.fn(),
    toggleRepost: vi.fn(),
    toggleSave: vi.fn(),
    isPostLiked: () => false,
    isPostReposted: () => false,
    isPostSaved: () => false,
  }),
}));
vi.mock('@/contexts/ReplyContext', () => ({ useReplies: () => ({ getReplyCount: () => 0, addReply: vi.fn() }) }));
vi.mock('./XReplyModal', () => ({ XReplyModal: () => null }));
vi.mock('@/lib/api/messages', () => ({
  fetchShareRecipients: vi.fn(async () => ({ recipients: [], nextCursor: null })),
  findOrCreateConversation: vi.fn(),
  sendMessageApi: vi.fn(),
}));

import { UniversalPostActions } from './UniversalPostActions';
import type { Post } from '@/lib/index';

const post = (extra: Partial<Post>): Post => ({
  id: 'p1', userId: 'u_dev', authorName: 'Dev', authorHandle: 'dev', content: 'hello there',
  likes: 0, comments: 0, shares: 0, reposts: 0, timestamp: Date.now(), ...extra,
} as unknown as Post);

beforeEach(() => {
  Object.defineProperty(HTMLMediaElement.prototype, 'pause', { configurable: true, value: vi.fn() });
  Object.defineProperty(HTMLMediaElement.prototype, 'load', { configurable: true, value: vi.fn() });
});

describe('Share on a post card or the post page (B6, P-c)', () => {
  it('a clip opens the Send screen — not a Copy-link dropdown', () => {
    render(<UniversalPostActions post={post({ media: ['https://cdn.example/a.mp4'], mediaType: 'video' })} />);
    fireEvent.click(screen.getByRole('button', { name: 'Share' }));
    expect(screen.getByRole('heading', { name: 'Send video' })).toBeInTheDocument();
    expect(screen.getByTestId('media-kind-badge')).toHaveAttribute('data-kind', 'video');
  });

  it('a text-only post opens it too, with a text preview', () => {
    render(<UniversalPostActions post={post({ media: null })} />);
    fireEvent.click(screen.getByRole('button', { name: 'Share' }));
    expect(screen.getByRole('heading', { name: 'Send post' })).toBeInTheDocument();
    expect(screen.getByTestId('send-preview-text')).toHaveTextContent('hello there');
  });

  it('taps inside the Send screen never reach the card around it (which opens the post)', () => {
    const openPost = vi.fn();
    render(
      <div onClick={openPost}>
        <UniversalPostActions post={post({ media: ['https://cdn.example/a.jpg'], mediaType: 'image' })} />
      </div>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Share' }));
    fireEvent.click(screen.getByLabelText('Search people'));
    fireEvent.click(screen.getByRole('button', { name: 'Copy link' }));
    expect(openPost).not.toHaveBeenCalled();
  });
});
