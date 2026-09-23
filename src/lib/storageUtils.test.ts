import { describe, it, expect } from 'vitest';
import { rewriteLegacyMediaUrls } from './storageUtils';

// The S3-window posts (Sep 2026) cached in localStorage point at a bucket whose
// anonymous reads are 403. They have to come out as media-proxy URLs, and the
// Web Network analysis uploads have to come out untouched — the client echoes
// that exact URL back to /web-network/analyze-media, which looks it up by value.
const API = 'https://api.lokips.com/api/v1';
const S3 = 'https://jhfsdfsdjlfdshl.s3.ap-south-1.amazonaws.com';

describe('rewriteLegacyMediaUrls', () => {
  it('rewrites legacy root-level and media/ keys', () => {
    expect(rewriteLegacyMediaUrls(`${S3}/mu30ma2y_b3b8f695c8f8.mp4`, API))
      .toBe(`${API}/media/mu30ma2y_b3b8f695c8f8.mp4`);
    // key `media/abc_123.png` → proxy path `/media/` + that key
    expect(rewriteLegacyMediaUrls(`${S3}/media/abc_123.png`, API))
      .toBe(`${API}/media/media/abc_123.png`);
  });

  it('rewrites every occurrence inside a cached posts blob', () => {
    const raw = JSON.stringify([
      { id: 'p1', media: [`${S3}/mu2zdutz_6a1e23ca1478.jpg`] },
      { id: 'p2', videos: [`${S3}/mu30ma2y_b3b8f695c8f8.mp4`], authorAvatar: `${S3}/media/av_1.png` },
    ]);
    const out = rewriteLegacyMediaUrls(raw, API);
    expect(out).not.toContain('amazonaws.com');
    expect(JSON.parse(out)[1].videos[0]).toBe(`${API}/media/mu30ma2y_b3b8f695c8f8.mp4`);
    expect(JSON.parse(out)[0].media[0]).toBe(`${API}/media/mu2zdutz_6a1e23ca1478.jpg`);
  });

  it('leaves the Web Network analysis uploads alone', () => {
    const wn = `${S3}/web-network-uploads/wn_ab12_c3d4.mp4`;
    expect(rewriteLegacyMediaUrls(wn, API)).toBe(wn);
  });

  it('is idempotent and leaves non-S3 URLs untouched', () => {
    const already = `${API}/media/mu30ma2y_b3b8f695c8f8.mp4`;
    expect(rewriteLegacyMediaUrls(already, API)).toBe(already);
    const supa = 'https://xyz.supabase.co/storage/v1/object/public/media/a_b.mp4';
    expect(rewriteLegacyMediaUrls(supa, API)).toBe(supa);
  });
});
