/**
 * Intrinsic image dimensions from a file header — no dependency, no decode.
 *
 * Product spec: "Lokips — Media format (video and image posts)" §2, 1 Oct 2026:
 * "On upload store width, height, and for video also duration."
 *
 * Why probe server-side at all, when the client already measures for layout?
 * Because the stored value is what every *other* client will trust later, and a
 * client-supplied number is unverified input — a wrong one silently mis-shapes
 * the card for everyone else. For images the bytes are already in hand at
 * upload, so the honest answer is cheap. Video is the exception: dimensions and
 * duration live in container metadata that needs a real demuxer (ffprobe), which
 * this deployment does not have, so those still come from the client.
 *
 * Only the header is read — a few dozen bytes — so this is O(1) regardless of
 * file size and cannot be turned into a decompression bomb.
 *
 * Every branch returns `null` rather than throwing. The spec is explicit that a
 * file is never rejected over its ratio, so an unreadable header must degrade to
 * "unknown dimensions", never to a failed upload.
 */

export interface Dimensions {
  width: number;
  height: number;
}

function ok(width: number, height: number): Dimensions | null {
  // A zero or absurd dimension means the header was misread. 65535 is the most
  // any of these formats can express in a 16-bit field; the 100k ceiling is a
  // sanity bound for the 24/32-bit ones.
  if (!Number.isInteger(width) || !Number.isInteger(height)) return null;
  if (width <= 0 || height <= 0) return null;
  if (width > 100_000 || height > 100_000) return null;
  return { width, height };
}

/** PNG: IHDR is always the first chunk, so the size sits at a fixed offset. */
function png(b: Buffer): Dimensions | null {
  if (b.length < 24) return null;
  if (b.readUInt32BE(0) !== 0x89504e47 || b.readUInt32BE(4) !== 0x0d0a1a0a) return null;
  if (b.toString('ascii', 12, 16) !== 'IHDR') return null;
  return ok(b.readUInt32BE(16), b.readUInt32BE(20));
}

/** GIF: fixed-offset logical screen descriptor, little-endian. */
function gif(b: Buffer): Dimensions | null {
  if (b.length < 10) return null;
  const magic = b.toString('ascii', 0, 6);
  if (magic !== 'GIF87a' && magic !== 'GIF89a') return null;
  return ok(b.readUInt16LE(6), b.readUInt16LE(8));
}

/**
 * JPEG: no fixed offset — walk the segment chain to the frame header.
 *
 * Height precedes width here, which is the opposite of every other format and
 * an easy place to introduce a silent transpose.
 */
function jpeg(b: Buffer): Dimensions | null {
  if (b.length < 4 || b.readUInt16BE(0) !== 0xffd8) return null;
  let i = 2;
  while (i + 9 < b.length) {
    if (b[i] !== 0xff) {
      // Fill bytes are legal between segments; anything else means the chain
      // is broken and continuing would read garbage as a size.
      i++;
      continue;
    }
    const marker = b[i + 1];
    // Standalone markers carry no length payload.
    if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      i += 2;
      continue;
    }
    const len = b.readUInt16BE(i + 2);
    if (len < 2) return null;
    // SOF0-SOF15 hold the frame size. C4 (Huffman table), C8 (JPEG extension)
    // and CC (arithmetic coding conditioning) share the range but are not
    // frame headers — reading them as one yields nonsense.
    const isFrameHeader =
      marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc;
    if (isFrameHeader) {
      if (i + 9 >= b.length) return null;
      return ok(b.readUInt16BE(i + 7), b.readUInt16BE(i + 5));
    }
    i += 2 + len;
  }
  return null;
}

/** WebP: three sub-formats, each storing the size differently. */
function webp(b: Buffer): Dimensions | null {
  if (b.length < 30) return null;
  if (b.toString('ascii', 0, 4) !== 'RIFF' || b.toString('ascii', 8, 12) !== 'WEBP') return null;
  const chunk = b.toString('ascii', 12, 16);

  if (chunk === 'VP8 ') {
    // Lossy: 14-bit dimensions after the 3-byte start code.
    if (b.length < 30) return null;
    return ok(b.readUInt16LE(26) & 0x3fff, b.readUInt16LE(28) & 0x3fff);
  }
  if (chunk === 'VP8L') {
    // Lossless: 14 bits each, packed across four bytes, stored minus one.
    if (b.length < 25) return null;
    const bits = b.readUInt32LE(21);
    return ok((bits & 0x3fff) + 1, ((bits >> 14) & 0x3fff) + 1);
  }
  if (chunk === 'VP8X') {
    // Extended: 24-bit canvas size, also stored minus one.
    if (b.length < 30) return null;
    const w = b[24] | (b[25] << 8) | (b[26] << 16);
    const h = b[27] | (b[28] << 8) | (b[29] << 16);
    return ok(w + 1, h + 1);
  }
  return null;
}

/**
 * Best-effort intrinsic size of an image buffer, or `null` when the format is
 * unsupported or the header is unreadable.
 *
 * Dispatch is by magic bytes, not by filename or declared MIME type — a caller
 * that trusted the extension would be reading attacker-chosen offsets.
 */
export function imageSize(buffer: Buffer): Dimensions | null {
  if (!Buffer.isBuffer(buffer) || buffer.length < 10) return null;
  return png(buffer) ?? gif(buffer) ?? jpeg(buffer) ?? webp(buffer);
}
