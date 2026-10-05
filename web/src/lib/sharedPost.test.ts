import { describe, it, expect } from 'vitest';
import { ApiError, OFFLINE_MESSAGE } from '@/lib/apiClient';
import {
  NOT_ACCEPTING_MESSAGES,
  isVideoPost,
  mediaMetaAspect,
  messagePreviewLabel,
  shareFailureText,
  sharedPostHref,
} from './sharedPost';

describe('isVideoPost (P-f)', () => {
  it('trusts a stored type', () => {
    expect(isVideoPost({ mediaType: 'video', media: ['https://x/a.jpg'] })).toBe(true);
    expect(isVideoPost({ mediaType: 'image', media: ['https://x/a.mp4'] })).toBe(false);
  });

  it('reads a legacy row (no type) by its first file, ignoring query and fragment', () => {
    for (const url of ['https://x/a.mp4', 'https://x/a.MOV', 'https://x/a.m4v?sig=1', 'https://x/a.webm#t=2', '/media/b.avi']) {
      expect(isVideoPost({ mediaType: null, media: [url] })).toBe(true);
    }
    expect(isVideoPost({ media: 'https://x/a.mp4' })).toBe(true);
    expect(isVideoPost({ mediaType: null, media: ['https://x/a.jpg', 'https://x/b.mp4'] })).toBe(false);
    expect(isVideoPost({ mediaType: null, media: ['https://x/video-thumb.png'] })).toBe(false);
    expect(isVideoPost({ mediaType: null, media: ['https://x/a.mp4.jpg'] })).toBe(false);
  });

  it('is false for a text-only post or no post', () => {
    expect(isVideoPost({ mediaType: null, media: [] })).toBe(false);
    expect(isVideoPost(null)).toBe(false);
  });
});

describe('messagePreviewLabel — one inbox rule on every client (P-f)', () => {
  it('labels what a body-less message carries', () => {
    expect(messagePreviewLabel({ body: '', sharedPostId: 'p', sharedPostMediaType: 'video' })).toBe('📹 Shared a clip');
    expect(messagePreviewLabel({ body: '', sharedPostId: 'p', sharedPostMediaType: 'image' })).toBe('Shared a post');
    expect(messagePreviewLabel({ body: '', sharedPostId: 'p', sharedPostMediaType: null })).toBe('Shared a post');
    expect(messagePreviewLabel({ body: '', mediaUrl: 'https://x/p.jpg' })).toBe('📷 Photo');
    expect(messagePreviewLabel({ body: '', mediaUrl: 'https://x/f.pdf', documentName: 'Itinerary.pdf' })).toBe('📎 Itinerary.pdf');
  });

  it('the sender’s note wins over the share label', () => {
    expect(messagePreviewLabel({ body: 'look at this', sharedPostId: 'p', sharedPostMediaType: 'video' })).toBe('look at this');
  });

  it('a message deleted for everyone says so, whatever it carried', () => {
    expect(messagePreviewLabel({ body: '', sharedPostId: null, deletedForEveryone: true })).toBe('This message was deleted');
    expect(messagePreviewLabel({ body: 'gone', deletedForEveryone: true })).toBe('This message was deleted');
  });

  it('is empty for nothing at all', () => {
    expect(messagePreviewLabel(null)).toBe('');
    expect(messagePreviewLabel({ body: '' })).toBe('');
  });
});

describe('shareFailureText (P-b)', () => {
  it('any 403 is exactly the not-accepting text', () => {
    expect(shareFailureText(new ApiError(403, 'Forbidden', 'user is not accepting messages'))).toBe(NOT_ACCEPTING_MESSAGES);
    expect(shareFailureText(new ApiError(403, 'Forbidden', 'Follow @x to send a message'))).toBe('This account is not accepting messages.');
  });

  it('offline is the app’s offline text; anything else is the server’s message', () => {
    expect(shareFailureText(new ApiError(0, 'NetworkError', OFFLINE_MESSAGE))).toBe(OFFLINE_MESSAGE);
    expect(shareFailureText(new ApiError(404, 'Not Found', 'This post is no longer available.'))).toBe('This post is no longer available.');
  });
});

describe('mediaMetaAspect (P-g)', () => {
  it('uses the first entry, clamped to 9:16 … 16:9', () => {
    expect(mediaMetaAspect([{ width: 1080, height: 1920 }])).toBeCloseTo(9 / 16);
    expect(mediaMetaAspect([{ width: 1200, height: 800 }])).toBeCloseTo(1.5);
    expect(mediaMetaAspect([{ width: 4000, height: 1000 }])).toBeCloseTo(16 / 9);
    expect(mediaMetaAspect([{ width: 500, height: 3000 }])).toBeCloseTo(9 / 16);
  });

  it('is null when the server doesn’t know (null entry, short or absent array)', () => {
    expect(mediaMetaAspect([null])).toBeNull();
    expect(mediaMetaAspect([])).toBeNull();
    expect(mediaMetaAspect(undefined)).toBeNull();
    expect(mediaMetaAspect([{ width: 0, height: 10 }])).toBeNull();
  });
});

describe('sharedPostHref (S13)', () => {
  it('a clip opens the Clips player at that clip; anything else its post page', () => {
    expect(sharedPostHref({ id: 'p1', mediaType: 'video', media: ['a.mp4'] })).toBe('/videos?post=p1');
    expect(sharedPostHref({ id: 'p2', mediaType: null, media: ['a.mov'] })).toBe('/videos?post=p2');
    expect(sharedPostHref({ id: 'p3', mediaType: 'image', media: ['a.jpg'] })).toBe('/post/p3');
    expect(sharedPostHref({ id: 'p4', mediaType: null, media: [] })).toBe('/post/p4');
  });
});
