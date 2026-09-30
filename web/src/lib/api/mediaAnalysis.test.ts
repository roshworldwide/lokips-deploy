import { describe, expect, it } from 'vitest';
import { adaptMediaTool, validateMedia } from './mediaAnalysis';

function file(name: string, type: string, sizeBytes: number): File {
  const f = new File(['x'], name, { type });
  // Files can't be built at MB scale in a test — stub the size instead.
  Object.defineProperty(f, 'size', { value: sizeBytes });
  return f;
}

const MB = 1024 * 1024;

describe('validateMedia', () => {
  it('accepts an in-limit image', async () => {
    expect(await validateMedia(file('a.png', 'image/png', 2 * MB), 'image')).toBeNull();
  });

  it('rejects an oversized image', async () => {
    expect(await validateMedia(file('a.png', 'image/png', 6 * MB), 'image')).toMatch(/Max 5MB/);
  });

  it('rejects a wrong image format', async () => {
    expect(await validateMedia(file('a.gif', 'image/gif', 1 * MB), 'image')).toMatch(/JPG, PNG or WebP/);
  });

  it('rejects an oversized video', async () => {
    expect(await validateMedia(file('a.mp4', 'video/mp4', 30 * MB), 'video')).toMatch(/Max 25MB/);
  });

  it('rejects a wrong video format', async () => {
    expect(await validateMedia(file('a.avi', 'video/x-msvideo', 1 * MB), 'video')).toMatch(/MP4 or MOV/);
  });

  it('accepts a .mov whose MIME type the browser left blank', async () => {
    // jsdom can't read video metadata, so the duration check resolves null.
    expect(await validateMedia(file('clip.MOV', '', 10 * MB), 'video')).toBeNull();
  });
});

describe('adaptMediaTool', () => {
  it('falls back to the placeholder image when the tool has no logo', () => {
    const t = adaptMediaTool({ id: 't1', name: 'CapCut', category: 'Video Editing' });
    expect(t.imageUrl).toBe('/placeholder.svg');
    expect(t.name).toBe('CapCut');
  });
});
