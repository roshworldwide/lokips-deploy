import { describe, it, expect } from 'vitest';
import { effectiveMediaType } from '../src/lib/serializers.js';

/**
 * Contract item 9 (2026-10-05): one server-side reading of a post's media
 * type, so the feed card, the share card and the inbox row agree. Pure — no
 * database.
 */
describe('effectiveMediaType', () => {
  it('keeps a stored type, whatever the URL says', () => {
    expect(effectiveMediaType('video', ['https://x/a.jpg'])).toBe('video');
    expect(effectiveMediaType('image', ['https://x/a.mp4'])).toBe('image');
    expect(effectiveMediaType('gif', [])).toBe('gif');
  });

  it('reads a NULL type off the FIRST URL, ignoring case, query and fragment', () => {
    for (const ext of ['mp4', 'mov', 'm4v', 'webm', 'avi', 'MP4', 'Mov']) {
      expect(effectiveMediaType(null, [`https://cdn/x/clip.${ext}`])).toBe('video');
    }
    for (const ext of ['jpg', 'jpeg', 'png', 'gif', 'webp', 'heic', 'JPG', 'HEIC']) {
      expect(effectiveMediaType(null, [`https://cdn/x/pic.${ext}`])).toBe('image');
    }
    expect(effectiveMediaType(null, ['https://cdn/x/clip.mp4?token=a.jpg#t=3'])).toBe('video');
    expect(effectiveMediaType(null, ['https://cdn/x/pic.png#frag.mp4'])).toBe('image');
    // Only the first item decides.
    expect(effectiveMediaType(null, ['https://cdn/x/pic.png', 'https://cdn/x/clip.mp4'])).toBe('image');
  });

  it('stays null when nothing can be read', () => {
    expect(effectiveMediaType(null, [])).toBeNull();
    expect(effectiveMediaType(null, null)).toBeNull();
    expect(effectiveMediaType(undefined, ['https://cdn/x/file.pdf'])).toBeNull();
    expect(effectiveMediaType(null, ['https://cdn/x/mp4'])).toBeNull(); // no extension
    expect(effectiveMediaType(null, ['https://cdn/x/clip.mp4.txt'])).toBeNull();
    expect(effectiveMediaType(null, [42])).toBeNull();
  });

  it('accepts an { url } entry as well as a bare string', () => {
    expect(effectiveMediaType(null, [{ url: 'https://cdn/x/clip.webm' }])).toBe('video');
  });
});
