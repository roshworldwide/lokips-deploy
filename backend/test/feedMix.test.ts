import { describe, it, expect } from 'vitest';
import { scatterByAuthor, trendingQuotas, videoCap } from '../src/lib/feedMix.js';

const vids = (authors: string) => [...authors].map((a, i) => ({ id: `${a}${i}`, user_id: a }));
const adjacentRepeats = (xs: { user_id: string }[]) => xs.filter((x, i) => i > 0 && xs[i - 1].user_id === x.user_id).length;

describe('feed mixing helpers', () => {
  it('never puts one author twice in a row when others are available', () => {
    const out = scatterByAuthor(vids('AAAABBBCCD'));
    expect(out).toHaveLength(10);
    expect(adjacentRepeats(out)).toBe(0);
    // A prolific author is spread out, not left to pile up at the end.
    expect(adjacentRepeats(scatterByAuthor(vids('AAAAAABBBCCC')))).toBe(0);
    // …and keeps a 3-wide gap wherever the mix allows it.
    const spaced = scatterByAuthor(vids('ABCDABCDAB'));
    for (let i = 3; i < spaced.length; i++) {
      expect(spaced.slice(i - 3, i).map((x) => x.user_id)).not.toContain(spaced[i].user_id);
    }
  });

  it('honours the previous page, and only repeats when a single author is left', () => {
    const out = scatterByAuthor(vids('AB'), ['A']);
    expect(out[0].user_id).toBe('B');
    expect(scatterByAuthor(vids('AAA'))).toHaveLength(3); // nothing else to interleave with
  });

  it('splits the trending target into 2s and 3s, and caps phase-3 videos at 40%', () => {
    const q = trendingQuotas(4);
    expect(q.reduce((a, b) => a + b, 0)).toBe(10);
    expect(q.every((n) => n === 2 || n === 3)).toBe(true);
    expect(trendingQuotas(0)).toEqual([]);
    expect(videoCap(8)).toBe(3);
    expect(videoCap(5)).toBe(2);
    expect(videoCap(1)).toBe(0);
  });
});
