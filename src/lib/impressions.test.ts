import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

vi.mock('@/lib/api/posts', () => ({ logImpression: vi.fn() }));

import { logImpression, type ImpressionResult } from '@/lib/api/posts';
import { createImpressionTracker } from '@/lib/impressions';

const flush = () => vi.advanceTimersByTimeAsync(0);

describe('impression tracker', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.mocked(logImpression).mockReset();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('reports an id once, and counts it as reported only after the server took it', async () => {
    let settle: (result: ImpressionResult) => void = () => {};
    vi.mocked(logImpression).mockReturnValue(new Promise((r) => { settle = r; }));
    const t = createImpressionTracker();
    expect(t.report('p1')).toBe(true);
    expect(t.report('p1')).toBe(false); // in flight
    expect(t.has('p1')).toBe(true);
    settle('ok');
    await flush();
    expect(t.has('p1')).toBe(true);
    expect(t.report('p1')).toBe(false);
    expect(vi.mocked(logImpression)).toHaveBeenCalledTimes(1);
  });

  it('retries a failed report with backoff until the server takes it', async () => {
    vi.mocked(logImpression)
      .mockResolvedValueOnce('retry') // e.g. 429 from the limiter
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce('ok');
    const t = createImpressionTracker();
    t.report('p2');
    await flush();
    expect(vi.mocked(logImpression)).toHaveBeenCalledTimes(1);
    expect(t.has('p2')).toBe(true); // waiting to retry, so a re-sighting doesn't double-send
    expect(t.report('p2')).toBe(false);
    await vi.advanceTimersByTimeAsync(7_500); // first retry: 5 s ± 50%
    expect(vi.mocked(logImpression)).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(22_500); // second retry: 15 s ± 50%
    expect(vi.mocked(logImpression)).toHaveBeenCalledTimes(3);
    await vi.advanceTimersByTimeAsync(10 * 60_000);
    expect(vi.mocked(logImpression)).toHaveBeenCalledTimes(3);
    expect(t.has('p2')).toBe(true);
  });

  it('gives up after the last retry, so the next sighting reports it again', async () => {
    vi.mocked(logImpression).mockResolvedValue('retry');
    const t = createImpressionTracker();
    t.report('p3');
    await vi.advanceTimersByTimeAsync(10 * 60_000);
    expect(vi.mocked(logImpression)).toHaveBeenCalledTimes(5); // first try + 4 retries
    expect(t.has('p3')).toBe(false);
    expect(t.report('p3')).toBe(true);
  });

  it("a post the server turns down for good (a 4xx other than 429) isn't retried or sent again", async () => {
    vi.mocked(logImpression).mockResolvedValue('drop');
    const t = createImpressionTracker();
    t.report('gone');
    await vi.advanceTimersByTimeAsync(10 * 60_000);
    expect(vi.mocked(logImpression)).toHaveBeenCalledTimes(1);
    expect(t.has('gone')).toBe(true);
    expect(t.report('gone')).toBe(false);
    // Unless it comes back in a new feed.
    t.forget(['gone']);
    expect(t.report('gone')).toBe(true);
  });

  it('forget(ids) (a new feed) lets only those posts be reported again', async () => {
    vi.mocked(logImpression).mockResolvedValue('ok');
    const t = createImpressionTracker();
    t.report('in-new-feed');
    t.report('on-a-profile');
    await flush();
    t.forget(['in-new-feed']);
    expect(t.has('in-new-feed')).toBe(false);
    expect(t.has('on-a-profile')).toBe(true);
    expect(t.report('on-a-profile')).toBe(false);
    expect(t.report('in-new-feed')).toBe(true);
    await flush();
    expect(vi.mocked(logImpression).mock.calls.map((c) => c[0])).toEqual(['in-new-feed', 'on-a-profile', 'in-new-feed']);
  });

  it("a report from before forget() that lands afterwards doesn't count for the new feed", async () => {
    let settle: (result: ImpressionResult) => void = () => {};
    vi.mocked(logImpression).mockReturnValueOnce(new Promise((r) => { settle = r; })).mockResolvedValue('ok');
    const t = createImpressionTracker();
    t.report('p6');
    t.report('p7');
    t.forget(['p6']);
    expect(t.report('p6')).toBe(false); // still in flight: not sent twice at once
    settle('ok');
    await flush();
    expect(t.has('p6')).toBe(false);
    expect(t.has('p7')).toBe(true);
    expect(t.report('p6')).toBe(true);
  });

  it('reset() (a new Videos session) lets every post be reported again', async () => {
    vi.mocked(logImpression).mockResolvedValue('ok');
    const t = createImpressionTracker();
    t.report('p4');
    await flush();
    t.reset();
    expect(t.has('p4')).toBe(false);
    expect(t.report('p4')).toBe(true);
    await flush();
    expect(vi.mocked(logImpression)).toHaveBeenCalledTimes(2);
  });

  it("a report from before reset() that lands afterwards doesn't count for the new session", async () => {
    let settle: (result: ImpressionResult) => void = () => {};
    vi.mocked(logImpression).mockReturnValueOnce(new Promise((r) => { settle = r; })).mockResolvedValue('ok');
    const t = createImpressionTracker();
    t.report('p5');
    t.reset();
    settle('ok');
    await flush();
    expect(t.has('p5')).toBe(false);
  });

  it('reports once per showing the caller names: a video that comes round again reports again', async () => {
    vi.mocked(logImpression).mockResolvedValue('ok');
    const t = createImpressionTracker();
    expect(t.report('v1', 'v1')).toBe(true);
    await flush();
    expect(t.report('v1', 'v1')).toBe(false); // the same showing, scrolled back to
    expect(t.has('v1~1')).toBe(false);
    expect(t.report('v1', 'v1~1')).toBe(true); // its next time round
    await flush();
    expect(t.has('v1~1')).toBe(true);
    expect(t.report('v1', 'v1~1')).toBe(false);
    // The server hears about the post itself, once per showing.
    expect(vi.mocked(logImpression).mock.calls.map((c) => c[0])).toEqual(['v1', 'v1']);
  });

  it("switchViewer(): nothing reported before counts for the new viewer, and the previous one's retries never go out", async () => {
    vi.mocked(logImpression).mockResolvedValueOnce('ok').mockResolvedValue('retry');
    const t = createImpressionTracker();
    t.report('seen-before');
    await flush();
    t.report('retrying');
    await flush(); // turned away: waiting to retry
    expect(vi.mocked(logImpression)).toHaveBeenCalledTimes(2);
    t.switchViewer();
    expect(t.has('seen-before')).toBe(false);
    expect(t.has('retrying')).toBe(false);
    // A retry now would go out as the new viewer.
    await vi.advanceTimersByTimeAsync(10 * 60_000);
    expect(vi.mocked(logImpression)).toHaveBeenCalledTimes(2);
  });

  it("a report in flight for the previous viewer doesn't count for the new one when it lands", async () => {
    let settle: (result: ImpressionResult) => void = () => {};
    vi.mocked(logImpression).mockReturnValueOnce(new Promise((r) => { settle = r; })).mockResolvedValue('ok');
    const t = createImpressionTracker();
    t.report('p8');
    t.switchViewer();
    settle('ok');
    await flush();
    expect(t.has('p8')).toBe(false);
    expect(t.report('p8')).toBe(true);
  });

  it('switchViewer() holds cards until viewerReady(), which tells them to report unless the feed is covered', () => {
    const t = createImpressionTracker();
    const listener = vi.fn();
    t.subscribe(listener);
    t.switchViewer();
    expect(t.isPaused()).toBe(true);
    // A post opened and closed over the loading feed doesn't wake the cards early.
    t.setPaused(true);
    t.setPaused(false);
    expect(t.isPaused()).toBe(true);
    expect(listener).not.toHaveBeenCalled();
    t.viewerReady();
    expect(t.isPaused()).toBe(false);
    expect(listener).toHaveBeenCalledTimes(1);
    // A later feed (a refresh) is not a new viewer.
    t.viewerReady();
    expect(listener).toHaveBeenCalledTimes(1);
    // Covered when the new viewer's feed lands: closing the post tells them instead.
    t.switchViewer();
    t.setPaused(true);
    t.viewerReady();
    expect(t.isPaused()).toBe(true);
    expect(listener).toHaveBeenCalledTimes(1);
    t.setPaused(false);
    expect(listener).toHaveBeenCalledTimes(2);
  });

  it('viewer() changes with each switch, so a card laid out for the previous viewer can tell', () => {
    const t = createImpressionTracker();
    const first = t.viewer();
    t.setPaused(true);
    t.setPaused(false);
    t.reset();
    expect(t.viewer()).toBe(first); // pauses and new sessions are the same viewer
    t.switchViewer();
    t.viewerReady();
    const second = t.viewer();
    expect(second).not.toBe(first);
    t.switchViewer();
    expect(t.viewer()).not.toBe(second);
  });

  it('pausing: listeners hear about a resume, not a silent one', () => {
    const t = createImpressionTracker();
    const listener = vi.fn();
    const unsubscribe = t.subscribe(listener);
    t.setPaused(true);
    expect(t.isPaused()).toBe(true);
    expect(listener).not.toHaveBeenCalled();
    t.setPaused(false);
    expect(listener).toHaveBeenCalledTimes(1);
    t.setPaused(true);
    t.setPaused(false, { notify: false });
    expect(t.isPaused()).toBe(false);
    expect(listener).toHaveBeenCalledTimes(1);
    unsubscribe();
    t.setPaused(true);
    t.setPaused(false);
    expect(listener).toHaveBeenCalledTimes(1);
  });
});
