import { describe, expect, it } from 'vitest';
import { imageSize } from '../src/lib/imageSize.js';

/**
 * Header-parser tests for media spec §2. No database, so these run anywhere.
 *
 * The fixtures are real encoded bytes rather than hand-built headers wherever a
 * format is small enough to embed — a parser tested only against headers the
 * same author invented will agree with its own mistakes.
 */

/** 1x1 transparent PNG (the canonical minimal PNG). */
const PNG_1x1 = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
);

/** 1x1 GIF. */
const GIF_1x1 = Buffer.from('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7', 'base64');

/** 1x1 JPEG. */
const JPEG_1x1 = Buffer.from(
  '/9j/4AAQSkZJRgABAQEAYABgAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/wAALCAABAAEBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAACf/EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AKp//2Q==',
  'base64',
);

/** Builds a synthetic PNG header with the given size — PNG stores it plainly. */
function pngOf(w: number, h: number): Buffer {
  const b = Buffer.alloc(24);
  b.writeUInt32BE(0x89504e47, 0);
  b.writeUInt32BE(0x0d0a1a0a, 4);
  b.writeUInt32BE(13, 8);
  b.write('IHDR', 12, 'ascii');
  b.writeUInt32BE(w, 16);
  b.writeUInt32BE(h, 20);
  return b;
}

describe('imageSize', () => {
  it('reads a real PNG', () => {
    expect(imageSize(PNG_1x1)).toEqual({ width: 1, height: 1 });
  });

  it('reads a real GIF', () => {
    expect(imageSize(GIF_1x1)).toEqual({ width: 1, height: 1 });
  });

  it('reads a real JPEG', () => {
    expect(imageSize(JPEG_1x1)).toEqual({ width: 1, height: 1 });
  });

  /**
   * JPEG stores height BEFORE width, unlike every other format here. A
   * transpose bug passes every square fixture, so this case is non-square on
   * purpose — it is the only thing that catches it.
   */
  it('does not transpose a non-square JPEG', () => {
    // SOI, then SOF0 declaring 1080 high x 1920 wide.
    const b = Buffer.alloc(20);
    b.writeUInt16BE(0xffd8, 0);
    b.writeUInt16BE(0xffc0, 2);
    b.writeUInt16BE(11, 4); // segment length
    b[6] = 8; // precision
    b.writeUInt16BE(1080, 7); // height first
    b.writeUInt16BE(1920, 9); // then width
    expect(imageSize(b)).toEqual({ width: 1920, height: 1080 });
  });

  it('skips non-frame segments in the C0-CF range', () => {
    // A DHT (0xFFC4) shares the SOF range but is not a frame header. Reading it
    // as one would return garbage from the Huffman table.
    const dht = Buffer.alloc(14);
    dht.writeUInt16BE(0xffc4, 0);
    dht.writeUInt16BE(12, 2);
    const sof = Buffer.alloc(11);
    sof.writeUInt16BE(0xffc0, 0);
    sof.writeUInt16BE(11, 2);
    sof[4] = 8;
    sof.writeUInt16BE(720, 5);
    sof.writeUInt16BE(1280, 7);
    const b = Buffer.concat([Buffer.from([0xff, 0xd8]), dht, sof]);
    expect(imageSize(b)).toEqual({ width: 1280, height: 720 });
  });

  it('reads the real portrait and landscape shapes the spec cares about', () => {
    expect(imageSize(pngOf(1920, 1080))).toEqual({ width: 1920, height: 1080 });
    expect(imageSize(pngOf(1080, 1920))).toEqual({ width: 1080, height: 1920 });
  });

  it('dispatches on magic bytes, not on a plausible-looking prefix', () => {
    // Right length, wrong signature — must not be read as a PNG.
    const fake = Buffer.alloc(24);
    fake.write('NOTAPNG!', 0, 'ascii');
    expect(imageSize(fake)).toBeNull();
  });

  // The spec forbids rejecting a file over its ratio, so an unreadable header
  // has to degrade to "unknown", never to a thrown error.
  it('returns null instead of throwing on junk', () => {
    expect(imageSize(Buffer.alloc(0))).toBeNull();
    expect(imageSize(Buffer.from('hello world, not an image'))).toBeNull();
    expect(imageSize(Buffer.from([0xff, 0xd8]))).toBeNull(); // truncated JPEG
    expect(imageSize(undefined as unknown as Buffer)).toBeNull();
  });

  it('rejects a zero or absurd dimension as a misread', () => {
    expect(imageSize(pngOf(0, 100))).toBeNull();
    expect(imageSize(pngOf(100, 0))).toBeNull();
    expect(imageSize(pngOf(200_000, 10))).toBeNull();
  });
});
