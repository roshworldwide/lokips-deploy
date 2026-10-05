import { describe, it, expect, vi } from 'vitest';
import { holdPlayback, isPlaybackHeld, onPlaybackReleased } from './playbackHold';

describe('playbackHold (P-e)', () => {
  it('holds until every hold has ended, then tells each listener once', () => {
    const released = vi.fn();
    const off = onPlaybackReleased(released);
    const a = holdPlayback();
    const b = holdPlayback();
    expect(isPlaybackHeld()).toBe(true);
    a();
    a(); // ending the same hold twice is harmless
    expect(isPlaybackHeld()).toBe(true);
    expect(released).not.toHaveBeenCalled();
    b();
    expect(isPlaybackHeld()).toBe(false);
    expect(released).toHaveBeenCalledTimes(1);
    off();
    holdPlayback()();
    expect(released).toHaveBeenCalledTimes(1);
  });
});
