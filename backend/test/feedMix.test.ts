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

  it('keeps the incoming order wherever it already keeps authors apart', () => {
    const spaced = vids('ABCDABCDAB');
    expect(scatterByAuthor(spaced).map((x) => x.id)).toEqual(spaced.map((x) => x.id));
    // A clump moves only as far as it must.
    expect(scatterByAuthor(vids('AABCD')).map((x) => x.id)).toEqual(['A0', 'B2', 'C3', 'D4', 'A1']);
  });

  it('repeats only what no order can avoid, and only once nothing else is left', () => {
    let seed = 7;
    const rand = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
    for (let run = 0; run < 400; run++) {
      const n = 1 + Math.floor(rand() * 30);
      const authors = Array.from({ length: n }, () => 'ABCDEF'[Math.floor(rand() ** 2 * (1 + Math.floor(rand() * 6)))]).join('');
      const out = scatterByAuthor(vids(authors));
      expect(out.map((x) => x.id).sort()).toEqual(vids(authors).map((x) => x.id).sort());
      const most = Math.max(...[...new Set(authors)].map((a) => authors.split(a).length - 1));
      expect(adjacentRepeats(out)).toBe(Math.max(0, most - (n - most) - 1));
      const first = out.findIndex((x, i) => i > 0 && out[i - 1].user_id === x.user_id);
      if (first > 0) expect(new Set(out.slice(first).map((x) => x.user_id)).size).toBe(1);
    }
  });

  it('puts a lower tier first wherever that makes no repeat', () => {
    const tiered = (authors: string, tiers: number[]) => [...authors].map((a, i) => ({ id: `${a}${i}`, user_id: a, tier: tiers[i] }));
    const byTier = (x: { tier: number }) => x.tier;
    expect(scatterByAuthor(tiered('ABC', [0, 0, 1]), ['A'], 1, byTier).map((x) => x.id)).toEqual(['B1', 'A0', 'C2']);
    // …but a later tier steps in to keep the same author apart.
    expect(scatterByAuthor(tiered('AAB', [0, 0, 1]), [], 1, byTier).map((x) => x.id)).toEqual(['A0', 'B2', 'A1']);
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
