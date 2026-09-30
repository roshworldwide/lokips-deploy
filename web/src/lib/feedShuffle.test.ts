import { describe, expect, it } from 'vitest';
import { shuffleFeedWindows } from './feedShuffle';

describe('shuffleFeedWindows', () => {
  it('preserves the exact same set of items', () => {
    const items = Array.from({ length: 23 }, (_, i) => i);
    const shuffled = shuffleFeedWindows(items);
    expect([...shuffled].sort((a, b) => a - b)).toEqual(items);
  });

  it('never moves an item across a window boundary', () => {
    const items = Array.from({ length: 17 }, (_, i) => i);
    const shuffled = shuffleFeedWindows(items, 4);
    shuffled.forEach((value, position) => {
      // value's home window must equal the window it ended up in.
      expect(Math.floor(position / 4)).toBe(Math.floor(value / 4));
    });
  });

  it('is a no-op for an empty or single-item list', () => {
    expect(shuffleFeedWindows([])).toEqual([]);
    expect(shuffleFeedWindows(['only'])).toEqual(['only']);
  });

  it('is a no-op when windowSize is 1', () => {
    const items = [1, 2, 3, 4];
    expect(shuffleFeedWindows(items, 1)).toEqual(items);
  });

  it('does not mutate the input array', () => {
    const items = [1, 2, 3, 4, 5, 6, 7, 8];
    const copy = [...items];
    shuffleFeedWindows(items);
    expect(items).toEqual(copy);
  });
});
