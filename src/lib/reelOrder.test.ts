import { describe, it, expect } from 'vitest';
import { spaceReelAuthors } from '@/lib/reelOrder';

const r = (slotKey: string, authorId: string) => ({ slotKey, authorId });
const keys = (list: { slotKey: string }[]) => list.map((x) => x.slotKey);

describe('spaceReelAuthors', () => {
  it('leaves an already spaced list alone', () => {
    const list = [r('a', 'u1'), r('b', 'u2'), r('c', 'u1'), r('d', 'u3')];
    expect(keys(spaceReelAuthors(list))).toEqual(['a', 'b', 'c', 'd']);
  });

  it('swaps in the next reel by another account where one account would repeat', () => {
    expect(keys(spaceReelAuthors([r('x', 'u1'), r('y', 'u1'), r('z', 'u2'), r('w', 'u3')]))).toEqual(['x', 'z', 'y', 'w']);
    expect(keys(spaceReelAuthors([r('e2', 'u2'), r('e1', 'u1'), r('e3', 'u1'), r('e4', 'u3')]))).toEqual(['e2', 'e1', 'e4', 'e3']);
  });

  it('keeps a repeat when no other account is left', () => {
    expect(keys(spaceReelAuthors([r('a', 'u1'), r('b', 'u2'), r('c', 'u2'), r('d', 'u2')]))).toEqual(['a', 'b', 'c', 'd']);
  });

  it('never moves reels already laid out; only the new ones are placed', () => {
    const shown = spaceReelAuthors([r('s1', 'u1'), r('s2', 'u1')]);
    const next = spaceReelAuthors([...shown, r('s3', 'u2'), r('s4', 'u2')], keys(shown));
    expect(keys(next)).toEqual(['s1', 's2', 's3', 's4']);
    // …but the new ones are still spaced against the last one shown.
    const more = spaceReelAuthors([...next, r('s5', 'u2'), r('s6', 'u5')], keys(next));
    expect(keys(more)).toEqual(['s1', 's2', 's3', 's4', 's6', 's5']);
  });

  it('drops laid-out keys that are no longer in the list', () => {
    expect(keys(spaceReelAuthors([r('a', 'u1'), r('c', 'u2')], ['a', 'b', 'c']))).toEqual(['a', 'c']);
  });

  it('does not treat unknown authors as one account', () => {
    expect(keys(spaceReelAuthors([r('a', ''), r('b', ''), r('c', 'u1')]))).toEqual(['a', 'b', 'c']);
  });
});
