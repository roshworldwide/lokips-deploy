import { describe, expect, it } from 'vitest';
import { mediaMetaFor, rememberMediaMeta } from './mediaMeasure';

/**
 * The upload → post handoff for media spec §2.
 *
 * `measureMedia` itself needs a real <video>/<img> decoder and is exercised in
 * the browser, not here. What is worth pinning is the cache that carries a
 * measurement from the upload call to `createPost`, because a bug there is
 * silent: the post is created successfully, just with no dimensions, and the
 * only symptom is cards that jump on load — exactly the thing §2 set out to fix.
 */
describe('mediaMetaFor', () => {
  it('aligns entries index-for-index with the media array', () => {
    rememberMediaMeta('https://cdn/a.jpg', { width: 1920, height: 1080 });
    rememberMediaMeta('https://cdn/b.mp4', { width: 1080, height: 1920, duration: 12.5 });

    expect(mediaMetaFor(['https://cdn/a.jpg', 'https://cdn/b.mp4'])).toEqual([
      { width: 1920, height: 1080 },
      { width: 1080, height: 1920, duration: 12.5 },
    ]);
  });

  // The server trims to media.length and treats null as "unknown", so a gap in
  // the middle has to stay a gap rather than shifting later entries up a slot.
  it('holds a null placeholder for unmeasured media', () => {
    rememberMediaMeta('https://cdn/known.jpg', { width: 800, height: 600 });
    expect(mediaMetaFor(['https://cdn/unknown-1.jpg', 'https://cdn/known.jpg'])).toEqual([
      null,
      { width: 800, height: 600 },
    ]);
  });

  // Omitting the key entirely means an unmeasured post sends exactly the
  // payload it sent before §2 existed — no behaviour change for text posts.
  it('returns undefined when nothing is known', () => {
    expect(mediaMetaFor(['https://cdn/never-seen.jpg'])).toBeUndefined();
    expect(mediaMetaFor([])).toBeUndefined();
  });

  it('ignores a measurement with neither dimensions nor duration', () => {
    rememberMediaMeta('https://cdn/empty.jpg', {});
    expect(mediaMetaFor(['https://cdn/empty.jpg'])).toBeUndefined();
  });

  it('drops a measurement without both dimensions', () => {
    // An audio-ish or undecodable-frame video may yield duration but no size.
    // POST /posts requires width + height in every entry, so sending it would
    // reject the whole post.
    rememberMediaMeta('https://cdn/dur.mp4', { duration: 30 });
    rememberMediaMeta('https://cdn/half.jpg', { width: 640 });
    expect(mediaMetaFor(['https://cdn/dur.mp4', 'https://cdn/half.jpg'])).toBeUndefined();
  });

  it('lets a re-upload of the same URL overwrite the old measurement', () => {
    rememberMediaMeta('https://cdn/same.jpg', { width: 100, height: 100 });
    rememberMediaMeta('https://cdn/same.jpg', { width: 200, height: 400 });
    expect(mediaMetaFor(['https://cdn/same.jpg'])).toEqual([{ width: 200, height: 400 }]);
  });

  // Bounded so a long session of uploads cannot grow the map without limit.
  // Eviction is oldest-first, so the most recent uploads — the ones about to
  // be posted — are the ones that survive.
  it('evicts the oldest entries past its cap', () => {
    for (let i = 0; i < 140; i++) {
      rememberMediaMeta(`https://cdn/bulk-${i}.jpg`, { width: i + 1, height: 10 });
    }
    expect(mediaMetaFor(['https://cdn/bulk-0.jpg'])).toBeUndefined();
    expect(mediaMetaFor(['https://cdn/bulk-139.jpg'])).toEqual([{ width: 140, height: 10 }]);
  });
});
