import { describe, it, expect } from 'vitest';
import { buildReelList, toReelSlot, type ReelSlot } from './reelList';

const slot = (id: string, n: number): ReelSlot<{ id: string }> => ({ key: `${id}~${n}`, reel: { id } });

describe('the Clips list', () => {
  it('keeps every lap: the same clip can fill several slots, each with its own key', () => {
    const stream = [slot('a', 1), slot('b', 2), slot('a', 3), slot('b', 4)]; // two laps of two clips
    const list = buildReelList(null, stream);
    expect(list.map((s) => s.reel.id)).toEqual(['a', 'b', 'a', 'b']);
    expect(new Set(list.map((s) => s.key)).size).toBe(4);
  });

  it('opens on the tapped clip, then carries on with the stream (without its first-lap copy)', () => {
    const stream = [slot('x', 1), slot('tapped', 2), slot('y', 3), slot('tapped', 4)];
    const list = buildReelList(slot('tapped', 0), stream);
    expect(list.map((s) => s.key)).toEqual(['tapped~0', 'x~1', 'y~3', 'tapped~4']);
  });

  it('gives every slot a new key, even for the same post', () => {
    const a = toReelSlot({ id: 'p' });
    const b = toReelSlot({ id: 'p' });
    expect(a.key).not.toBe(b.key);
    expect(a.reel.id).toBe(b.reel.id);
  });

  it('is just the stream when the tapped clip is not in it', () => {
    const list = buildReelList(slot('t', 0), [slot('x', 1)]);
    expect(list.map((s) => s.reel.id)).toEqual(['t', 'x']);
  });
});
