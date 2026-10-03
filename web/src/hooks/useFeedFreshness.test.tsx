import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook } from '@testing-library/react';
import {
  NEW_POSTS_POLL_MS,
  REOPEN_REFRESH_DELAY_MS,
  useFeedFreshness,
} from './useFeedFreshness';

/**
 * The "N new posts" schedule (client spec 2026-10-03): ask at once when the
 * feed comes into view, then every 2 minutes while it stays there; nothing in
 * a background tab; a tab that comes back ("app reopen") gets the refresh.
 */

let visibility: DocumentVisibilityState = 'visible';
function setVisibility(v: DocumentVisibilityState) {
  visibility = v;
  document.dispatchEvent(new Event('visibilitychange'));
}

beforeEach(() => {
  vi.useFakeTimers();
  visibility = 'visible';
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => visibility });
});
afterEach(() => {
  vi.useRealTimers();
});

function setup(active = true) {
  const check = vi.fn();
  const onReopen = vi.fn();
  const hook = renderHook((props: { active: boolean }) => useFeedFreshness({ active: props.active, check, onReopen }), {
    initialProps: { active },
  });
  return { check, onReopen, ...hook };
}

describe('useFeedFreshness', () => {
  it('asks at once when the feed comes into view, then every 2 minutes', () => {
    const { check, onReopen } = setup();
    expect(check).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(NEW_POSTS_POLL_MS - 1);
    expect(check).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(1);
    expect(check).toHaveBeenCalledTimes(2);
    vi.advanceTimersByTime(NEW_POSTS_POLL_MS);
    expect(check).toHaveBeenCalledTimes(3);
    expect(onReopen).not.toHaveBeenCalled();
  });

  it('does nothing while the feed is covered, and asks again the moment it is back', () => {
    const { check, rerender } = setup(false);
    vi.advanceTimersByTime(NEW_POSTS_POLL_MS * 3);
    expect(check).not.toHaveBeenCalled();
    rerender({ active: true }); // e.g. the post that covered the feed closed
    expect(check).toHaveBeenCalledTimes(1);
    rerender({ active: false });
    vi.advanceTimersByTime(NEW_POSTS_POLL_MS * 2);
    expect(check).toHaveBeenCalledTimes(1);
  });

  it('stops polling in a background tab; coming back is a reopen, not a check', () => {
    const { check, onReopen } = setup();
    expect(check).toHaveBeenCalledTimes(1);
    setVisibility('hidden');
    vi.advanceTimersByTime(NEW_POSTS_POLL_MS * 5);
    expect(check).toHaveBeenCalledTimes(1);

    setVisibility('visible');
    // The old feed stays up; the visible refresh starts within ~1 s.
    expect(onReopen).not.toHaveBeenCalled();
    vi.advanceTimersByTime(REOPEN_REFRESH_DELAY_MS);
    expect(onReopen).toHaveBeenCalledTimes(1);
    expect(REOPEN_REFRESH_DELAY_MS).toBeLessThanOrEqual(1000);
    expect(check).toHaveBeenCalledTimes(1);

    // And the 2-minute poll is running again.
    vi.advanceTimersByTime(NEW_POSTS_POLL_MS);
    expect(check).toHaveBeenCalledTimes(2);
  });

  it('a tab hidden and shown again quickly before the delay still reopens once', () => {
    const { onReopen } = setup();
    setVisibility('hidden');
    setVisibility('visible');
    setVisibility('hidden'); // gone again before the refresh started: cancelled
    vi.advanceTimersByTime(REOPEN_REFRESH_DELAY_MS * 2);
    expect(onReopen).not.toHaveBeenCalled();
    setVisibility('visible');
    vi.advanceTimersByTime(REOPEN_REFRESH_DELAY_MS);
    expect(onReopen).toHaveBeenCalledTimes(1);
  });

  it('a page opened in a background tab treats its first showing as a first view', () => {
    visibility = 'hidden';
    const { check, onReopen } = setup();
    expect(check).not.toHaveBeenCalled();
    setVisibility('visible');
    expect(check).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(REOPEN_REFRESH_DELAY_MS * 2);
    expect(onReopen).not.toHaveBeenCalled();
  });

  it('cleans up its timer and listener on unmount', () => {
    const { check, onReopen, unmount } = setup();
    unmount();
    vi.advanceTimersByTime(NEW_POSTS_POLL_MS * 3);
    setVisibility('hidden');
    setVisibility('visible');
    vi.advanceTimersByTime(REOPEN_REFRESH_DELAY_MS * 2);
    expect(check).toHaveBeenCalledTimes(1);
    expect(onReopen).not.toHaveBeenCalled();
  });
});
