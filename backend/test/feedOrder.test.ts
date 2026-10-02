import { describe, expect, it } from 'vitest';
import { scatterByAuthor, seededShuffle } from '../src/lib/feedOrder.js';

/**
 * Pure unit tests — deliberately no `helpers.js` import, so this file never
 * touches Postgres and runs anywhere, including a CI job that has no database
 * service. The feed's SQL still needs a real instance; its arrangement rules
 * do not.
 */

const post = (id: string, user_id: string) => ({ id, user_id });

/** Indices where two neighbours share an author. */
function adjacentClashes<T extends { user_id: string }>(rows: T[]): number {
  let n = 0;
  for (let i = 1; i < rows.length; i++) if (rows[i].user_id === rows[i - 1].user_id) n++;
  return n;
}

describe('scatterByAuthor', () => {
  it('keeps every row exactly once', () => {
    const rows = [post('1', 'a'), post('2', 'a'), post('3', 'b'), post('4', 'c'), post('5', 'a')];
    const out = scatterByAuthor(rows);
    expect(out).toHaveLength(rows.length);
    expect([...out].map((r) => r.id).sort()).toEqual(['1', '2', '3', '4', '5']);
  });

  it('never places two posts by the same author back to back when a legal order exists', () => {
    // 'a' holds 3 of 6 — exactly ceil(n/2), the boundary where a perfect
    // arrangement is still possible.
    const rows = [
      post('1', 'a'),
      post('2', 'a'),
      post('3', 'a'),
      post('4', 'b'),
      post('5', 'c'),
      post('6', 'd'),
    ];
    expect(adjacentClashes(scatterByAuthor(rows))).toBe(0);
  });

  it('preserves the relative order of one author', () => {
    const rows = [post('a1', 'a'), post('b1', 'b'), post('a2', 'a'), post('b2', 'b'), post('a3', 'a')];
    const out = scatterByAuthor(rows).filter((r) => r.user_id === 'a');
    expect(out.map((r) => r.id)).toEqual(['a1', 'a2', 'a3']);
  });

  it('does not open a page with the author that closed the previous one', () => {
    const rows = [post('1', 'a'), post('2', 'b'), post('3', 'c')];
    expect(scatterByAuthor(rows, 'a')[0].user_id).not.toBe('a');
  });

  it('still returns every row when one author dominates and no legal order exists', () => {
    // 'a' holds 4 of 5 — some adjacency is unavoidable, but nothing may be dropped.
    const rows = [post('1', 'a'), post('2', 'a'), post('3', 'a'), post('4', 'a'), post('5', 'b')];
    const out = scatterByAuthor(rows);
    expect(out).toHaveLength(5);
    expect(new Set(out.map((r) => r.id)).size).toBe(5);
  });

  it('handles a single-author page requested to avoid that same author', () => {
    // Degenerate: every row is by the author that ended the last page. Must
    // return the rows rather than loop forever or drop them.
    const rows = [post('1', 'a'), post('2', 'a')];
    const out = scatterByAuthor(rows, 'a');
    expect(out.map((r) => r.id)).toEqual(['1', '2']);
  });

  it('is a no-op on empty input', () => {
    expect(scatterByAuthor([])).toEqual([]);
  });
});

describe('seededShuffle', () => {
  const rows = Array.from({ length: 30 }, (_, i) => post(`p${i}`, 'a'));

  it('is deterministic for one seed', () => {
    expect(seededShuffle(rows, 'seed-1').map((r) => r.id)).toEqual(seededShuffle(rows, 'seed-1').map((r) => r.id));
  });

  it('produces a different order for a different seed', () => {
    // This is what makes "pull to refresh" show a different feed.
    expect(seededShuffle(rows, 'seed-1').map((r) => r.id)).not.toEqual(seededShuffle(rows, 'seed-2').map((r) => r.id));
  });

  it('keeps every row exactly once', () => {
    const out = seededShuffle(rows, 'seed-1');
    expect(out).toHaveLength(rows.length);
    expect(new Set(out.map((r) => r.id)).size).toBe(rows.length);
  });

  it('does not mutate its input', () => {
    const original = rows.map((r) => r.id);
    seededShuffle(rows, 'seed-1');
    expect(rows.map((r) => r.id)).toEqual(original);
  });

  it('orders a row by its own id, so two sets shuffle together consistently', () => {
    // phase 3 fetches videos and non-videos separately, then shuffles the
    // union. A row's position must not depend on which set it arrived in.
    const a = [post('x', 'u'), post('y', 'u')];
    const b = [post('z', 'u')];
    const together = seededShuffle([...a, ...b], 's').map((r) => r.id);
    const reordered = seededShuffle([...b, ...a], 's').map((r) => r.id);
    expect(together).toEqual(reordered);
  });
});
