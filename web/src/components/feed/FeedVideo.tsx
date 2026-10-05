import React, { useEffect, useRef, useState } from 'react';
import { Play, Volume2, VolumeX } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { ROUTE_PATHS } from '@/lib/index';
import { saveFeedReturn } from '@/lib/feedReturn';
import { feedCardAspect } from '@/lib/mediaAspect';
import { isPlaybackHeld, onPlaybackReleased } from '@/lib/playbackHold';

interface FeedVideoProps {
  src: string;
  postId: string;
  className?: string;
}

// ─── Single-playback coordinator ─────────────────────────────────────────────
// Module-level registry so at most ONE feed video plays at a time. When a video
// claims playback it pauses whichever video held it before. Dependency-free by
// design — just a shared ref.
let currentlyPlaying: HTMLVideoElement | null = null;

function claimPlayback(v: HTMLVideoElement) {
  if (currentlyPlaying && currentlyPlaying !== v && !currentlyPlaying.paused) {
    currentlyPlaying.pause();
  }
  currentlyPlaying = v;
}

function releasePlayback(v: HTMLVideoElement) {
  if (currentlyPlaying === v) currentlyPlaying = null;
}

// ─── Sound coordinator ───────────────────────────────────────────────────────
// Feed autoplay is WITH sound by product decision. Browsers block unmuted
// autoplay before the user interacts with the page, so we try unmuted first
// and fall back to muted (the speaker toggle shows VolumeX). Once the user interacts
// anywhere (or unmutes any video), unmuted playback is allowed again, so
// subsequent activations go straight back to sound-on. Module-level so the
// state is shared across every FeedVideo instance.
let soundUnlocked = true;
let interactionUnlockAttached = false;

function attachInteractionUnlock() {
  if (interactionUnlockAttached || typeof document === 'undefined') return;
  interactionUnlockAttached = true;
  const unlock = () => { soundUnlocked = true; };
  document.addEventListener('pointerdown', unlock, { capture: true, once: true });
  document.addEventListener('keydown', unlock, { capture: true, once: true });
}

// How much of the tile must be visible before it autoplays.
const AUTOPLAY_VISIBILITY = 0.6;

/**
 * Inline video preview for the social feed.
 *
 * What this component does:
 *
 *  1. Poster frame: `preload="metadata"` plus a nudge to t=0.1s once metadata
 *     lands, so the browser decodes and paints a real first frame instead of a
 *     black rectangle (matters for hosted mp4 URLs, which otherwise fetch
 *     nothing until play). `muted` + `playsInline` keep that legal on mobile
 *     Safari.
 *
 *  2. Autoplay on scroll: an IntersectionObserver plays the video WITH SOUND
 *     when ≥60% of it is visible and pauses it below that (or off-screen).
 *     If the browser blocks unmuted autoplay, playback falls back to muted;
 *     the lower-left speaker toggle unmutes. A module-level coordinator guarantees only
 *     one feed video plays at a time.
 *
 *  3. Tapping a video does not toggle playback in place — it opens the Videos
 *     (reels) surface positioned on this video. We stash the feed's scroll
 *     offset + post id first so the back button lands exactly where they left.
 */
export function FeedVideo({ src, postId, className = '' }: FeedVideoProps) {
  const navigate = useNavigate();
  const videoRef = useRef<HTMLVideoElement>(null);
  const [ready, setReady] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  // Mirrors the element's muted flag for the lower-left speaker toggle.
  const [isMuted, setIsMuted] = useState(true);
  // The card takes the clip's own ratio rather than imposing one. Null until
  // metadata lands, which leaves the tile unconstrained for that first moment —
  // better than committing to 16:9 and visibly snapping to tall a frame later.
  const [cardAspect, setCardAspect] = useState<number | null>(null);

  // Seek a hair past the start once metadata lands so the browser decodes and
  // paints a real frame instead of leaving the element black. Skipped if the
  // observer already started playback.
  const handleLoadedMetadata = () => {
    const v = videoRef.current;
    if (!v) return;
    // Card shape follows the file: a 9:16 clip gets a tall card, a 16:9 clip a
    // wide one. Measured before the early-return below, because the shape still
    // matters for a clip the observer has already started playing.
    setCardAspect(feedCardAspect(v.videoWidth, v.videoHeight));
    if (!v.paused) return;
    try {
      if (v.currentTime === 0 && Number.isFinite(v.duration) && v.duration > 0.2) {
        v.currentTime = 0.1;
      }
    } catch {
      /* seeking can throw on some streams — the poster just stays blank */
    }
  };

  // Autoplay when predominantly visible; pause when not. Playback is attempted
  // UNMUTED first (product decision: feed videos play with sound). If the
  // browser blocks it (NotAllowedError before any user interaction) we retry
  // muted; the speaker toggle then reads VolumeX.
  useEffect(() => {
    const v = videoRef.current;
    if (!v || typeof IntersectionObserver === 'undefined') return;
    attachInteractionUnlock();

    const activate = () => {
      claimPlayback(v);
      if (soundUnlocked) {
        v.muted = false;
        v.play()
          .catch((err) => {
            // A pause() that lands before playback starts (scrolled away, the
            // Send screen opening) rejects with AbortError — not a block.
            if ((err as { name?: string } | null)?.name === 'AbortError') return;
            // Unmuted autoplay blocked — remember that and fall back to muted.
            soundUnlocked = false;
            v.muted = true;
            v.play().catch(() => {
              /* even muted autoplay blocked — poster + play affordance remain */
            });
          });
      } else {
        v.muted = true;
        v.play().catch(() => {});
      }
    };

    // While the Send screen holds playback (lib/playbackHold.ts) a video that
    // comes into view waits, and starts when the hold ends if still in view.
    let startWhenFree = false;
    const stopWaiting = onPlaybackReleased(() => {
      if (!startWhenFree) return;
      startWhenFree = false;
      activate();
    });

    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[entries.length - 1];
        if (entry.intersectionRatio >= AUTOPLAY_VISIBILITY) {
          if (isPlaybackHeld()) startWhenFree = true;
          else activate();
        } else {
          startWhenFree = false;
          if (!v.paused) v.pause();
        }
      },
      { threshold: [0, AUTOPLAY_VISIBILITY] },
    );
    observer.observe(v);

    return () => {
      observer.disconnect();
      stopWaiting();
      if (!v.paused) v.pause();
      releasePlayback(v);
    };
  }, []);

  const openInVideos = (e: React.MouseEvent) => {
    e.stopPropagation();
    e.preventDefault();
    saveFeedReturn(postId);
    navigate(`${ROUTE_PATHS.VIDEOS}?post=${encodeURIComponent(postId)}`);
  };

  return (
    <div
      className={`relative bg-black overflow-hidden cursor-pointer group ${className}`}
      // Shape comes from the file, clamped by `feedCardAspect` so a freak ratio
      // can't produce a card several viewports tall. Before metadata lands we
      // hold a neutral 16:9 box: `preload="metadata"` makes that window short,
      // and a <video> with no explicit ratio defaults to an intrinsic 2:1, so
      // letting it flow would jitter too — this way the one resize is ours.
      style={{ aspectRatio: String(cardAspect ?? 16 / 9) }}
      onClick={openInVideos}
      role="button"
      tabIndex={0}
      aria-label="Play video"
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          saveFeedReturn(postId);
          navigate(`${ROUTE_PATHS.VIDEOS}?post=${encodeURIComponent(postId)}`);
        }
      }}
    >
      <video
        ref={videoRef}
        src={src}
        // The tile already carries the clip's ratio, so `contain` fills it edge
        // to edge with nothing cropped — a vertical clip is full bleed, a
        // horizontal one is a wide card. Never `cover`: that cropped faces.
        className="absolute inset-0 w-full h-full object-contain"
        preload="metadata"
        muted
        loop
        playsInline
        // Never show native controls here — the whole tile is a link. Clicks on
        // the element bubble to the container's navigate handler, so autoplay
        // and the click target never fight.
        controls={false}
        onLoadedMetadata={handleLoadedMetadata}
        onLoadedData={() => setReady(true)}
        onSeeked={() => setReady(true)}
        onError={() => setReady(true)}
        onPlay={() => {
          const v = videoRef.current;
          if (v) claimPlayback(v);
          setIsPlaying(true);
        }}
        onPause={() => setIsPlaying(false)}
        onVolumeChange={() => {
          const v = videoRef.current;
          if (v) setIsMuted(v.muted);
        }}
      />

      {/* Mute / unmute toggle — lower-left corner of the video (Android/iOS
          parity), always available while playing. Shows VolumeX while muted,
          which also covers the "unmuted autoplay was blocked" case. Never
          triggers the tile's navigation. */}
      {isPlaying && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            e.preventDefault();
            const v = videoRef.current;
            if (!v) return;
            if (v.muted) {
              v.muted = false;
              soundUnlocked = true;
            } else {
              v.muted = true;
            }
            setIsMuted(v.muted);
          }}
          className="absolute bottom-2 left-2 z-10 w-8 h-8 rounded-full bg-black/65 border border-white/30 text-white backdrop-blur-sm flex items-center justify-center hover:bg-black/80 transition-colors"
          aria-label={isMuted ? 'Unmute' : 'Mute'}
        >
          {isMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
        </button>
      )}

      {/* Play affordance — hidden while the video is actually playing */}
      {!isPlaying && (
        <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
          <div className="w-8 h-8 rounded-full bg-black/55 backdrop-blur-sm flex items-center justify-center transition-transform group-hover:scale-105">
            <Play className="w-4 h-4 text-white ml-0.5" fill="white" />
          </div>
        </div>
      )}

      {/* Thin shimmer while the first frame decodes, so it doesn't read as a
          broken black box. */}
      {!ready && <div className="absolute inset-0 bg-muted/20 animate-pulse pointer-events-none" />}
    </div>
  );
}
