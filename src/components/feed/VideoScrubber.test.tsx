import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { VideoScrubber } from './VideoScrubber';
import { useSwipeGesture } from '@/hooks/useSwipeGesture';

/** Just enough of an HTMLVideoElement: a 100 s clip, playing unless told otherwise. */
function fakeVideo(paused = false) {
  const v = {
    duration: 100,
    currentTime: 0,
    paused,
    pause: vi.fn(() => {
      v.paused = true;
    }),
    play: vi.fn(() => {
      v.paused = false;
      return Promise.resolve();
    }),
  };
  return v;
}

function setup(opts: { paused?: boolean; progress?: number } = {}) {
  const video = fakeVideo(opts.paused);
  const videoRef = { current: video as unknown as HTMLVideoElement };
  const onSeek = vi.fn();
  const onScrubbingChange = vi.fn();
  const onParentClick = vi.fn();
  render(
    <div onClick={onParentClick}>
      <VideoScrubber videoRef={videoRef} progress={opts.progress ?? 0} onSeek={onSeek} onScrubbingChange={onScrubbingChange} />
    </div>,
  );
  // jsdom has no layout: the track spans x = 100..300 (200 px wide).
  const track = screen.getByTestId('video-scrubber-track');
  track.getBoundingClientRect = () =>
    ({ left: 100, width: 200, top: 0, height: 6, right: 300, bottom: 6, x: 100, y: 0, toJSON: () => ({}) }) as DOMRect;
  return { video, onSeek, onScrubbingChange, onParentClick, slider: screen.getByRole('slider') };
}

describe('VideoScrubber', () => {
  it('tapping a point on the bar jumps there without pausing', () => {
    const { video, onSeek, slider } = setup();
    fireEvent.pointerDown(slider, { pointerId: 1, pointerType: 'touch', clientX: 250 });
    fireEvent.pointerUp(slider, { pointerId: 1, pointerType: 'touch', clientX: 250 });
    expect(video.currentTime).toBe(75);
    expect(onSeek).toHaveBeenLastCalledWith(0.75);
    expect(video.pause).not.toHaveBeenCalled();
    expect(video.paused).toBe(false);
  });

  it('dragging scrubs backward and forward, pausing while dragging and resuming on release', () => {
    const { video, onSeek, onScrubbingChange, slider } = setup({ progress: 0.5 });
    fireEvent.pointerDown(slider, { pointerId: 7, pointerType: 'touch', clientX: 200 });
    fireEvent.pointerMove(slider, { pointerId: 7, pointerType: 'touch', clientX: 280 });
    expect(video.pause).toHaveBeenCalledTimes(1);
    expect(onScrubbingChange).toHaveBeenLastCalledWith(true);
    expect(video.currentTime).toBe(90);
    expect(slider).toHaveAttribute('aria-valuenow', '90');
    fireEvent.pointerMove(slider, { pointerId: 7, pointerType: 'touch', clientX: 120 });
    expect(video.currentTime).toBe(10);
    // Past either end clamps to the ends.
    fireEvent.pointerMove(slider, { pointerId: 7, pointerType: 'touch', clientX: 20 });
    expect(video.currentTime).toBe(0);
    fireEvent.pointerUp(slider, { pointerId: 7, pointerType: 'touch', clientX: 150 });
    expect(video.currentTime).toBe(25);
    expect(onSeek).toHaveBeenLastCalledWith(0.25);
    expect(video.play).toHaveBeenCalledTimes(1);
    expect(video.paused).toBe(false);
    expect(onScrubbingChange).toHaveBeenLastCalledWith(false);
  });

  it('shows the time (m:ss) only while dragging', () => {
    const { slider } = setup();
    expect(screen.queryByText('0:40 / 1:40')).toBeNull();
    fireEvent.pointerDown(slider, { pointerId: 2, pointerType: 'touch', clientX: 100 });
    fireEvent.pointerMove(slider, { pointerId: 2, pointerType: 'touch', clientX: 180 });
    expect(screen.getByText('0:40 / 1:40')).toBeInTheDocument();
    fireEvent.pointerUp(slider, { pointerId: 2, pointerType: 'touch', clientX: 180 });
    expect(screen.queryByText('0:40 / 1:40')).toBeNull();
  });

  it('leaves a paused video paused after scrubbing', () => {
    const { video, slider } = setup({ paused: true });
    fireEvent.pointerDown(slider, { pointerId: 3, pointerType: 'mouse', button: 0, clientX: 200 });
    expect(video.currentTime).toBe(50);
    fireEvent.pointerUp(slider, { pointerId: 3, pointerType: 'mouse', button: 0, clientX: 200 });
    expect(video.play).not.toHaveBeenCalled();
  });

  it('a mouse press seeks straight away', () => {
    const { video, slider } = setup();
    fireEvent.pointerDown(slider, { pointerId: 4, pointerType: 'mouse', button: 0, clientX: 150 });
    expect(video.currentTime).toBe(25);
    expect(video.pause).toHaveBeenCalledTimes(1);
    fireEvent.pointerUp(slider, { pointerId: 4, pointerType: 'mouse', button: 0, clientX: 150 });
    expect(video.play).toHaveBeenCalledTimes(1);
  });

  it('a vertical swipe the browser takes over (pointercancel) does not seek', () => {
    const { video, onSeek, slider } = setup();
    fireEvent.pointerDown(slider, { pointerId: 5, pointerType: 'touch', clientX: 250 });
    fireEvent.pointerCancel(slider, { pointerId: 5, pointerType: 'touch', clientX: 250 });
    expect(video.currentTime).toBe(0);
    expect(onSeek).not.toHaveBeenCalled();
    expect(video.paused).toBe(false);
  });

  it('a touch that moves up/down from the bar is left to the reel scroll: no seek, no pause', () => {
    const { video, onSeek, slider } = setup();
    fireEvent.pointerDown(slider, { pointerId: 6, pointerType: 'touch', clientX: 280, clientY: 10 });
    // Browsers deliver a few moves before taking the swipe over.
    fireEvent.pointerMove(slider, { pointerId: 6, pointerType: 'touch', clientX: 281, clientY: 0 });
    fireEvent.pointerMove(slider, { pointerId: 6, pointerType: 'touch', clientX: 283, clientY: -20 });
    fireEvent.pointerUp(slider, { pointerId: 6, pointerType: 'touch', clientX: 283, clientY: -20 });
    expect(onSeek).not.toHaveBeenCalled();
    expect(video.currentTime).toBe(0);
    expect(video.pause).not.toHaveBeenCalled();
  });

  it("doesn't let the tap reach the reel's tap-to-pause handler", () => {
    const { onParentClick, slider } = setup();
    fireEvent.click(slider);
    expect(onParentClick).not.toHaveBeenCalled();
  });

  it('supports slider keys', () => {
    const { video, slider } = setup({ progress: 0.5 });
    fireEvent.keyDown(slider, { key: 'ArrowRight' });
    expect(video.currentTime).toBeCloseTo(55);
    fireEvent.keyDown(slider, { key: 'Home' });
    expect(video.currentTime).toBe(0);
  });

  it('has no skip buttons', () => {
    setup();
    expect(screen.queryAllByRole('button')).toHaveLength(0);
  });

  it("dragging from the start of the bar doesn't open the sidebar (XLayout's edge swipe)", () => {
    const onOpenSidebar = vi.fn();
    function WithEdgeSwipe() {
      useSwipeGesture({ onSwipeRight: onOpenSidebar, onSwipeLeft: () => {}, threshold: 80 }); // XLayout's config
      const ref = { current: fakeVideo() as unknown as HTMLVideoElement };
      return <VideoScrubber videoRef={ref} progress={0} onSeek={() => {}} />;
    }
    render(<WithEdgeSwipe />);
    const slider = screen.getByRole('slider');
    fireEvent.touchStart(slider, { touches: [{ clientX: 20, clientY: 700 }] });
    fireEvent.pointerDown(slider, { pointerId: 9, pointerType: 'touch', clientX: 20, clientY: 700 });
    fireEvent.pointerMove(slider, { pointerId: 9, pointerType: 'touch', clientX: 160, clientY: 702 });
    fireEvent.pointerUp(slider, { pointerId: 9, pointerType: 'touch', clientX: 160, clientY: 702 });
    fireEvent.touchEnd(slider, { changedTouches: [{ clientX: 160, clientY: 702 }] });
    expect(onOpenSidebar).not.toHaveBeenCalled();
    // The same swipe elsewhere still opens it.
    fireEvent.touchStart(document.body, { touches: [{ clientX: 20, clientY: 300 }] });
    fireEvent.touchEnd(document.body, { changedTouches: [{ clientX: 160, clientY: 302 }] });
    expect(onOpenSidebar).toHaveBeenCalledTimes(1);
  });
});
