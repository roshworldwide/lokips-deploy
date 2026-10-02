import { describe, expect, it } from 'vitest';
import {
  FEED_CARD_MAX_ASPECT,
  FEED_CARD_MIN_ASPECT,
  HORIZONTAL_MIN_ASPECT,
  VERTICAL_MAX_ASPECT,
  classifyAspect,
  feedCardAspect,
  measureAspect,
  objectFitFor,
} from './mediaAspect';

describe('classifyAspect', () => {
  it('classifies the three shapes the spec names', () => {
    expect(classifyAspect(1080 / 1920)).toBe('vertical'); // 9:16 phone video
    expect(classifyAspect(1 / 1)).toBe('square');
    expect(classifyAspect(1920 / 1080)).toBe('horizontal'); // 16:9 talking head
  });

  // The thresholds are inclusive on the outer edges: 0.7 is vertical and 1.2 is
  // horizontal, per "aspect <= 0.7" / "aspect >= 1.2". Getting these backwards
  // is what makes a file land in a different bucket on one client than another.
  it('treats the boundaries as belonging to the outer buckets', () => {
    expect(classifyAspect(VERTICAL_MAX_ASPECT)).toBe('vertical');
    expect(classifyAspect(HORIZONTAL_MIN_ASPECT)).toBe('horizontal');
    expect(classifyAspect(VERTICAL_MAX_ASPECT + 0.001)).toBe('square');
    expect(classifyAspect(HORIZONTAL_MIN_ASPECT - 0.001)).toBe('square');
  });

  it('falls back to square for nonsense rather than throwing', () => {
    expect(classifyAspect(0)).toBe('square');
    expect(classifyAspect(-2)).toBe('square');
    expect(classifyAspect(Number.NaN)).toBe('square');
    expect(classifyAspect(Number.POSITIVE_INFINITY)).toBe('square');
  });
});

describe('measureAspect', () => {
  it('returns the ratio and shape together', () => {
    expect(measureAspect(1920, 1080)).toEqual({ aspect: 1920 / 1080, shape: 'horizontal' });
  });

  // Every surface renders the default (Fit) while this is null, so "not known
  // yet" has to be distinguishable from a real measurement.
  it('returns null when dimensions are not yet known', () => {
    expect(measureAspect(0, 0)).toBeNull();
    expect(measureAspect(1920, 0)).toBeNull();
    expect(measureAspect(null, null)).toBeNull();
    expect(measureAspect(undefined, undefined)).toBeNull();
    expect(measureAspect(Number.NaN, 1080)).toBeNull();
  });
});

describe('objectFitFor', () => {
  // The whole point of the spec: cover is reachable in exactly one case.
  it('only covers a vertical file in a vertical frame', () => {
    expect(objectFitFor('vertical', 'vertical')).toBe('cover');
  });

  it('contains a horizontal file in the vertical player', () => {
    // This is the bug the spec calls out by name — a 16:9 clip cover-cropped
    // inside the 9:16 reels frame cuts the subject's forehead off.
    expect(objectFitFor('horizontal', 'vertical')).toBe('contain');
  });

  it('contains everything in a natural frame', () => {
    expect(objectFitFor('vertical', 'natural')).toBe('contain');
    expect(objectFitFor('square', 'natural')).toBe('contain');
    expect(objectFitFor('horizontal', 'natural')).toBe('contain');
  });

  it('contains square media even in a vertical frame', () => {
    expect(objectFitFor('square', 'vertical')).toBe('contain');
  });

  it('contains while the shape is still unknown', () => {
    expect(objectFitFor(null, 'vertical')).toBe('contain');
    expect(objectFitFor(null, 'natural')).toBe('contain');
  });
});

describe('feedCardAspect', () => {
  it('uses the file ratio exactly when it is within the clamp', () => {
    expect(feedCardAspect(1920, 1080)).toBeCloseTo(1920 / 1080);
    expect(feedCardAspect(1080, 1920)).toBeCloseTo(1080 / 1920);
    expect(feedCardAspect(1000, 1000)).toBe(1);
  });

  // A 9:16 phone video sits exactly on the lower clamp, so the common case is
  // unaffected by clamping at all.
  it('leaves 9:16 and 16:9 untouched', () => {
    expect(feedCardAspect(9, 16)).toBeCloseTo(FEED_CARD_MIN_ASPECT);
    expect(feedCardAspect(16, 9)).toBeCloseTo(FEED_CARD_MAX_ASPECT);
  });

  it('clamps the extreme long tail', () => {
    // A 1:4 screenshot would otherwise be a card four viewports tall.
    expect(feedCardAspect(500, 2000)).toBeCloseTo(FEED_CARD_MIN_ASPECT);
    // A panorama would otherwise be a sliver.
    expect(feedCardAspect(4000, 500)).toBeCloseTo(FEED_CARD_MAX_ASPECT);
  });

  it('returns null when dimensions are not yet known', () => {
    expect(feedCardAspect(0, 0)).toBeNull();
    expect(feedCardAspect(undefined, undefined)).toBeNull();
  });
});
