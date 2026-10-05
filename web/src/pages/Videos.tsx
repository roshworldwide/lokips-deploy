import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowLeft, Volume2, VolumeX, Play, Heart, Repeat2, Share2 } from 'lucide-react';
import { ReplyIcon } from '@/components/icons/ReplyIcon';
import { SendPostDialog } from '@/components/SendPostDialog';
import { useAuth } from '@/hooks/useAuth';
import { fetchPost, fetchFeed, logImpression } from '@/lib/api/posts';
import { ApiError, apiErrorMessage, friendlyErrorMessage } from '@/lib/apiClient';
import { followUserApi, unfollowUserApi } from '@/lib/api/follows';
import { toast } from 'sonner';
import { POST_UNAVAILABLE } from '@/lib/sharedPost';
import { apiPostVideoUrl } from '@/components/feed/ClipGrid';
import { measureAspect, objectFitFor, type MediaShape } from '@/lib/mediaAspect';
import { buildReelList, toReelSlot, type ReelSlot as Slot } from '@/lib/reelList';
import { ROUTE_PATHS, type Post } from '@/lib/index';

interface Reel {
  id: string;
  authorName: string;
  authorHandle: string;
  authorId: string;
  authorAvatar: string | null;
  content: string;
  media?: string | string[];
  video?: string;
  mediaUrl?: string;
  mediaType?: string;
  /** The post's stored dimensions — lets the Send preview size itself before it loads. */
  mediaMeta?: Post['mediaMeta'];
  likes?: number;
  reposts?: number;
  comments?: number;
  createdAt?: string | number;
  timestamp?: string;
}

// Ids of the demo reels this page used to seed into localStorage. Kept only so
// previously-seeded entries can be cleaned out of `lokips_all_posts` on load.
const LEGACY_DEMO_REEL_ID_PREFIX = 'reel-demo-';

/** Drop previously-seeded demo reels from lokips_all_posts (one-time cleanup). */
function purgeLegacyDemoReels(allPosts: any[]): any[] {
  const cleaned = allPosts.filter(
    (p: any) => typeof p?.id !== 'string' || !p.id.startsWith(LEGACY_DEMO_REEL_ID_PREFIX),
  );
  if (cleaned.length !== allPosts.length) {
    try {
      localStorage.setItem('lokips_all_posts', JSON.stringify(cleaned));
    } catch {
      /* quota/serialization issues — worst case the demo entries linger */
    }
  }
  return cleaned;
}

interface ReelItemProps {
  reel: Reel;
  isActive: boolean;
  /**
   * Within a couple of slots of the one on screen. Only these mount a <video>:
   * the stream is endless (it laps), and a <video> per slot ever scrolled past
   * would pile up decoders and buffers.
   */
  isNear?: boolean;
  currentUserId: string;
  isFollowing: boolean;
  /** A follow request to this (private) author is waiting. */
  isRequested?: boolean;
  onFollow: () => void;
  onViewPost: (scrollToComments?: boolean) => void;
  onBack: () => void;
}

// One impression per reel per browser session (matches PostCard).
const _sessionViewedReels = new Set<string>();

/**
 * The reel's progress bar, scrubbable the way Instagram's is: press anywhere on
 * it and drag left or right to move back or forward through the video. The
 * bar thickens and shows a handle while scrubbing; playback pauses during the
 * drag and resumes after. No skip buttons, by design. The hit area is much
 * taller than the 3px line so it's easy to grab on a phone, and
 * `touch-action: none` keeps a sideways drag from scrolling the reel list.
 */
function ReelScrubber({
  videoRef,
  progress,
  onProgress,
}: {
  videoRef: React.RefObject<HTMLVideoElement>;
  progress: number;
  onProgress: (p: number) => void;
}) {
  const trackRef = useRef<HTMLDivElement>(null);
  const [scrubbing, setScrubbing] = useState(false);
  const resumeAfter = useRef(false);
  const pct = Math.min(100, Math.max(0, progress * 100));

  const seekTo = (fraction: number) => {
    const v = videoRef.current;
    if (!v || !Number.isFinite(v.duration) || v.duration <= 0) return;
    const f = Math.min(1, Math.max(0, fraction));
    v.currentTime = f * v.duration;
    onProgress(f);
  };
  const seekToX = (clientX: number) => {
    const rect = trackRef.current?.getBoundingClientRect();
    if (rect && rect.width > 0) seekTo((clientX - rect.left) / rect.width);
  };
  const endScrub = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!scrubbing) return;
    setScrubbing(false);
    if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
    if (resumeAfter.current) videoRef.current?.play().catch(() => {});
  };

  return (
    <div
      role="slider"
      aria-label="Video progress"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(pct)}
      tabIndex={0}
      // The reel underneath toggles play/pause on click — a scrub isn't a tap.
      onClick={(e) => e.stopPropagation()}
      onPointerDown={(e) => {
        e.stopPropagation();
        const v = videoRef.current;
        resumeAfter.current = !!v && !v.paused;
        v?.pause();
        e.currentTarget.setPointerCapture(e.pointerId);
        setScrubbing(true);
        seekToX(e.clientX);
      }}
      onPointerMove={(e) => {
        if (scrubbing) seekToX(e.clientX);
      }}
      onPointerUp={endScrub}
      onPointerCancel={endScrub}
      onKeyDown={(e) => {
        if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
          e.preventDefault();
          seekTo(progress + (e.key === 'ArrowRight' ? 0.05 : -0.05));
        }
      }}
      style={{ marginTop: 2, padding: '10px 0', cursor: 'pointer', touchAction: 'none' }}
    >
      <div
        ref={trackRef}
        style={{
          position: 'relative',
          height: scrubbing ? 6 : 3,
          borderRadius: 3,
          background: 'rgba(255,255,255,0.35)',
          transition: 'height 120ms ease-out',
        }}
      >
        <div style={{ width: `${pct}%`, height: '100%', borderRadius: 3, background: '#FFFFFF' }} />
        {scrubbing && (
          <div
            style={{
              position: 'absolute',
              left: `${pct}%`,
              top: '50%',
              width: 14,
              height: 14,
              marginLeft: -7,
              marginTop: -7,
              borderRadius: '50%',
              background: '#FFFFFF',
              boxShadow: '0 1px 4px rgba(0,0,0,0.4)',
            }}
          />
        )}
      </div>
    </div>
  );
}

function ReelItem({ reel, isActive, isNear = true, currentUserId, isFollowing, isRequested = false, onFollow, onViewPost, onBack }: ReelItemProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  // Mirrors the element's own paused flag via onPlay/onPause, so the Play
  // overlay always matches reality (blocked autoplay included) instead of a
  // hand-tracked guess that started out wrong.
  const [isPaused, setIsPaused] = useState(true);
  const [isMuted, setIsMuted] = useState(false);
  // Shown when unmuted autoplay was blocked and we fell back to muted playback.
  const [showUnmuteHint, setShowUnmuteHint] = useState(false);
  const [videoError, setVideoError] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  // Playback progress 0..1 for the Instagram-style bar below "View Post".
  const [progress, setProgress] = useState(0);
  // The file's own shape, read off the element once metadata lands. Null until
  // then, which `objectFitFor` renders as Fit — the safe default, so a
  // horizontal clip is never briefly cropped before we know what it is.
  const [shape, setShape] = useState<MediaShape | null>(null);
  const isSelf = reel.authorId === currentUserId;

  // ── Engagement state ─────────────────────────────────────────────────────────
  const getInitialEngagement = useCallback(() => {
    const currentUser = JSON.parse(localStorage.getItem('lokips_current_user') || '{}');
    const allPosts = JSON.parse(localStorage.getItem('lokips_all_posts') || '[]');
    const stored = allPosts.find((p: any) => p.id === reel.id);
    if (stored) {
      return {
        likes: stored.likes || reel.likes || 0,
        reposts: stored.reposts || reel.reposts || 0,
        comments: stored.comments || reel.comments || 0,
        isLiked: Array.isArray(stored.likedBy) && stored.likedBy.includes(currentUser.id),
        isReposted: Array.isArray(stored.repostedBy) && stored.repostedBy.includes(currentUser.id),
      };
    }
    return {
      likes: reel.likes || 0,
      reposts: reel.reposts || 0,
      comments: reel.comments || 0,
      isLiked: false,
      isReposted: false,
    };
  }, [reel.id, reel.likes, reel.reposts, reel.comments]);

  const [engagement, setEngagement] = useState(getInitialEngagement);

  // Re-read from localStorage whenever the reel becomes active OR posts change externally
  useEffect(() => {
    setEngagement(getInitialEngagement());
  }, [isActive, getInitialEngagement]);

  // Listen for post changes from social feed (like/repost in PostCard syncs here)
  useEffect(() => {
    const onPostsChanged = () => setEngagement(getInitialEngagement());
    window.addEventListener('lokips-posts-changed', onPostsChanged);
    return () => window.removeEventListener('lokips-posts-changed', onPostsChanged);
  }, [getInitialEngagement]);

  const handleLike = useCallback((e: React.MouseEvent) => {
    e.stopPropagation();
    const currentUser = JSON.parse(localStorage.getItem('lokips_current_user') || 'null');
    if (!currentUser?.id) return;
    const allPosts = JSON.parse(localStorage.getItem('lokips_all_posts') || '[]');
    const idx = allPosts.findIndex((p: any) => p.id === reel.id);
    if (idx === -1) {
      // Reel not cached locally (API-only post) — add it so engagement is tracked
      const cachedPost = { ...reel, likedBy: [currentUser.id] as string[], likes: (reel.likes || 0) + 1, reposts: reel.reposts || 0, repostedBy: [] as string[] };
      allPosts.unshift(cachedPost);
      localStorage.setItem('lokips_all_posts', JSON.stringify(allPosts));
      setEngagement(prev => ({ ...prev, isLiked: true, likes: prev.likes + 1 }));
      return;
    }
    const likedBy: string[] = Array.isArray(allPosts[idx].likedBy) ? [...allPosts[idx].likedBy] : [];
    const wasLiked = likedBy.includes(currentUser.id);
    if (wasLiked) {
      allPosts[idx].likes = Math.max(0, (allPosts[idx].likes || 0) - 1);
      allPosts[idx].likedBy = likedBy.filter((id: string) => id !== currentUser.id);
      setEngagement(prev => ({ ...prev, isLiked: false, likes: prev.likes - 1 }));
    } else {
      allPosts[idx].likes = (allPosts[idx].likes || 0) + 1;
      allPosts[idx].likedBy = [...likedBy, currentUser.id];
      setEngagement(prev => ({ ...prev, isLiked: true, likes: prev.likes + 1 }));
    }
    localStorage.setItem('lokips_all_posts', JSON.stringify(allPosts));
    // Dispatch both events so social feed PostCard and UniversalPostActions both sync
    window.dispatchEvent(new CustomEvent('lokips-posts-changed'));
    window.dispatchEvent(new CustomEvent('userInteractionsChanged'));
  }, [reel.id, reel.likes, reel.reposts]);

  const handleRepost = useCallback((e: React.MouseEvent) => {
    e.stopPropagation();
    const currentUser = JSON.parse(localStorage.getItem('lokips_current_user') || 'null');
    if (!currentUser?.id) return;
    const allPosts = JSON.parse(localStorage.getItem('lokips_all_posts') || '[]');
    const idx = allPosts.findIndex((p: any) => p.id === reel.id);
    if (idx === -1) {
      const cachedPost = { ...reel, repostedBy: [currentUser.id] as string[], reposts: (reel.reposts || 0) + 1, likedBy: [] as string[] };
      allPosts.unshift(cachedPost);
      localStorage.setItem('lokips_all_posts', JSON.stringify(allPosts));
      setEngagement(prev => ({ ...prev, isReposted: true, reposts: prev.reposts + 1 }));
      return;
    }
    const repostedBy: string[] = Array.isArray(allPosts[idx].repostedBy) ? [...allPosts[idx].repostedBy] : [];
    const wasReposted = repostedBy.includes(currentUser.id);
    if (wasReposted) {
      allPosts[idx].reposts = Math.max(0, (allPosts[idx].reposts || 0) - 1);
      allPosts[idx].repostedBy = repostedBy.filter((id: string) => id !== currentUser.id);
      setEngagement(prev => ({ ...prev, isReposted: false, reposts: prev.reposts - 1 }));
    } else {
      allPosts[idx].reposts = (allPosts[idx].reposts || 0) + 1;
      allPosts[idx].repostedBy = [...repostedBy, currentUser.id];
      setEngagement(prev => ({ ...prev, isReposted: true, reposts: prev.reposts + 1 }));
    }
    localStorage.setItem('lokips_all_posts', JSON.stringify(allPosts));
    // Dispatch both events so social feed PostCard and UniversalPostActions both sync
    window.dispatchEvent(new CustomEvent('lokips-posts-changed'));
    window.dispatchEvent(new CustomEvent('userInteractionsChanged'));
  }, [reel.id, reel.reposts, reel.likes]);

  const [sendOpen, setSendOpen] = useState(false);
  const handleShare = useCallback((e: React.MouseEvent) => {
    e.stopPropagation();
    setSendOpen(true);
  }, []);
  


  // Auto-play when active, pause when not. Reels play WITH sound by default;
  // browsers may block unmuted autoplay (NotAllowedError), so fall back to
  // muted playback and surface a "Tap to unmute" affordance. Once the user has
  // interacted with the page, unmuted play() succeeds again, so subsequent
  // reels automatically come back with sound.
  useEffect(() => {
    const v = videoRef.current;
    if (!v) return;
    if (isActive) {
      // Same impression the feed card logs — video views reach Revenue.
      if (!_sessionViewedReels.has(reel.id)) {
        _sessionViewedReels.add(reel.id);
        void logImpression(reel.id);
      }
      v.muted = false;
      setIsMuted(false);
      v.play()
        .then(() => setShowUnmuteHint(false))
        .catch((err) => {
          // A pause() before playback started (the Send screen opening over
          // the reel) rejects with AbortError — not a block, so stay unmuted.
          if ((err as { name?: string } | null)?.name === 'AbortError') return;
          // Unmuted autoplay blocked — retry muted so the reel still plays.
          v.muted = true;
          setIsMuted(true);
          setShowUnmuteHint(true);
          v.play().catch(() => {});
        });
    } else {
      v.pause();
      v.currentTime = 0;
      setShowUnmuteHint(false);
      setProgress(0);
    }
    // `isNear`: a slot that comes near mounts its <video> — make sure it waits.
  }, [isActive, isNear]);

  // React doesn't reliably re-apply the `muted` prop after the first render,
  // so mirror the state onto the element imperatively.
  useEffect(() => {
    if (videoRef.current) videoRef.current.muted = isMuted;
  }, [isMuted]);

  const handleUnmute = useCallback((e: React.MouseEvent) => {
    e.stopPropagation();
    const v = videoRef.current;
    if (v) {
      v.muted = false;
      v.play().catch(() => {});
    }
    setIsMuted(false);
    setShowUnmuteHint(false);
  }, []);

  // Tap to pause/play
  function handleTap(e: React.MouseEvent) {
    // Don't pause if tapping on buttons
    if ((e.target as HTMLElement).closest('button') || (e.target as HTMLElement).closest('a')) return;
    
    const v = videoRef.current;
    if (!v) return;
    if (v.paused) {
      // A click is a user gesture, so unmuted play is allowed here even if
      // autoplay was blocked.
      v.muted = false;
      setIsMuted(false);
      setShowUnmuteHint(false);
      v.play().catch(() => {});
    } else {
      v.pause();
    }
  }

  // Get video URL. The reel's own URL comes from the API and is authoritative;
  // the localStorage re-read exists ONLY to recover a blob:/data: preview for a
  // post created in this tab. It used to be preferred unconditionally, so a
  // cached row from an older deploy (a dead direct-S3 link) beat the live URL
  // and the reel rendered "Video failed to load" — see migrateLegacyMediaUrls.
  const getVideoUrl = useCallback(() => {
    const pick = (src: any): string => {
      if (!src) return '';
      if (src.video) return src.video as string;
      if (src.mediaUrl) return src.mediaUrl as string;
      if (Array.isArray(src.media) && src.media.length > 0) return src.media[0] as string;
      if (typeof src.media === 'string' && src.media.length > 0) return src.media;
      // Also check videos[] array (set by PostCreationModal for user-uploaded videos)
      if (Array.isArray(src.videos) && src.videos.length > 0) return src.videos[0] as string;
      return '';
    };
    const fresh = pick(reel);
    if (fresh && !/^(blob:|data:)/.test(fresh)) return fresh;
    const allPosts = JSON.parse(localStorage.getItem('lokips_all_posts') || '[]');
    return pick(allPosts.find((p: any) => p.id === reel.id)) || fresh;
  }, [reel.id, reel.video, reel.mediaUrl, reel.media]);

  const videoUrl = getVideoUrl();

  return (
    <div
      onClick={handleTap}
      className="reel-item"
      data-post-id={reel.id}
      data-active={isActive ? 'true' : undefined}
      style={{
        height: '100vh',
        width: '100%',
        scrollSnapAlign: 'start',
        position: 'relative',
        background: '#000000',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        overflow: 'hidden',
      }}
    >
      {/* ✅ Back button - top left */}
      <button
        onClick={(e) => { e.stopPropagation(); onBack(); }}
        style={{
          position: 'absolute',
          top: 16,
          left: 16,
          zIndex: 20,
          width: 40,
          height: 40,
          borderRadius: '50%',
          background: 'rgba(0,0,0,0.5)',
          border: 'none',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          color: '#FFFFFF',
          cursor: 'pointer',
          backdropFilter: 'blur(10px)',
        }}
      >
        <ArrowLeft className="w-5 h-5" />
      </button>

      {/* "Tap to unmute" — visible only when unmuted autoplay was blocked */}
      {showUnmuteHint && isMuted && (
        <button
          onClick={handleUnmute}
          style={{
            position: 'absolute',
            top: 20,
            left: '50%',
            transform: 'translateX(-50%)',
            zIndex: 30,
            display: 'flex',
            alignItems: 'center',
            gap: 6,
            padding: '8px 14px',
            borderRadius: 9999,
            background: 'rgba(0,0,0,0.65)',
            border: '1px solid rgba(255,255,255,0.35)',
            color: '#FFFFFF',
            fontSize: 13,
            fontWeight: 700,
            cursor: 'pointer',
            backdropFilter: 'blur(8px)',
            whiteSpace: 'nowrap',
          }}
        >
          <VolumeX style={{ width: 16, height: 16 }} />
          Tap to unmute
        </button>
      )}

      {/* Video — rendered for the slots near the one on screen (see `isNear`),
          with a graceful overlay for expired blob URLs. Only the active slot
          autoplays; the effect above starts and stops the rest. */}
      {isNear ? (
      <>
        <video
          ref={videoRef}
          src={videoUrl}
          autoPlay={isActive}
          loop
          muted={isMuted}
          playsInline
          onLoadedMetadata={(e) => {
            const measured = measureAspect(e.currentTarget.videoWidth, e.currentTarget.videoHeight);
            setShape(measured?.shape ?? null);
          }}
          onLoadedData={() => { setIsLoading(false); setVideoError(false); }}
          onCanPlay={() => { setIsLoading(false); setVideoError(false); }}
          onPlay={() => setIsPaused(false)}
          onPause={() => setIsPaused(true)}
          onTimeUpdate={(e) => {
            const el = e.currentTarget;
            if (Number.isFinite(el.duration) && el.duration > 0) {
              setProgress(el.currentTime / el.duration);
            }
          }}
          onError={() => {
            console.warn('⚠️ Video load issue for reel:', reel.id, videoUrl.substring(0, 80));
            setIsLoading(false);
            // Only flag as error for non-blob URLs (blob URLs expire on page reload)
            if (!videoUrl.startsWith('blob:')) {
              setVideoError(true);
            }
          }}
          style={{
            width: '100%',
            height: '100%',
            // The reels frame is always 9:16, so this is the one surface where
            // `cover` is legal — and only for a file that is itself vertical.
            // A 16:9 talking head contains instead: centred, with the leftover
            // area left black. Cover-cropping it here is what cut foreheads off.
            objectFit: objectFitFor(shape, 'vertical'),
            position: 'absolute',
            top: 0,
            left: 0,
            display: (isLoading || (videoError && !videoUrl.startsWith('blob:'))) ? 'none' : 'block',
          }}
        />
        {/* Loading spinner */}
        {isLoading && (
          <div style={{
            position: 'absolute',
            top: '50%',
            left: '50%',
            transform: 'translate(-50%, -50%)',
            color: '#FFFFFF',
            fontSize: 16,
          }}>
            Loading video...
          </div>
        )}
        {/* Hard error (non-blob URL failed) */}
        {videoError && !videoUrl.startsWith('blob:') && (
          <div style={{
            position: 'absolute',
            top: '50%',
            left: '50%',
            transform: 'translate(-50%, -50%)',
            textAlign: 'center',
            color: '#FFFFFF',
          }}>
            <div style={{ fontSize: 48, marginBottom: 16 }}>⚠️</div>
            <div style={{ fontSize: 16 }}>Video failed to load</div>
          </div>
        )}
        {/* Soft overlay for expired blob (data saved but blob URL invalidated on reload) */}
        {videoError && videoUrl.startsWith('blob:') && (
          <div style={{
            position: 'absolute', top: 0, left: 0, right: 0, bottom: 0,
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            background: 'rgba(0,0,0,0.6)',
          }}>
            <div style={{ textAlign: 'center', color: '#FFFFFF' }}>
              <div style={{ fontSize: 36, marginBottom: 8 }}>🎬</div>
              <div style={{ fontSize: 14, opacity: 0.9 }}>Preview unavailable after reload</div>
              <div style={{ fontSize: 12, opacity: 0.7, marginTop: 4 }}>Tap "View Post" to watch</div>
            </div>
          </div>
        )}
      </>
      ) : null}


      {/* Play affordance — element is paused (tap-paused or autoplay blocked) */}
      {isActive && isPaused && !isLoading && !videoError && (
        <div style={{
          position: 'absolute',
          top: '50%',
          left: '50%',
          transform: 'translate(-50%, -50%)',
          width: 64,
          height: 64,
          borderRadius: '50%',
          background: 'rgba(0,0,0,0.5)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          color: '#FFFFFF',
          pointerEvents: 'none',
        }}>
          <Play className="w-8 h-8" fill="white" />
        </div>
      )}

      {/* Gradient overlay at bottom for text readability */}
      <div style={{
        position: 'absolute',
        bottom: 0,
        left: 0,
        right: 0,
        height: '40%',
        background: 'linear-gradient(transparent, rgba(0,0,0,0.8))',
        pointerEvents: 'none',
      }} />

      {/* Bottom content — user info + view post. right:76 leaves room for the
          right-side action rail (44px buttons at right:12) so the View Post
          button and follow row never slide underneath it on narrow screens. */}
      <div style={{
        position: 'absolute',
        bottom: 80,
        left: 16,
        right: 76,
        zIndex: 10,
      }}>
        {/* User info row */}
        <div style={{
          display: 'flex',
          alignItems: 'center',
          gap: 10,
          marginBottom: 16,
        }}>
          {/* Profile pic */}
          <div style={{
            width: 40,
            height: 40,
            borderRadius: '50%',
            overflow: 'hidden',
            border: '2px solid #FFFFFF',
            flexShrink: 0,
            background: '#1D9BF0',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: '#FFFFFF',
            fontSize: 16,
            fontWeight: 700,
          }}>
            {reel.authorAvatar ? (
              <img src={reel.authorAvatar} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
            ) : (
              (reel.authorName || '?')[0].toUpperCase()
            )}
          </div>

          {/* Username — NO user ID, just name */}
          <span style={{
            color: '#FFFFFF',
            fontSize: 15,
            fontWeight: 700,
            textShadow: '0 1px 4px rgba(0,0,0,0.5)',
          }}>
            {reel.authorName || 'User'}
          </span>

          {/* Follow button — only if not self */}
          {!isSelf && (
            <button
              onClick={(e) => { e.stopPropagation(); onFollow(); }}
              style={{
                padding: '4px 16px',
                borderRadius: 9999,
                fontSize: 13,
                fontWeight: 700,
                cursor: 'pointer',
                border: isFollowing || isRequested ? '1px solid rgba(255,255,255,0.5)' : 'none',
                background: isFollowing || isRequested ? 'transparent' : '#FFFFFF',
                color: isFollowing || isRequested ? '#FFFFFF' : '#0F1419',
              }}
            >
              {isFollowing ? 'Following' : isRequested ? 'Requested' : 'Follow'}
            </button>
          )}
        </div>

        {/* View Post button — cylindrical, black text, white bg */}
        <button
          onClick={(e) => { e.stopPropagation(); onViewPost(); }}
          style={{
            width: '100%',
            padding: '12px 0',
            borderRadius: 9999,
            border: '1px solid rgba(255,255,255,0.3)',
            background: 'rgba(255, 255, 255, 0.95)',
            color: '#0F1419',
            fontSize: 15,
            fontWeight: 700,
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 6,
            backdropFilter: 'blur(8px)',
          }}
        >
          View Post →
        </button>

        {/* Instagram-style playback progress bar — below the View Post area */}
        <ReelScrubber videoRef={videoRef} progress={progress} onProgress={setProgress} />
      </div>

      {/* ── Right-side action bar: Like, Repost, Comment, Share, Mute ────────── */}
      <div
        style={{
          position: 'absolute',
          right: 12,
          bottom: 100,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          gap: 20,
          zIndex: 20,
        }}
      >
        {/* Like */}
        <button
          onClick={handleLike}
          style={{
            display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 3,
            background: 'none', border: 'none', cursor: 'pointer', padding: 0,
          }}
        >
          <div style={{
            width: 44, height: 44, borderRadius: '50%',
            background: 'rgba(0,0,0,0.45)', backdropFilter: 'blur(8px)',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            transition: 'transform 0.15s',
          }}>
            <Heart
              style={{
                width: 22, height: 22,
                color: engagement.isLiked ? '#F91880' : '#FFFFFF',
                fill: engagement.isLiked ? '#F91880' : 'none',
                transition: 'color 0.15s, fill 0.15s',
                strokeWidth: 2,
              }}
            />
          </div>
          <span style={{ fontSize: 11, fontWeight: 700, color: '#FFFFFF', textShadow: '0 1px 3px rgba(0,0,0,0.7)' }}>
            {engagement.likes > 0 ? (engagement.likes >= 1000 ? `${(engagement.likes / 1000).toFixed(1)}k` : engagement.likes) : ''}
          </span>
        </button>

        {/* Repost */}
        <button
          onClick={handleRepost}
          style={{
            display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 3,
            background: 'none', border: 'none', cursor: 'pointer', padding: 0,
          }}
        >
          <div style={{
            width: 44, height: 44, borderRadius: '50%',
            background: 'rgba(0,0,0,0.45)', backdropFilter: 'blur(8px)',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
          }}>
            <Repeat2
              style={{
                width: 22, height: 22,
                color: engagement.isReposted ? '#00BA7C' : '#FFFFFF',
                strokeWidth: 2,
                transition: 'color 0.15s',
              }}
            />
          </div>
          <span style={{ fontSize: 11, fontWeight: 700, color: '#FFFFFF', textShadow: '0 1px 3px rgba(0,0,0,0.7)' }}>
            {engagement.reposts > 0 ? (engagement.reposts >= 1000 ? `${(engagement.reposts / 1000).toFixed(1)}k` : engagement.reposts) : ''}
          </span>
        </button>

        {/* Comments — navigates to post detail and scrolls to comments */}
        <button
          onClick={(e) => { e.stopPropagation(); onViewPost(true); }}
          style={{
            display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 3,
            background: 'none', border: 'none', cursor: 'pointer', padding: 0,
          }}
        >
          <div style={{
            width: 44, height: 44, borderRadius: '50%',
            background: 'rgba(0,0,0,0.45)', backdropFilter: 'blur(8px)',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
          }}>
            <ReplyIcon style={{ width: 22, height: 22, color: '#FFFFFF', strokeWidth: 2 }} />
          </div>
          <span style={{ fontSize: 11, fontWeight: 700, color: '#FFFFFF', textShadow: '0 1px 3px rgba(0,0,0,0.7)' }}>
            {engagement.comments > 0 ? (engagement.comments >= 1000 ? `${(engagement.comments / 1000).toFixed(1)}k` : engagement.comments) : ''}
          </span>
        </button>

        {/* Share */}
        <button
          onClick={handleShare}
          style={{
            display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 3,
            background: 'none', border: 'none', cursor: 'pointer', padding: 0,
          }}
        >
          <div style={{
            width: 44, height: 44, borderRadius: '50%',
            background: 'rgba(0,0,0,0.45)', backdropFilter: 'blur(8px)',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
          }}>
            <Share2 style={{ width: 22, height: 22, color: '#FFFFFF', strokeWidth: 2 }} />
          </div>
        </button>
        {/* The open dialog pauses this reel (and resumes it on close) itself —
            P-e: nothing else plays while the Send screen is up. */}
        <SendPostDialog
          open={sendOpen}
          onClose={() => setSendOpen(false)}
          post={{
            id: reel.id,
            media: reel.video ?? reel.mediaUrl ?? reel.media,
            mediaType: 'video',
            mediaMeta: reel.mediaMeta,
            content: reel.content,
            authorHandle: reel.authorHandle,
            authorAvatar: reel.authorAvatar,
          }}
        />

        {/* Mute/Unmute */}
        <button
          onClick={(e) => {
            e.stopPropagation();
            if (isMuted) {
              handleUnmute(e);
            } else {
              if (videoRef.current) videoRef.current.muted = true;
              setIsMuted(true);
            }
          }}
          style={{
            display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 3,
            background: 'none', border: 'none', cursor: 'pointer', padding: 0,
          }}
        >
          <div style={{
            width: 44, height: 44, borderRadius: '50%',
            background: 'rgba(0,0,0,0.45)', backdropFilter: 'blur(8px)',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
          }}>
            {isMuted
              ? <VolumeX style={{ width: 22, height: 22, color: '#FFFFFF', strokeWidth: 2 }} />
              : <Volume2 style={{ width: 22, height: 22, color: '#FFFFFF', strokeWidth: 2 }} />
            }
          </div>
        </button>
      </div>
    </div>
  );
}


function apiPostToReel(post: Post, video: string): Reel {
  return {
    id: post.id,
    authorName: post.authorName || 'User',
    authorHandle: post.authorHandle || 'user',
    authorId: post.userId,
    authorAvatar: post.authorAvatar ?? null,
    content: post.content,
    video,
    mediaType: 'video',
    mediaMeta: post.mediaMeta,
    likes: post.likes,
    reposts: post.reposts,
    comments: post.comments,
    timestamp: post.timestamp,
  };
}

type ReelSlot = Slot<Reel>;

/** How many slots either side of the one on screen keep a <video> mounted. */
const NEAR_SLOTS = 2;

export default function Videos() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [searchParams] = useSearchParams();
  // Deep link (a feed video, a Search grid tile): /videos?post=<id> opens on
  // that clip, then carries on with the stream.
  const requestedPostId = searchParams.get('post');

  const [currentIndex, setCurrentIndex] = useState(0);
  const containerRef = useRef<HTMLDivElement>(null);

  // The tab title (this page has no <SEO>: its history.replaceState would wipe
  // the router state). Put back on the way out so "Clips" doesn't linger.
  useEffect(() => {
    const previous = document.title;
    document.title = 'Clips | Lokips';
    return () => {
      document.title = previous;
    };
  }, []);

  // The only source: the server's Clips stream (client spec 2026-09-30) —
  // unwatched clips first, in a random order, never the same account twice
  // in a row (the server spaces them, across pages too), then replays once
  // nothing unwatched is left, lap after lap. It is continuous: the next page
  // loads as the viewer nears the end. Nothing is merged in from the social
  // feed or local storage — extra items would break that ordering.
  const [streamSlots, setStreamSlots] = useState<ReelSlot[]>([]);
  const [streamSettled, setStreamSettled] = useState(false);
  const videoCursor = useRef<string | null>(null);
  const loadingMoreVideos = useRef(false);

  const fetchVideoPage = useCallback(async (cursor?: string) => {
    const page = await fetchFeed({ contentType: 'video', limit: 20, cursor });
    videoCursor.current = page.nextCursor;
    const out: ReelSlot[] = [];
    for (const p of page.posts) {
      const v = apiPostVideoUrl(p);
      if (v) out.push(toReelSlot(apiPostToReel(p, v)));
    }
    return out;
  }, []);

  useEffect(() => {
    let cancelled = false;
    fetchVideoPage()
      .then((out) => {
        if (!cancelled) setStreamSlots(out);
      })
      .catch(() => {
        /* offline / error: the empty state offers nothing to play */
      })
      .finally(() => {
        if (!cancelled) setStreamSettled(true);
      });
    return () => {
      cancelled = true;
    };
  }, [fetchVideoPage]);

  // The deep-linked clip, fetched directly (in parallel with the stream) so it
  // is always the first slot — whether or not the stream's first page has it.
  const [deepLink, setDeepLink] = useState<ReelSlot | null>(null);
  const [deepLinkSettled, setDeepLinkSettled] = useState(!requestedPostId);
  // Why the requested clip can't play. A shared clip that was deleted, or that
  // this viewer may not see, used to fall through to the general stream — so
  // tapping a share card silently played some other clip (P-j). `gone` says
  // so; any other failure (offline…) offers a retry.
  const [deepLinkProblem, setDeepLinkProblem] = useState<{ gone: boolean; message: string } | null>(null);
  const [deepLinkAttempt, setDeepLinkAttempt] = useState(0);
  useEffect(() => {
    if (!requestedPostId) {
      setDeepLink(null);
      setDeepLinkProblem(null);
      setDeepLinkSettled(true);
      return;
    }
    let cancelled = false;
    setDeepLinkSettled(false);
    setDeepLinkProblem(null);
    fetchPost(requestedPostId)
      .then((post) => {
        if (cancelled) return;
        const v = apiPostVideoUrl(post);
        setDeepLink(v ? toReelSlot(apiPostToReel(post, v)) : null);
        if (!v) setDeepLinkProblem({ gone: true, message: POST_UNAVAILABLE });
      })
      .catch((err) => {
        if (cancelled) return;
        setDeepLink(null);
        const gone = err instanceof ApiError && [403, 404, 410].includes(err.status);
        setDeepLinkProblem({ gone, message: gone ? POST_UNAVAILABLE : friendlyErrorMessage(err, "Couldn't load this clip.") });
      })
      .finally(() => {
        if (!cancelled) setDeepLinkSettled(true);
      });
    return () => {
      cancelled = true;
    };
  }, [requestedPostId, deepLinkAttempt]);

  const reels = useMemo(() => buildReelList(deepLink, streamSlots), [deepLink, streamSlots]);
  // Nothing renders until both have settled, so the first clip to play is the
  // right one (and "No Clips Yet" never flashes before the list arrives).
  const hasLoaded = streamSettled && deepLinkSettled;

  // Continuous scrolling: fetch the next page when the viewer is 3 slots from
  // the end. Appended as new slots even when they repeat earlier clips (a new lap).
  useEffect(() => {
    if (!videoCursor.current || loadingMoreVideos.current) return;
    if (reels.length === 0 || currentIndex < reels.length - 3) return;
    loadingMoreVideos.current = true;
    fetchVideoPage(videoCursor.current)
      .then((more) => setStreamSlots((prev) => [...prev, ...more]))
      .catch(() => {})
      .finally(() => {
        loadingMoreVideos.current = false;
      });
  }, [currentIndex, reels.length, fetchVideoPage]);

  // The slot the viewer should be looking at: the deep-linked clip until they
  // scroll, then whatever they scrolled to. Tracked by slot key — never by
  // index (the list can still change around it) and never by post id (a later
  // lap holds another slot with the same id, and jumping to the first copy
  // sent the viewer back up the list).
  const targetKeyRef = useRef<string | null>(null);
  useEffect(() => {
    targetKeyRef.current = deepLink?.key ?? null;
  }, [deepLink]);
  useEffect(() => {
    // Not until the reels are actually rendered: while the spinner shows, the
    // container has nothing to scroll and the jump clamps to 0.
    if (!hasLoaded || reels.length === 0 || !targetKeyRef.current) return;
    const index = reels.findIndex((r) => r.key === targetKeyRef.current);
    if (index < 0) return;
    if (index !== currentIndex) setCurrentIndex(index);
    const el = containerRef.current;
    if (!el) return;
    const top = index * el.clientHeight;
    if (Math.abs(el.scrollTop - top) < 1) return;
    // Jump (not smooth-scroll) so the user lands on the video immediately.
    const previous = el.style.scrollBehavior;
    el.style.scrollBehavior = 'auto';
    el.scrollTop = top;
    el.style.scrollBehavior = previous;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasLoaded, reels]);

  // Handle vertical swipe/scroll
  function handleScroll() {
    if (!containerRef.current) return;
    const scrollTop = containerRef.current.scrollTop;
    const reelHeight = containerRef.current.clientHeight;
    const newIndex = Math.round(scrollTop / reelHeight);
    if (newIndex !== currentIndex && newIndex >= 0 && newIndex < reels.length) {
      setCurrentIndex(newIndex);
      targetKeyRef.current = reels[newIndex]?.key ?? null;
    }
  }

  // Navigate to post view — optionally scroll to comments section
  function viewPost(postId: string, scrollToComments = false) {
    const hash = scrollToComments ? '&scrollTo=comments' : '';
    navigate(`/social?post=${postId}${hash}`);
  }

  // Follow / unfollow the reel's author through the API. This used to edit the
  // cached user in localStorage only — the server never heard of it, yet the
  // profile then read "Following" from that cache (B7). The signed-in user's
  // followingList now follows the API (lib/api/follows announces each change).
  const [requested, setRequested] = useState<Set<string>>(() => new Set());
  const followBusy = useRef<Set<string>>(new Set());
  async function toggleFollow(userId: string) {
    if (!user || followBusy.current.has(userId)) return;
    followBusy.current.add(userId);
    try {
      if (isFollowing(userId) || requested.has(userId)) {
        await unfollowUserApi(userId);
        setRequested((prev) => { const next = new Set(prev); next.delete(userId); return next; });
      } else {
        const r = await followUserApi(userId);
        if (r.pending) setRequested((prev) => new Set(prev).add(userId));
      }
    } catch (e) {
      toast.error(apiErrorMessage(e));
    } finally {
      followBusy.current.delete(userId);
    }
  }

  // "Still loading" = the stream's first page (and the deep-linked clip, if
  // any) hasn't settled yet.
  const isVideosLoading = !hasLoaded;

  function isFollowing(userId: string): boolean {
    return !!user?.followingList?.includes(userId);
  }

  return (
    <div className="videos-page-wrapper" style={{ width: '100%', height: '100vh', overflow: 'hidden', background: '#000000' }}>
      <div
        ref={containerRef}
        onScroll={handleScroll}
        className="reels-container"
        style={{
          height: '100vh',
          overflowY: 'scroll',
          scrollSnapType: 'y mandatory',
          scrollBehavior: 'smooth',
          background: '#000000',
          position: 'relative',
        }}
      >
        {/* Three distinct states, in order:
              1. not settled yet (first page / deep-linked clip) → spinner
              2. settled AND genuinely empty                     → empty state
              3. otherwise                                       → the reels
            Gating (2) on settling is what stops "No Clips Yet" flashing for
            a frame before the list arrives. */}
        {isVideosLoading ? (
          <div style={{
            height: '100vh',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}>
            <div
              style={{
                width: 40,
                height: 40,
                border: '3px solid rgba(255,255,255,0.25)',
                borderTopColor: '#FFFFFF',
                borderRadius: '50%',
                animation: 'lokips-reels-spin 0.8s linear infinite',
              }}
            />
            <style>{`@keyframes lokips-reels-spin { to { transform: rotate(360deg); } }`}</style>
          </div>
        ) : deepLinkProblem ? (
          <div
            role="alert"
            style={{
              height: '100vh',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 16,
              color: '#FFFFFF',
              padding: 24,
              textAlign: 'center',
            }}
          >
            <p style={{ fontSize: 18, fontWeight: 700 }}>{deepLinkProblem.message}</p>
            <div style={{ display: 'flex', gap: 12 }}>
              {!deepLinkProblem.gone && (
                <button
                  onClick={() => setDeepLinkAttempt((n) => n + 1)}
                  style={{ padding: '10px 20px', borderRadius: 9999, background: '#FFFFFF', color: '#0F1419', fontWeight: 700, border: 'none', cursor: 'pointer' }}
                >
                  Try again
                </button>
              )}
              {/* An explicit choice, never a silent fallback to other clips. */}
              <button
                onClick={() => navigate(ROUTE_PATHS.VIDEOS, { replace: true })}
                style={{ padding: '10px 20px', borderRadius: 9999, background: 'rgba(255,255,255,0.15)', color: '#FFFFFF', fontWeight: 700, border: '1px solid rgba(255,255,255,0.35)', cursor: 'pointer' }}
              >
                Watch other clips
              </button>
            </div>
          </div>
        ) : reels.length === 0 ? (
          <div style={{
            height: '100vh',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            color: '#FFFFFF',
            padding: 20,
            textAlign: 'center',
          }}>
            <div style={{ fontSize: 64, marginBottom: 16 }}>🎬</div>
            <h2 style={{ fontSize: 24, fontWeight: 700, marginBottom: 8 }}>No Clips Yet</h2>
            <p style={{ fontSize: 15, color: 'rgba(255,255,255,0.7)' }}>
              When people post videos on the Social feed, they'll appear here as clips.
            </p>
          </div>
        ) : (
          reels.map(({ key, reel }, index) => (
            <ReelItem
              key={key}
              reel={reel}
              isActive={index === currentIndex}
              isNear={Math.abs(index - currentIndex) <= NEAR_SLOTS}
              currentUserId={user?.id || ''}
              isFollowing={isFollowing(reel.authorId)}
              isRequested={requested.has(reel.authorId)}
              onFollow={() => { void toggleFollow(reel.authorId); }}
              onViewPost={(scrollToComments) => viewPost(reel.id, scrollToComments)}
              onBack={() => navigate(-1)}
            />
          ))
        )}


        {/* Back button — top left. Only rendered for the loading/empty states:
            each ReelItem carries its own back button, so rendering this one too
            stacked two identical buttons on the first reel (and, being inside
            the scroll container, it scrolled out of view on later reels). */}
        {(reels.length === 0 || deepLinkProblem) && (
          <button
            onClick={() => navigate(-1)}
            style={{
              position: 'absolute',
              top: 16,
              left: 16,
              background: 'rgba(0,0,0,0.5)',
              border: 'none',
              borderRadius: '50%',
              width: 40,
              height: 40,
              color: '#FFFFFF',
              cursor: 'pointer',
              zIndex: 100,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              backdropFilter: 'blur(8px)',
            }}
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
        )}
      </div>
    </div>
  );
}