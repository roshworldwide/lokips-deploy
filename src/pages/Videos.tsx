import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowLeft, Volume2, VolumeX, Play, Heart, Repeat2, MessageSquare, Share2 } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { usePostDistribution } from '@/contexts/PostDistributionContext';
import { fetchPost, fetchFeed } from '@/lib/api/posts';
import { reelImpressions } from '@/lib/impressions';
import { spaceReelAuthors } from '@/lib/reelOrder';
import type { Post } from '@/lib/index';
import { VideoScrubber } from '@/components/feed/VideoScrubber';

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
  likes?: number;
  reposts?: number;
  comments?: number;
  createdAt?: string | number;
  timestamp?: string;
}

/**
 * A reel's place in the list. The id alone can't be the key (React's, or the
 * impression's): once every unseen video has been served, the video feed
 * carries on with already-seen ones, so the same video can come round again
 * in one session, and each time round is a showing of its own.
 */
type ReelSlot = Reel & { slotKey: string };

/** Video-feed page size (the feed keeps paging with its cursor). */
const VIDEO_PAGE_SIZE = 20;
/** Fetch the next page once fewer than this many reels are left below the current one. */
const PREFETCH_AHEAD = 3;
/** Reels further than this from the current one render as empty placeholders (no <video>). */
const RENDER_WINDOW = 2;
/** How long a reel must stay the current one before it counts as seen. */
const IMPRESSION_DWELL_MS = 500;
/** First wait before retrying a failed (or empty) video-feed page; doubles each time, up to the cap. */
const VIDEO_RETRY_BASE_MS = 1_000;
const VIDEO_RETRY_MAX_MS = 30_000;
/** How long a deep link waits for its post before the list is shown without it. */
const DEEP_LINK_WAIT_MS = 8_000;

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
  reel: ReelSlot;
  isActive: boolean;
  currentUserId: string;
  isFollowing: boolean;
  onFollow: () => void;
  onViewPost: (scrollToComments?: boolean) => void;
  onBack: () => void;
}

function ReelItem({ reel, isActive, currentUserId, isFollowing, onFollow, onViewPost, onBack }: ReelItemProps) {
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
  // A drag on that bar pauses the video; the Play overlay stays hidden meanwhile.
  const [isScrubbing, setIsScrubbing] = useState(false);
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

  const handleShare = useCallback((e: React.MouseEvent) => {
    e.stopPropagation();
    const shareUrl = `${window.location.origin}${window.location.pathname}#/social?post=${reel.id}`;
    if (navigator.share) {
      navigator.share({ title: reel.content || 'Check this video', url: shareUrl }).catch(() => {});
    } else {
      navigator.clipboard?.writeText(shareUrl).then(() => {
        // Brief visual feedback handled by CSS flash
      }).catch(() => {});
    }
  }, [reel.id, reel.content]);
  


  // Auto-play when active, pause when not. Reels play WITH sound by default;
  // browsers may block unmuted autoplay (NotAllowedError), so fall back to
  // muted playback and surface a "Tap to unmute" affordance. Once the user has
  // interacted with the page, unmuted play() succeeds again, so subsequent
  // reels automatically come back with sound.
  useEffect(() => {
    const v = videoRef.current;
    if (!v) return;
    if (isActive) {
      v.muted = false;
      setIsMuted(false);
      v.play()
        .then(() => setShowUnmuteHint(false))
        .catch(() => {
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
  }, [isActive]);

  // Same impression the feed card logs — video views reach Revenue, and the
  // server treats the video as seen (it puts unseen videos first). Once per
  // slot, retried if the server doesn't take it, and only after the reel has
  // been the current one for a moment, so a reel swiped straight past doesn't
  // count. Per slot, not per video: a video that comes round again (a repeat
  // slot) reports again, which moves it to the back of the least-recently-
  // shown queue; reported once per video, every rewatch lap would come back
  // in the same order.
  useEffect(() => {
    if (!isActive || reelImpressions.has(reel.slotKey)) return;
    const t = window.setTimeout(() => {
      reelImpressions.report(reel.id, reel.slotKey);
    }, IMPRESSION_DWELL_MS);
    return () => window.clearTimeout(t);
  }, [isActive, reel.id, reel.slotKey]);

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
      data-reel-id={reel.id}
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

      {/* Video — always render, show graceful overlay for expired blob URLs */}
      <>
        <video
          ref={videoRef}
          src={videoUrl}
          autoPlay
          loop
          muted={isMuted}
          playsInline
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
            objectFit: 'cover',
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


      {/* Play affordance — element is paused (tap-paused or autoplay blocked) */}
      {isActive && isPaused && !isScrubbing && !isLoading && !videoError && (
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
                border: isFollowing ? '1px solid rgba(255,255,255,0.5)' : 'none',
                background: isFollowing ? 'transparent' : '#FFFFFF',
                color: isFollowing ? '#FFFFFF' : '#0F1419',
              }}
            >
              {isFollowing ? 'Following' : 'Follow'}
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

        {/* Instagram-style progress bar below the View Post area — tap or
            drag along it to move through the video. */}
        <VideoScrubber
          videoRef={videoRef}
          progress={progress}
          onSeek={setProgress}
          onScrubbingChange={setIsScrubbing}
        />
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
            <MessageSquare style={{ width: 22, height: 22, color: '#FFFFFF', strokeWidth: 2 }} />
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


/**
 * Video files the server's video test (VIDEO_SQL in posts.routes.ts) looks
 * for: a post is a video post when its media_type is 'video' OR any of its
 * media names one of these.
 */
const SERVER_VIDEO_URL = /\.(mp4|mov|m4v|webm|avi)/i;

/**
 * The playable URL of an API post, or null when it isn't a video post.
 * Scans ALL of its media like the server does, so a mixed photo + video post
 * the server put in the video feed (and spaced the authors around) isn't
 * dropped here, which would put two of one account's reels together.
 * A named video file wins over the first item: a post tagged 'video' can
 * list its cover photo first (['cover.jpg', 'clip.mp4']).
 */
function apiPostVideoUrl(post: Post): string | null {
  const anyPost = post as unknown as { videos?: string[]; media?: string | string[]; mediaType?: string };
  const present = (list: unknown[]): string[] =>
    list.filter((m): m is string => typeof m === 'string' && m.length > 0);
  const videos = present(Array.isArray(anyPost.videos) ? anyPost.videos : []);
  const media = present(Array.isArray(anyPost.media) ? anyPost.media : [anyPost.media]);
  const named = [...videos, ...media].find(
    (m) => SERVER_VIDEO_URL.test(m) || /\.ogg(\?|$)/i.test(m) || m.startsWith('data:video/'),
  );
  if (named) return named;
  if (videos[0]) return videos[0];
  if (media.length === 0) return null;
  if (anyPost.mediaType === 'video') return media[0];
  return media.find((m) => m.includes('video')) ?? null;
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
    likes: post.likes,
    reposts: post.reposts,
    comments: post.comments,
    timestamp: post.timestamp,
  };
}

/** The playable reels of a video-feed page, in the server's order, each with a unique slot key. */
function toReelSlots(posts: Post[], seenCount: Map<string, number>): ReelSlot[] {
  const out: ReelSlot[] = [];
  for (const p of posts) {
    const v = apiPostVideoUrl(p);
    if (!v) continue;
    const n = seenCount.get(p.id) ?? 0;
    seenCount.set(p.id, n + 1);
    out.push({ ...apiPostToReel(p, v), slotKey: n === 0 ? p.id : `${p.id}~${n}` });
  }
  return out;
}

export default function Videos() {
  const [searchParams] = useSearchParams();
  // Deep link from the social feed: /videos?post=<id> opens on it. A new
  // deep link is a new session (fresh list, pinned on the new video).
  const requestedPostId = searchParams.get('post');
  return <VideosSession key={requestedPostId ?? ''} requestedPostId={requestedPostId} />;
}

function VideosSession({ requestedPostId }: { requestedPostId: string | null }) {
  const navigate = useNavigate();
  const { user } = useAuth();

  const { posts: apiPosts, isLoading: feedLoading } = usePostDistribution();
  const [reels, setReels] = useState<ReelSlot[]>([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  // `false` until the first load pass has actually run. Without this the empty
  // state renders on the very first paint (reels still []) and flashes
  // "No Videos Yet" before the list arrives.
  const [hasLoaded, setHasLoaded] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);
  // A new session reports every video it shows again, including ones seen in
  // an earlier session in this tab: once nothing unseen is left the server
  // serves the least recently shown first, which only works if showing a
  // video again moves it to the back of that queue. (Runs before any reel
  // renders: the first render is the loading spinner.)
  useEffect(() => {
    reelImpressions.reset();
  }, []);

  // PRIMARY source: the video feed, ordered server-side — unseen videos first
  // in a random order, one account's videos kept apart — and paged with its
  // cursor as the viewer scrolls (continuous scrolling). Shown in the order
  // the server sends it.
  const [videoFeedReels, setVideoFeedReels] = useState<ReelSlot[]>([]);
  const [videoFeedSettled, setVideoFeedSettled] = useState(false);
  // More to fetch: the first page hasn't arrived yet, or the server sent a cursor.
  const [videoHasMore, setVideoHasMore] = useState(true);
  // The first page failed: the fallback reels are shown meanwhile, and stay.
  const [videoFirstFailed, setVideoFirstFailed] = useState(false);
  // Bumped when a failed (or empty) page is due for another try.
  const [videoRetryTick, setVideoRetryTick] = useState(0);
  const videoStartedRef = useRef(false);
  const videoCursorRef = useRef<string | null>(null);
  const videoLoadingRef = useRef(false);
  const videoFailuresRef = useRef(0);
  const videoRetryTimerRef = useRef<number | null>(null);
  const slotCountRef = useRef(new Map<string, number>());
  useEffect(
    () => () => {
      if (videoRetryTimerRef.current !== null) window.clearTimeout(videoRetryTimerRef.current);
    },
    [],
  );

  // A failed or empty page is tried again after a backoff, so a network blip
  // near the end of the list doesn't stop the scrolling for good.
  const scheduleVideoRetry = useCallback(() => {
    if (videoRetryTimerRef.current !== null) return;
    const delay = Math.min(VIDEO_RETRY_MAX_MS, VIDEO_RETRY_BASE_MS * 2 ** videoFailuresRef.current);
    videoFailuresRef.current += 1;
    videoRetryTimerRef.current = window.setTimeout(() => {
      videoRetryTimerRef.current = null;
      setVideoRetryTick((t) => t + 1);
    }, delay);
  }, []);

  // The first page, or the next one with the cursor, appended as sent.
  const loadVideoPage = useCallback(async () => {
    if (videoLoadingRef.current) return;
    if (videoStartedRef.current && !videoCursorRef.current) return;
    videoLoadingRef.current = true;
    try {
      let added: ReelSlot[] = [];
      // A page with nothing playable on it shouldn't stall the scroll.
      for (let attempt = 0; attempt < 3 && added.length === 0; attempt++) {
        const cursor = videoCursorRef.current;
        if (videoStartedRef.current && !cursor) break;
        const page = await fetchFeed(
          cursor
            ? { contentType: 'video', cursor, limit: VIDEO_PAGE_SIZE }
            : { contentType: 'video', limit: VIDEO_PAGE_SIZE },
        );
        if (!mountedRef.current) return;
        videoStartedRef.current = true;
        videoCursorRef.current = page.nextCursor;
        added = toReelSlots(page.posts, slotCountRef.current);
      }
      setVideoHasMore(!!videoCursorRef.current);
      if (added.length > 0) {
        videoFailuresRef.current = 0;
        setVideoFeedReels((prev) => [...prev, ...added]);
      } else if (videoCursorRef.current) {
        scheduleVideoRetry();
      }
    } catch {
      if (!mountedRef.current) return;
      // Offline / error: keep the cursor (or the first request) for the retry.
      // If it was the first page, the merge below shows the mixed-feed + local
      // fallbacks meanwhile, so the page degrades instead of going empty.
      if (!videoStartedRef.current) setVideoFirstFailed(true);
      scheduleVideoRetry();
    } finally {
      videoLoadingRef.current = false;
      if (mountedRef.current) setVideoFeedSettled(true);
    }
  }, [scheduleVideoRetry]);

  useEffect(() => {
    void loadVideoPage();
  }, [loadVideoPage]);

  // Fallback: video posts already present in the mixed social feed.
  const apiReels = useMemo<Reel[]>(() => {
    const out: Reel[] = [];
    for (const p of apiPosts) {
      const v = apiPostVideoUrl(p);
      if (v) out.push(apiPostToReel(p, v));
    }
    return out;
  }, [apiPosts]);

  // ── Deep link ──────────────────────────────────────────────────────────────
  // The requested video is pinned first, ahead of the video feed, for the
  // whole session: it never drops out of the list or gets replaced by another
  // reel while it loads. The list isn't shown until it's known (or given up
  // on), so no other reel autoplays or counts as seen in the meantime.
  const [deepLinkReel, setDeepLinkReel] = useState<Reel | null>(null);
  const [deepLinkSettled, setDeepLinkSettled] = useState(!requestedPostId);
  // The post fetched by id: `null` while in flight, `{ reel: null }` if it
  // couldn't be fetched or isn't a video.
  const [deepLinkFetched, setDeepLinkFetched] = useState<{ reel: Reel | null } | null>(null);
  const deepLinkSettledRef = useRef(!requestedPostId);
  const deepLinkFetchRef = useRef(false);
  const settleDeepLink = useCallback((reel: Reel | null) => {
    if (deepLinkSettledRef.current) return;
    deepLinkSettledRef.current = true;
    if (reel) setDeepLinkReel(reel);
    setDeepLinkSettled(true);
  }, []);
  useEffect(() => {
    if (!requestedPostId || deepLinkSettled) return;
    // Already on hand: the social feed it was tapped in, or a video page.
    const known =
      apiReels.find((r) => r.id === requestedPostId) ?? videoFeedReels.find((r) => r.id === requestedPostId);
    if (known) {
      settleDeepLink(known);
      return;
    }
    if (deepLinkFetched) {
      // Not fetchable (gone / not a video): the first video page may still
      // have it, so give up only once that has arrived.
      if (deepLinkFetched.reel) settleDeepLink(deepLinkFetched.reel);
      else if (videoFeedSettled) settleDeepLink(null);
      return;
    }
    if (deepLinkFetchRef.current) return;
    deepLinkFetchRef.current = true;
    void (async () => {
      let reel: Reel | null = null;
      try {
        const post = await fetchPost(requestedPostId);
        const v = apiPostVideoUrl(post);
        if (v) reel = apiPostToReel(post, v);
      } catch {
        /* post gone / not a video — fall through to the normal list */
      }
      if (mountedRef.current) setDeepLinkFetched({ reel });
    })();
  }, [requestedPostId, deepLinkSettled, deepLinkFetched, apiReels, videoFeedReels, videoFeedSettled, settleDeepLink]);
  // Don't hold the page on a slow request forever.
  useEffect(() => {
    if (!requestedPostId) return;
    const t = window.setTimeout(() => settleDeepLink(null), DEEP_LINK_WAIT_MS);
    return () => window.clearTimeout(t);
  }, [requestedPostId, settleDeepLink]);

  // Slot keys already laid out on screen, in order (see spaceReelAuthors).
  const placedKeysRef = useRef<string[] | null>(null);

  // Load video posts — extracted so it can be called on mount AND on post changes
  const loadReels = useCallback(() => {
    // Also removes demo reels an older build seeded into localStorage.
    const allPosts = purgeLegacyDemoReels(JSON.parse(localStorage.getItem('lokips_all_posts') || '[]'));

    // Filter posts that have video media
    const videoPosts = allPosts.filter((post: any) =>
      post.video ||
      post.mediaType === 'video' ||
      // Check videos[] array (set by PostCreationModal)
      (Array.isArray(post.videos) && post.videos.length > 0 && post.videos[0]) ||
      (post.media && (
        (Array.isArray(post.media) && post.media.length > 0 && post.media[0]?.startsWith('data:video/')) ||
        (typeof post.media === 'string' && (post.media.startsWith('data:video/') || post.media.includes('.mp4')))
      )) ||
      (post.mediaUrl && (
        post.mediaUrl.endsWith('.mp4') ||
        post.mediaUrl.endsWith('.webm') ||
        post.mediaUrl.endsWith('.mov') ||
        post.mediaUrl.includes('video') ||
        post.mediaUrl.startsWith('data:video/')
      ))
    );

    // Map userId → authorId for real video posts
    const mappedVideoPosts = videoPosts.map((post: any) => ({
      ...post,
      authorId: post.userId || post.authorId,
    }));

    // Real posts only — no demo filler.
    const combined: ReelSlot[] = [];
    const slotKeys = new Set<string>();
    const ids = new Set<string>();
    const add = (r: ReelSlot) => {
      if (slotKeys.has(r.slotKey)) return;
      slotKeys.add(r.slotKey);
      ids.add(r.id);
      combined.push(r);
    };
    if (deepLinkReel) add({ ...deepLinkReel, slotKey: deepLinkReel.id });
    // The video feed exactly as the server ordered it (never re-sorted, so one
    // account's videos stay apart). The deep-linked reel is already on top,
    // so its first copy here (same slot key) is dropped instead of playing twice.
    for (const r of videoFeedReels) add(r);
    // Then any other videos from the mixed feed and locally-cached user
    // videos — only once the video feed has nothing more to page (or its
    // first page failed), so they never land between its pages.
    if (!videoHasMore || videoFirstFailed) {
      for (const r of [...apiReels, ...(mappedVideoPosts as Reel[])]) {
        if (!r?.id || ids.has(r.id)) continue;
        add({ ...r, slotKey: r.id });
      }
    }

    // The joins above (the pinned reel, the dropped copy, the fallbacks) can
    // put one account twice in a row: swap in the next reel by another
    // account. Once the list is on screen, what's laid out keeps its place.
    const ready = videoFeedSettled && deepLinkSettled;
    const arranged = spaceReelAuthors(combined, placedKeysRef.current ?? []);
    if (ready) placedKeysRef.current = arranged.map((r) => r.slotKey);
    setReels(arranged);
    // Don't declare the list "loaded" until the video feed settled and the
    // deep-linked reel is known — otherwise another reel would play first.
    if (ready) setHasLoaded(true);
  }, [apiReels, deepLinkReel, deepLinkSettled, videoFeedReels, videoFeedSettled, videoFirstFailed, videoHasMore]);

  // Load on mount; reload when social feed posts change
  useEffect(() => {
    loadReels();
    window.addEventListener('lokips-posts-changed', loadReels);
    return () => window.removeEventListener('lokips-posts-changed', loadReels);
  }, [loadReels]);

  // The reel the viewer is on, tracked by slot key. The deep-linked reel is
  // first and the list only grows at the end, so this normally has nothing to
  // do. It jumps only if that reel's position in the list actually changed
  // (e.g. a fallback reel above it went away), never because a page landed
  // at the end, which would yank a swipe in progress back.
  const targetKeyRef = useRef<string | null>(null);
  useEffect(() => {
    if (!hasLoaded || reels.length === 0) return;
    const key = targetKeyRef.current;
    if (key === null) {
      targetKeyRef.current = reels[currentIndex]?.slotKey ?? null;
      return;
    }
    const index = reels.findIndex((r) => r.slotKey === key);
    if (index < 0 || index === currentIndex) return;
    setCurrentIndex(index);
    const el = containerRef.current;
    if (!el) return;
    // Jump (not smooth-scroll) so the user stays on the video.
    const previous = el.style.scrollBehavior;
    el.style.scrollBehavior = 'auto';
    el.scrollTop = index * el.clientHeight;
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
      targetKeyRef.current = reels[newIndex]?.slotKey ?? null;
    }
  }

  // Continuous scrolling: keep a few reels queued below the current one.
  // Also where a failed or empty page gets its retry (videoRetryTick), and
  // where a page that added only the pinned reel's copy (dropped) moves on.
  useEffect(() => {
    if (!hasLoaded || !videoHasMore) return;
    if (reels.length - 1 - currentIndex < PREFETCH_AHEAD) void loadVideoPage();
  }, [hasLoaded, videoHasMore, currentIndex, reels.length, videoFeedReels.length, videoRetryTick, loadVideoPage]);

  // Navigate to post view — optionally scroll to comments section
  function viewPost(postId: string, scrollToComments = false) {
    const hash = scrollToComments ? '&scrollTo=comments' : '';
    navigate(`/social?post=${postId}${hash}`);
  }

  // Follow/unfollow user
  function toggleFollow(userId: string) {
    if (!user) return;
    
    const currentUser = JSON.parse(localStorage.getItem('lokips_current_user') || '{}');
    const followingList = currentUser.followingList || [];
    
    if (followingList.includes(userId)) {
      currentUser.followingList = followingList.filter((id: string) => id !== userId);
    } else {
      currentUser.followingList = [...followingList, userId];
    }
    
    localStorage.setItem('lokips_current_user', JSON.stringify(currentUser));
    
    // Update in all users list
    const allUsers = JSON.parse(localStorage.getItem('lokips_all_users') || '[]');
    const userIndex = allUsers.findIndex((u: any) => u.id === currentUser.id);
    if (userIndex !== -1) {
      allUsers[userIndex] = currentUser;
      localStorage.setItem('lokips_all_users', JSON.stringify(allUsers));
    }
    
    // Force re-render
    setReels(prev => [...prev]);
  }

  // "Still loading" = we haven't run a load pass yet, OR the feed request that
  // supplies the real videos is still in flight and we have nothing to show.
  const isVideosLoading = !hasLoaded || (feedLoading && reels.length === 0);

  function isFollowing(userId: string): boolean {
    if (!user) return false;
    const currentUser = JSON.parse(localStorage.getItem('lokips_current_user') || '{}');
    const followingList = currentUser.followingList || [];
    return followingList.includes(userId);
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
              1. not loaded yet (or the feed is still fetching) → spinner
              2. loaded AND genuinely empty                     → empty state
              3. otherwise                                      → the reels
            Gating (2) on both flags is what stops "No Videos Yet" flashing for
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
            <h2 style={{ fontSize: 24, fontWeight: 700, marginBottom: 8 }}>No Videos Yet</h2>
            <p style={{ fontSize: 15, color: 'rgba(255,255,255,0.7)' }}>
              When users post videos on the Social feed, they'll appear here as reels.
            </p>
          </div>
        ) : (
          reels.map((reel, index) =>
            Math.abs(index - currentIndex) <= RENDER_WINDOW ? (
              <ReelItem
                key={reel.slotKey}
                reel={reel}
                isActive={index === currentIndex}
                currentUserId={user?.id || ''}
                isFollowing={isFollowing(reel.authorId)}
                onFollow={() => toggleFollow(reel.authorId)}
                onViewPost={(scrollToComments) => viewPost(reel.id, scrollToComments)}
                onBack={() => navigate(-1)}
              />
            ) : (
              // Far-off reels keep their full-height slot (so scroll-snap
              // positions hold) but no <video> — the list keeps growing as the
              // viewer scrolls.
              <div
                key={reel.slotKey}
                aria-hidden
                data-reel-id={reel.id}
                style={{ height: '100vh', width: '100%', scrollSnapAlign: 'start', background: '#000000' }}
              />
            ),
          )
        )}


        {/* Back button — top left. Only rendered for the loading/empty states:
            each ReelItem carries its own back button, so rendering this one too
            stacked two identical buttons on the first reel (and, being inside
            the scroll container, it scrolled out of view on later reels). */}
        {reels.length === 0 && (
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