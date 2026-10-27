import React, { useRef, useState } from 'react';

/** m:ss for the time readout shown while scrubbing. */
function formatVideoTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const s = Math.floor(seconds);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

interface VideoScrubberProps {
  videoRef: React.RefObject<HTMLVideoElement>;
  /** Playback position 0..1, from the video's timeupdate. */
  progress: number;
  /** Called with the new position 0..1 after every seek, so the owner's progress state follows the finger. */
  onSeek: (fraction: number) => void;
  /** True while a drag holds the video paused (the owner can hide its Play overlay). */
  onScrubbingChange?: (scrubbing: boolean) => void;
}

/** Finger travel (px) before a touch on the bar counts as a sideways scrub or an up/down swipe. */
const TOUCH_SLOP = 6;

interface Gesture {
  pointerId: number;
  wasPlaying: boolean;
  /** True once this gesture paused the video (resumed on release). */
  paused: boolean;
  startX: number;
  startY: number;
  /**
   * Mouse scrubs from the press. Touch/pen start `pending` and become `scrub`
   * on sideways movement, or `scroll` on up/down movement — then the bar
   * ignores the gesture and the reels scroll.
   */
  mode: 'pending' | 'scrub' | 'scroll';
}

/**
 * Instagram-style progress bar for the Videos page: tap a point to jump there,
 * or drag along it to scrub backward/forward. While dragging the bar thickens,
 * shows a thumb and the time, and the video pauses; it resumes on release if it
 * was playing. No skip buttons.
 *
 * Touch uses `touch-action: pan-y`, so a vertical swipe that starts on the bar
 * still scrolls to the next reel. Browsers deliver a few pointermoves before
 * they take such a swipe over, so a touch only scrubs once it moves sideways;
 * mouse clicks seek straight away.
 *
 * Touches on the bar don't reach the document, where XLayout's edge swipe
 * listens: the bar starts ~16px from the left edge on phones, so dragging
 * forward from the start of a video would also open the sidebar.
 */
export function VideoScrubber({ videoRef, progress, onSeek, onScrubbingChange }: VideoScrubberProps) {
  const trackRef = useRef<HTMLDivElement>(null);
  const gestureRef = useRef<Gesture | null>(null);
  const [dragging, setDragging] = useState(false);
  const [dragFraction, setDragFraction] = useState<number | null>(null);

  const fraction = Math.min(1, Math.max(0, dragFraction ?? progress));
  const duration = videoRef.current?.duration;
  const knownDuration = Number.isFinite(duration) && (duration as number) > 0 ? (duration as number) : 0;

  const fractionAt = (clientX: number): number => {
    const rect = trackRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0) return fraction;
    return Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
  };

  const seekTo = (f: number) => {
    const v = videoRef.current;
    if (!v || !Number.isFinite(v.duration) || v.duration <= 0) return;
    v.currentTime = f * v.duration;
    onSeek(f);
  };

  const pauseForGesture = (g: Gesture) => {
    if (g.paused) return;
    g.paused = true;
    onScrubbingChange?.(true);
    videoRef.current?.pause();
  };

  const scrubTo = (clientX: number) => {
    const f = fractionAt(clientX);
    setDragFraction(f);
    seekTo(f);
  };

  const endGesture = (e: React.PointerEvent<HTMLDivElement>) => {
    const g = gestureRef.current;
    gestureRef.current = null;
    e.currentTarget.releasePointerCapture?.(e.pointerId);
    setDragging(false);
    setDragFraction(null);
    if (g?.paused) onScrubbingChange?.(false);
    if (g?.paused && g.wasPlaying) videoRef.current?.play()?.catch(() => {});
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    // Keep the tap away from the reel's own tap-to-pause handler.
    e.stopPropagation();
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const v = videoRef.current;
    if (!v) return;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    const isMouse = e.pointerType === 'mouse';
    const g: Gesture = {
      pointerId: e.pointerId,
      wasPlaying: !v.paused,
      paused: false,
      startX: e.clientX,
      startY: e.clientY,
      mode: isMouse ? 'scrub' : 'pending',
    };
    gestureRef.current = g;
    setDragging(true);
    if (isMouse) {
      pauseForGesture(g);
      scrubTo(e.clientX);
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const g = gestureRef.current;
    if (!g || g.pointerId !== e.pointerId || g.mode === 'scroll') return;
    if (g.mode === 'pending') {
      const dx = Math.abs(e.clientX - g.startX);
      const dy = Math.abs(e.clientY - g.startY);
      if (Math.max(dx, dy) < TOUCH_SLOP) return;
      g.mode = dx > dy ? 'scrub' : 'scroll';
      if (g.mode === 'scroll') {
        setDragging(false);
        return;
      }
    }
    pauseForGesture(g);
    scrubTo(e.clientX);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const g = gestureRef.current;
    if (!g || g.pointerId !== e.pointerId) return;
    // A tap (no drag) lands here without having paused: just jump.
    if (g.mode !== 'scroll') seekTo(fractionAt(e.clientX));
    endGesture(e);
  };

  const handlePointerCancel = (e: React.PointerEvent<HTMLDivElement>) => {
    const g = gestureRef.current;
    if (!g || g.pointerId !== e.pointerId) return;
    endGesture(e);
  };

  // Keep the bar's touches from the sidebar's edge swipe (useSwipeGesture on
  // the document). React's root listener stops the native event there.
  const stopTouch = (e: React.TouchEvent<HTMLDivElement>) => e.stopPropagation();

  // Standard slider keys for keyboard users.
  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const step = 0.05;
    let next: number | null = null;
    if (e.key === 'ArrowRight') next = fraction + step;
    else if (e.key === 'ArrowLeft') next = fraction - step;
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = 1;
    if (next === null) return;
    e.preventDefault();
    e.stopPropagation();
    seekTo(Math.min(1, Math.max(0, next)));
  };

  const pct = fraction * 100;
  const barHeight = dragging ? 6 : 3;

  return (
    <div
      role="slider"
      tabIndex={0}
      aria-label="Video progress"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(pct)}
      aria-valuetext={
        knownDuration ? `${formatVideoTime(fraction * knownDuration)} of ${formatVideoTime(knownDuration)}` : undefined
      }
      data-testid="video-scrubber"
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerCancel}
      onTouchStart={stopTouch}
      onTouchEnd={stopTouch}
      onClick={(e) => e.stopPropagation()}
      onKeyDown={handleKeyDown}
      style={{
        position: 'relative',
        // The 3px bar sits where it always did; the padding is an easier
        // touch target and the negative margin keeps the layout unchanged.
        padding: '10px 0',
        marginBottom: -11,
        cursor: 'pointer',
        touchAction: 'pan-y',
        outline: 'none',
      }}
    >
      {dragging && knownDuration > 0 && (
        <div
          style={{
            position: 'absolute',
            top: '100%',
            left: 0,
            right: 0,
            textAlign: 'center',
            color: '#FFFFFF',
            fontSize: 13,
            fontWeight: 700,
            fontVariantNumeric: 'tabular-nums',
            textShadow: '0 1px 4px rgba(0,0,0,0.7)',
            pointerEvents: 'none',
          }}
        >
          {formatVideoTime(fraction * knownDuration)} / {formatVideoTime(knownDuration)}
        </div>
      )}
      <div ref={trackRef} data-testid="video-scrubber-track" style={{ position: 'relative', height: 6 }}>
        <div
          style={{
            position: 'absolute',
            left: 0,
            right: 0,
            top: '50%',
            height: barHeight,
            transform: 'translateY(-50%)',
            borderRadius: 3,
            background: 'rgba(255,255,255,0.35)',
            overflow: 'hidden',
            transition: 'height 120ms ease',
          }}
        >
          <div style={{ width: `${pct}%`, height: '100%', background: '#FFFFFF' }} />
        </div>
        {dragging && (
          <div
            style={{
              position: 'absolute',
              top: '50%',
              left: `${pct}%`,
              width: 14,
              height: 14,
              marginLeft: -7,
              marginTop: -7,
              borderRadius: '50%',
              background: '#FFFFFF',
              boxShadow: '0 1px 4px rgba(0,0,0,0.5)',
              pointerEvents: 'none',
            }}
          />
        )}
      </div>
    </div>
  );
}
