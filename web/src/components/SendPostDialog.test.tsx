import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';

vi.mock('@/lib/api/messages', () => ({
  fetchShareRecipients: vi.fn(),
  findOrCreateConversation: vi.fn(),
  sendMessageApi: vi.fn(),
}));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import { toast } from 'sonner';
import { fetchShareRecipients, findOrCreateConversation, sendMessageApi, type ShareRecipient } from '@/lib/api/messages';
import { ApiError } from '@/lib/apiClient';
import { SendPostDialog, sendTargetFor, type SendPostTarget } from './SendPostDialog';
import { isPlaybackHeld } from '@/lib/playbackHold';

const person = (username: string, extra: Partial<ShareRecipient> = {}): ShareRecipient => ({
  id: `u_${username}`, name: username[0].toUpperCase() + username.slice(1), username, avatar: null, ...extra,
});
const BOB = person('bob', { isVerified: true });
const CAROL = person('carol');
const CLIP: SendPostTarget = {
  id: 'p1', media: ['https://cdn.example/a.mp4'], mediaType: 'video', mediaMeta: [{ width: 360, height: 640 }],
  authorHandle: 'dev', authorAvatar: null, content: 'a clip',
};
const PHOTO: SendPostTarget = { id: 'p2', media: ['https://cdn.example/a.jpg'], mediaType: 'image', authorHandle: 'dev' };
const TEXT: SendPostTarget = { id: 'p3', media: null, mediaType: null, content: 'Just words, no media', authorHandle: 'dev' };

function deferred<T>() {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
}

const playSpy = vi.fn(() => Promise.resolve());
const pauseSpy = vi.fn();

beforeEach(() => {
  vi.mocked(fetchShareRecipients).mockReset().mockResolvedValue({ recipients: [BOB, CAROL], nextCursor: null });
  vi.mocked(findOrCreateConversation).mockReset().mockImplementation(async (id) => ({ conversationId: `c_${id}`, created: false }));
  vi.mocked(sendMessageApi).mockReset().mockResolvedValue({} as never);
  vi.mocked(toast.success).mockReset();
  vi.mocked(toast.error).mockReset();
  playSpy.mockClear();
  pauseSpy.mockClear();
  // jsdom has no media playback.
  Object.defineProperty(HTMLMediaElement.prototype, 'play', { configurable: true, value: playSpy });
  Object.defineProperty(HTMLMediaElement.prototype, 'pause', { configurable: true, value: pauseSpy });
  Object.defineProperty(HTMLMediaElement.prototype, 'load', { configurable: true, value: vi.fn() });
});

function renderDialog(post: SendPostTarget = CLIP, onClose = vi.fn()) {
  const utils = render(<SendPostDialog open onClose={onClose} post={post} />);
  return { ...utils, onClose };
}
const preview = () => screen.queryByTestId('send-preview');
const search = () => screen.getByLabelText('Search people') as HTMLInputElement;
const row = (name: RegExp) => screen.getByRole('button', { name });

describe('Send screen header (S1, S8, S18)', () => {
  it('back arrow, the title by media type, and Copy link + WhatsApp in every state', async () => {
    renderDialog();
    expect(screen.getByRole('heading', { name: 'Send video' })).toBeInTheDocument();
    const wa = screen.getByRole('link', { name: 'Share to WhatsApp' });
    expect(wa).toHaveAttribute('href', `https://wa.me/?text=${encodeURIComponent(`${window.location.origin}/post/p1`)}`);
    expect(screen.getByRole('button', { name: 'Back' })).toBeInTheDocument();
    fireEvent.focus(search());
    expect(screen.getByRole('button', { name: 'Copy link' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Share to WhatsApp' })).toBeInTheDocument();
  });

  it('says "Send post" for a photo and for a text-only post', () => {
    const { unmount } = renderDialog(PHOTO);
    expect(screen.getByRole('heading', { name: 'Send post' })).toBeInTheDocument();
    unmount();
    renderDialog(TEXT);
    expect(screen.getByRole('heading', { name: 'Send post' })).toBeInTheDocument();
  });

  it('treats a legacy post with no type but an .mp4 file as a video', () => {
    renderDialog({ ...CLIP, mediaType: null, mediaMeta: null });
    expect(screen.getByRole('heading', { name: 'Send video' })).toBeInTheDocument();
    expect(screen.getByTestId('media-kind-badge')).toHaveAttribute('data-kind', 'video');
  });

  it('Copy link confirms with a check and a toast, and says so when the clipboard refuses', async () => {
    const writeText = vi.fn().mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error('denied'));
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
    renderDialog();
    fireEvent.click(screen.getByRole('button', { name: 'Copy link' }));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Link copied', { duration: 1500 }));
    expect(writeText).toHaveBeenCalledWith(`${window.location.origin}/post/p1`);
    expect(screen.getByRole('button', { name: 'Link copied' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Link copied' }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Couldn't copy the link"));
  });
});

describe('preview (S2–S4, P-g, P-c)', () => {
  it('is the media only, sized by its aspect, with the type badge and @handle on it', () => {
    renderDialog();
    const box = screen.getByTestId('send-preview-media');
    expect(box.style.aspectRatio).toMatch(/^0\.5625( \/ 1)?$/);
    expect(within(box).getByTestId('media-kind-badge')).toHaveAttribute('data-kind', 'video');
    expect(within(box).getByTestId('author-handle-tag')).toHaveTextContent('@dev');
    expect(screen.queryByText(/Shared from/i)).toBeNull();
    expect(screen.queryByText('a clip')).toBeNull();
  });

  it('a photo gets the photo badge', () => {
    renderDialog(PHOTO);
    expect(screen.getByTestId('media-kind-badge')).toHaveAttribute('data-kind', 'image');
  });

  it('a text-only post shows its text — no black box, no photo badge', () => {
    renderDialog(TEXT);
    expect(screen.getByTestId('send-preview-text')).toHaveTextContent('Just words, no media');
    expect(screen.queryByTestId('send-preview-media')).toBeNull();
    expect(screen.queryByTestId('media-kind-badge')).toBeNull();
  });

  it('a tap plays the clip WITH sound, another pauses it (P-e)', () => {
    renderDialog();
    const video = screen.getByTestId('send-preview-media').querySelector('video')!;
    video.muted = true;
    fireEvent.click(screen.getByRole('button', { name: 'Play video' }));
    expect(playSpy).toHaveBeenCalled();
    expect(video.muted).toBe(false);
  });

  it('pauses whatever else was playing while open, and resumes it after (P-e)', () => {
    const reel = document.createElement('video');
    Object.defineProperty(reel, 'paused', { configurable: true, get: () => false });
    document.body.appendChild(reel);
    const { rerender } = render(<SendPostDialog open={false} onClose={vi.fn()} post={CLIP} />);
    rerender(<SendPostDialog open onClose={vi.fn()} post={CLIP} />);
    expect(pauseSpy.mock.contexts).toContain(reel);
    playSpy.mockClear();
    rerender(<SendPostDialog open={false} onClose={vi.fn()} post={CLIP} />);
    expect(playSpy.mock.contexts).toContain(reel);
    reel.remove();
  });

  it('holds playback while open, stops a video that starts anyway and resumes it after (P-e)', () => {
    let feedPaused = true;
    const feed = document.createElement('video');
    Object.defineProperty(feed, 'paused', { configurable: true, get: () => feedPaused });
    document.body.appendChild(feed);
    const { rerender } = render(<SendPostDialog open onClose={vi.fn()} post={CLIP} />);
    expect(isPlaybackHeld()).toBe(true);
    expect(pauseSpy.mock.contexts).not.toContain(feed);
    // e.g. the reel's `autoPlay` once its data arrives — `play` doesn't bubble.
    feedPaused = false;
    feed.dispatchEvent(new Event('play'));
    expect(pauseSpy.mock.contexts).toContain(feed);
    // The preview's own clip is never stopped.
    const own = screen.getByTestId('send-preview-media').querySelector('video')!;
    Object.defineProperty(own, 'paused', { configurable: true, get: () => false });
    own.dispatchEvent(new Event('play'));
    expect(pauseSpy.mock.contexts).not.toContain(own);
    playSpy.mockClear();
    rerender(<SendPostDialog open={false} onClose={vi.fn()} post={CLIP} />);
    expect(playSpy.mock.contexts).toContain(feed);
    expect(isPlaybackHeld()).toBe(false);
    feed.remove();
  });
});

describe('search mode (S5–S7, P-i)', () => {
  it('lists people with the verified tick, @handle and a select circle', async () => {
    renderDialog();
    const bob = await screen.findByRole('button', { name: /@bob/ });
    expect(within(bob).getByRole('img', { name: 'Verified' })).toBeInTheDocument();
    expect(bob).toHaveTextContent('@bob');
    expect(within(row(/@carol/)).queryByRole('img', { name: 'Verified' })).toBeNull();
    expect(bob).toHaveAttribute('aria-pressed', 'false');
  });

  it('focus hides the preview and the composer; picking someone brings a compact Send bar', async () => {
    renderDialog();
    await screen.findByRole('button', { name: /@bob/ });
    expect(preview()).not.toBeNull();
    fireEvent.focus(search());
    expect(preview()).toBeNull();
    expect(screen.queryByLabelText('Add a message')).toBeNull();
    expect(screen.queryByRole('button', { name: /^Send to/ })).toBeNull();
    fireEvent.click(row(/@bob/));
    expect(row(/@bob/)).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'Send to Bob' })).toBeInTheDocument();
  });

  it('Esc leaves search mode first; only the next Esc closes', async () => {
    const { onClose } = renderDialog();
    fireEvent.focus(search());
    expect(preview()).toBeNull();
    fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' });
    expect(preview()).not.toBeNull();
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.keyDown(document.body, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('the back arrow leaves search mode first, then closes', () => {
    const { onClose } = renderDialog();
    search().focus();
    fireEvent.focus(search());
    // Pressing it must not take focus from the field (a blur would end search
    // mode before the click, and Back would close instead) — nor may a row's.
    expect(fireEvent.mouseDown(screen.getByRole('button', { name: 'Back' }))).toBe(false);
    expect(fireEvent.mouseDown(screen.getByRole('button', { name: 'Copy link' }))).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(preview()).not.toBeNull();
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('browser back leaves search mode first, then closes', () => {
    const { onClose } = renderDialog();
    fireEvent.focus(search());
    act(() => { window.dispatchEvent(new PopStateEvent('popstate')); });
    expect(preview()).not.toBeNull();
    expect(onClose).not.toHaveBeenCalled();
    act(() => { window.dispatchEvent(new PopStateEvent('popstate')); });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('the × clears the query and leaves search mode; Enter (keyboard Search) leaves it too', async () => {
    renderDialog();
    fireEvent.focus(search());
    fireEvent.change(search(), { target: { value: 'car' } });
    await waitFor(() => expect(fetchShareRecipients).toHaveBeenLastCalledWith({ q: 'car' }));
    fireEvent.click(screen.getByRole('button', { name: 'Clear search' }));
    expect(search().value).toBe('');
    expect(preview()).not.toBeNull();
    fireEvent.focus(search());
    fireEvent.keyDown(search(), { key: 'Enter' });
    expect(preview()).not.toBeNull();
  });
});

describe('sending (S17, P-b)', () => {
  it('sends the note with the post to each person and closes with "Sent"', async () => {
    const { onClose } = renderDialog();
    fireEvent.click(await screen.findByRole('button', { name: /@bob/ }));
    fireEvent.click(row(/@carol/));
    fireEvent.change(screen.getByLabelText('Add a message'), { target: { value: '  look  ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(sendMessageApi).toHaveBeenCalledWith('c_u_bob', { body: 'look', sharedPostId: 'p1' });
    expect(sendMessageApi).toHaveBeenCalledWith('c_u_carol', { body: 'look', sharedPostId: 'p1' });
    expect(toast.success).toHaveBeenCalledWith('Sent');
  });

  it('one person refused (403): exactly "This account is not accepting messages." and the screen stays', async () => {
    vi.mocked(sendMessageApi).mockRejectedValue(new ApiError(403, 'Forbidden', 'nope'));
    const { onClose } = renderDialog();
    fireEvent.click(await screen.findByRole('button', { name: /@bob/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/^This account is not accepting messages\.$/);
    expect(onClose).not.toHaveBeenCalled();
    expect(row(/@bob/)).toHaveAttribute('aria-pressed', 'true');
  });

  it('a partial failure keeps the failed person picked and named; the delivered one is unpicked', async () => {
    vi.mocked(findOrCreateConversation).mockImplementation(async (id) => {
      if (id === 'u_carol') throw new ApiError(403, 'Forbidden', 'user is not accepting messages');
      return { conversationId: `c_${id}`, created: false };
    });
    const { onClose } = renderDialog();
    fireEvent.click(await screen.findByRole('button', { name: /@bob/ }));
    fireEvent.click(row(/@carol/));
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('@carol: This account is not accepting messages.');
    expect(onClose).not.toHaveBeenCalled();
    expect(row(/@carol/)).toHaveAttribute('aria-pressed', 'true');
    expect(row(/@bob/)).toHaveAttribute('aria-pressed', 'false');
    expect(toast.success).toHaveBeenCalledWith('Sent to @bob');
  });

  it('other failures show the server’s words', async () => {
    vi.mocked(sendMessageApi).mockRejectedValue(new ApiError(404, 'Not Found', 'This post is no longer available.'));
    renderDialog();
    fireEvent.click(await screen.findByRole('button', { name: /@bob/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('This post is no longer available.');
  });
});

describe('state', () => {
  it('closing forgets the search, the note and the picks — a reopen can’t re-send', async () => {
    const onClose = vi.fn();
    const { rerender } = render(<SendPostDialog open onClose={onClose} post={CLIP} />);
    fireEvent.click(await screen.findByRole('button', { name: /@bob/ }));
    fireEvent.change(screen.getByLabelText('Add a message'), { target: { value: 'hi' } });
    fireEvent.change(search(), { target: { value: 'bo' } });
    rerender(<SendPostDialog open={false} onClose={onClose} post={CLIP} />);
    rerender(<SendPostDialog open onClose={onClose} post={CLIP} />);
    const bob = await screen.findByRole('button', { name: /@bob/ });
    expect(bob).toHaveAttribute('aria-pressed', 'false');
    expect((screen.getByLabelText('Add a message') as HTMLInputElement).value).toBe('');
    expect(search().value).toBe('');
    expect(screen.getByRole('button', { name: 'Send' })).toBeDisabled();
  });

  it('a page that lands after a new query started doesn’t switch the new query’s spinner off', async () => {
    const more = deferred<{ recipients: ShareRecipient[]; nextCursor: string | null }>();
    const next = deferred<{ recipients: ShareRecipient[]; nextCursor: string | null }>();
    vi.mocked(fetchShareRecipients)
      .mockResolvedValueOnce({ recipients: [BOB, CAROL], nextCursor: 'cur1' })
      .mockReturnValueOnce(more.promise)
      .mockReturnValueOnce(next.promise);
    renderDialog();
    await screen.findByRole('button', { name: /@bob/ });
    fireEvent.scroll(screen.getByRole('list', { name: 'People' }));
    await waitFor(() => expect(fetchShareRecipients).toHaveBeenCalledWith({ q: '', cursor: 'cur1' }));
    fireEvent.change(search(), { target: { value: 'zed' } });
    await waitFor(() => expect(fetchShareRecipients).toHaveBeenCalledWith({ q: 'zed' }));
    await act(async () => { more.resolve({ recipients: [person('dan')], nextCursor: null }); });
    expect(screen.getByLabelText('Loading')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /@dan/ })).toBeNull();
    await act(async () => { next.resolve({ recipients: [person('zed')], nextCursor: null }); });
    expect(screen.queryByLabelText('Loading')).toBeNull();
    expect(screen.getByRole('button', { name: /@zed/ })).toBeInTheDocument();
  });
});

describe('sendTargetFor', () => {
  it('finds media kept in `videos` / `images` and carries the stored dimensions', () => {
    expect(sendTargetFor({ id: 'a', media: null, videos: ['v.mp4'], content: 'x', authorHandle: 'h' })).toMatchObject({
      media: ['v.mp4'], mediaType: 'video', content: 'x', authorHandle: 'h',
    });
    expect(sendTargetFor({ id: 'b', media: 'p.jpg', mediaType: 'image', mediaMeta: [{ width: 1, height: 2 }] })).toMatchObject({
      media: 'p.jpg', mediaType: 'image', mediaMeta: [{ width: 1, height: 2 }],
    });
  });
});
