import { describe, expect, it } from 'vitest';
import {
  decodeShareRecipientCursor,
  encodeShareRecipientCursor,
} from '../src/lib/paginate.js';

/**
 * Pure codec tests for the `GET /share-recipients` keyset cursor — no database,
 * so these run anywhere. The paging behaviour itself is asserted against real
 * Postgres in `share-inbox.test.ts`.
 *
 * What matters here is that a malformed cursor decodes to `null` rather than to
 * something plausible. The route turns `null` into a 400; if a bad cursor
 * decoded to a usable triple instead, the list would silently resume from the
 * wrong place and the user would see rows repeat or vanish mid-scroll.
 */
describe('share-recipient cursor', () => {
  it('round-trips the ordering triple', () => {
    const c = encodeShareRecipientCursor(1, 0, 'realityreport');
    expect(decodeShareRecipientCursor(c)).toEqual({
      followsMe: 1,
      isVerified: 0,
      username: 'realityreport',
    });
  });

  it('is opaque — no component is readable without decoding', () => {
    const c = encodeShareRecipientCursor(1, 1, 'stanhartley');
    expect(c).not.toContain('stanhartley');
    expect(c).not.toContain('|');
  });

  // `username` is last in the encoding precisely so it can contain anything,
  // including the delimiter, without truncating the value.
  it('survives a username containing the delimiter', () => {
    const c = encodeShareRecipientCursor(0, 0, 'odd|name');
    expect(decodeShareRecipientCursor(c)?.username).toBe('odd|name');
  });

  it('handles non-ASCII usernames', () => {
    const c = encodeShareRecipientCursor(1, 0, 'मनीष');
    expect(decodeShareRecipientCursor(c)?.username).toBe('मनीष');
  });

  it('returns null for an absent cursor', () => {
    expect(decodeShareRecipientCursor(undefined)).toBeNull();
    expect(decodeShareRecipientCursor('')).toBeNull();
  });

  it('rejects malformed cursors rather than guessing', () => {
    expect(decodeShareRecipientCursor('not-base64url!!')).toBeNull();
    // Well-formed base64url, but not the expected shape.
    expect(decodeShareRecipientCursor(Buffer.from('nopipes', 'utf8').toString('base64url'))).toBeNull();
    expect(decodeShareRecipientCursor(Buffer.from('1|onlyone', 'utf8').toString('base64url'))).toBeNull();
    // Empty username — would compare as "before everything" and re-serve page 1.
    expect(decodeShareRecipientCursor(Buffer.from('1|0|', 'utf8').toString('base64url'))).toBeNull();
  });

  it('rejects flags outside 0/1', () => {
    // A hand-made cursor with an out-of-range flag would land outside the
    // normalised rank space and silently return an empty page forever.
    expect(decodeShareRecipientCursor(Buffer.from('2|0|bob', 'utf8').toString('base64url'))).toBeNull();
    expect(decodeShareRecipientCursor(Buffer.from('1|7|bob', 'utf8').toString('base64url'))).toBeNull();
    expect(decodeShareRecipientCursor(Buffer.from('x|0|bob', 'utf8').toString('base64url'))).toBeNull();
    expect(decodeShareRecipientCursor(Buffer.from('-1|0|bob', 'utf8').toString('base64url'))).toBeNull();
  });

  it('covers every flag combination the ordering can produce', () => {
    for (const f of [0, 1]) {
      for (const v of [0, 1]) {
        expect(decodeShareRecipientCursor(encodeShareRecipientCursor(f, v, 'u'))).toEqual({
          followsMe: f,
          isVerified: v,
          username: 'u',
        });
      }
    }
  });
});
