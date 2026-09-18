import React, { useEffect, useRef, useState } from 'react';
import { Play, Volume2, VolumeX } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { ROUTE_PATHS } from '@/lib/index';
import { saveFeedReturn } from '@/lib/feedReturn';

interface FeedVideoProps {
  src: string;
  postId: string;
  className?: string;
}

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

let soundUnlocked = true;
let interactionUnlockAttached = false;

function attachInteractionUnlock() {
  if (interactionUnlockAttached || typeof document === 'undefined') return;
  interactionUnlockAttached = true;
  const unlock = () => { soundUnlocked = true; };
  document.addEventListener('pointerdown', unlock, { capture: true, once: true });
  document.addEventListener('keydown', unlock, { capture: true, once: true });
}

const AUTOPLAY_VISIBILITY = 0.6;

export function FeedVideo({ src, postId, className = '' }: FeedVideoProps) {
  const navigate = useNavigate();
  const videoRef = useRef<HTMLVideoElement>(null);
  const [ready, setReady] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [needsSoundTap, setNeedsSoundTap] = useState(false);
  const [isMuted, setIsMuted] = useState(true);

  const handleLoadedMetadata = () => {
    const v = videoRef.current;
    if (!v || !v.paused) return;
    try {
      if (v.currentTime === 0 && Number.isFinite(v.duration) && v.duration > 0.2) {
        v.currentTime = 0.1;
      }
    } catch {
    }
  };

  useEffect(() => {
    const v = videoRef.current;
    if (!v || typeof IntersectionObserver === 'undefined') return;
    attachInteractionUnlock();

    const activate = () => {
      claimPlayback(v);
      if (soundUnlocked) {
        v.muted = false;
        v.play()
          .then(() => setNeedsSoundTap(false))
          .catch(() => {
            soundUnlocked = false;
            v.muted = true;
            setNeedsSoundTap(true);
            v.play().catch(() => {
            });
          });
      } else {
        v.muted = true;
        setNeedsSoundTap(true);
        v.play().catch(() => {});
      }
    };

    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[entries.length - 1];
        if (entry.intersectionRatio >= AUTOPLAY_VISIBILITY) {
          activate();
        } else if (!v.paused) {
          v.pause();
        }
      },
      { threshold: [0, AUTOPLAY_VISIBILITY] },
    );
    observer.observe(v);

    return () => {
      observer.disconnect();
      if (!v.paused) v.pause();
      releasePlayback(v);
    };
  }, []);

  const handleSoundTap = (e: React.MouseEvent) => {
    e.stopPropagation();
    e.preventDefault();
    const v = videoRef.current;
    if (!v) return;
    v.muted = false;
    soundUnlocked = true;
    setNeedsSoundTap(false);
    claimPlayback(v);
    v.play().catch(() => {});
  };

  const openInVideos = (e: React.MouseEvent) => {
    e.stopPropagation();
    e.preventDefault();
    saveFeedReturn(postId);
    navigate(`${ROUTE_PATHS.VIDEOS}?post=${encodeURIComponent(postId)}`);
  };

  return (
    <div
      className={`relative bg-black overflow-hidden cursor-pointer group ${className}`}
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
        className="w-full max-h-[400px] object-cover"
        preload="metadata"
        muted
        loop
        playsInline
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

      {needsSoundTap && isPlaying && (
        <button
          type="button"
          onClick={handleSoundTap}
          className="absolute bottom-2 left-2 z-10 flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-black/65 border border-white/30 text-white text-xs font-semibold backdrop-blur-sm"
          aria-label="Tap for sound"
        >
          <VolumeX className="w-3.5 h-3.5" />
          Tap for sound
        </button>
      )}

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
              setNeedsSoundTap(false);
            } else {
              v.muted = true;
            }
            setIsMuted(v.muted);
          }}
          className="absolute bottom-2 right-2 z-10 w-8 h-8 rounded-full bg-black/65 border border-white/30 text-white backdrop-blur-sm flex items-center justify-center hover:bg-black/80 transition-colors"
          aria-label={isMuted ? 'Unmute' : 'Mute'}
        >
          {isMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
        </button>
      )}

      {!isPlaying && (
        <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
          <div className="w-8 h-8 rounded-full bg-black/55 backdrop-blur-sm flex items-center justify-center transition-transform group-hover:scale-105">
            <Play className="w-4 h-4 text-white ml-0.5" fill="white" />
          </div>
        </div>
      )}

      {!ready && <div className="absolute inset-0 bg-muted/20 animate-pulse pointer-events-none" />}
    </div>
  );
}
