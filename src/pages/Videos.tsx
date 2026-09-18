import { track } from '@/lib/analytics/analytics';
import { reportVideoProgress } from '@/lib/analytics/videoEvents';
import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowLeft, Volume2, VolumeX, Play, Heart, Repeat2, MessageSquare, Share2 } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { usePostDistribution } from '@/contexts/PostDistributionContext';
import { fetchPost, fetchFeed } from '@/lib/api/posts';
import type { Post } from '@/lib/index';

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

const LEGACY_DEMO_REEL_ID_PREFIX = 'reel-demo-';

function purgeLegacyDemoReels(allPosts: any[]): any[] {
  const cleaned = allPosts.filter(
    (p: any) => typeof p?.id !== 'string' || !p.id.startsWith(LEGACY_DEMO_REEL_ID_PREFIX),
  );
  if (cleaned.length !== allPosts.length) {
    try {
      localStorage.setItem('lokips_all_posts', JSON.stringify(cleaned));
    } catch {
    }
  }
  return cleaned;
}

interface ReelItemProps {
  reel: Reel;
  isActive: boolean;
  currentUserId: string;
  isFollowing: boolean;
  onFollow: () => void;
  onViewPost: (scrollToComments?: boolean) => void;
  onBack: () => void;
}

function ReelItem({ reel, isActive, currentUserId, isFollowing, onFollow, onViewPost, onBack }: ReelItemProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [isPaused, setIsPaused] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [showUnmuteHint, setShowUnmuteHint] = useState(false);
  const [videoError, setVideoError] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [progress, setProgress] = useState(0);
  const isSelf = reel.authorId === currentUserId;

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

  useEffect(() => {
    setEngagement(getInitialEngagement());
  }, [isActive, getInitialEngagement]);

  useEffect(() => {
    const onPostsChanged = () => setEngagement(getInitialEngagement());
    window.addEventListener('lokips-posts-changed', onPostsChanged);
    return () => window.removeEventListener('lokips-posts-changed', onPostsChanged);
  }, [getInitialEngagement]);

  const handleLike = useCallback((e: React.MouseEvent) => {
    e.stopPropagation();
    const currentUser = JSON.parse(localStorage.getItem('lokips_current_user') || 'null');
    if (!currentUser?.id) return;
    if (!engagement.isLiked) track('video_liked', { video_id: reel.id });
    const allPosts = JSON.parse(localStorage.getItem('lokips_all_posts') || '[]');
    const idx = allPosts.findIndex((p: any) => p.id === reel.id);
    if (idx === -1) {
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
      }).catch(() => {});
    }
  }, [reel.id, reel.content]);
  


  useEffect(() => {
    const v = videoRef.current;
    if (!v) return;
    if (isActive) {
      setIsPaused(false);
      v.muted = false;
      setIsMuted(false);
      v.play()
        .then(() => setShowUnmuteHint(false))
        .catch(() => {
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

  function handleTap(e: React.MouseEvent) {
    if ((e.target as HTMLElement).closest('button') || (e.target as HTMLElement).closest('a')) return;
    
    if (videoRef.current) {
      if (videoRef.current.paused) {
        videoRef.current.play();
        setIsPaused(false);
      } else {
        videoRef.current.pause();
        setIsPaused(true);
      }
    }
  }

  const getVideoUrl = useCallback(() => {
    const allPosts = JSON.parse(localStorage.getItem('lokips_all_posts') || '[]');
    const stored = allPosts.find((p: any) => p.id === reel.id);
    const src = stored || reel;
    if (src.video) return src.video as string;
    if (src.mediaUrl) return src.mediaUrl as string;
    if (Array.isArray(src.media) && (src.media as string[]).length > 0) return (src.media as string[])[0];
    if (typeof src.media === 'string' && src.media.length > 0) return src.media;
    if (Array.isArray(src.videos) && (src.videos as string[]).length > 0) return (src.videos as string[])[0];
    return '';
  }, [reel.id, reel.video, reel.mediaUrl, reel.media]);

  const videoUrl = getVideoUrl();

  return (
    <div
      onClick={handleTap}
      className="reel-item"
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
          onTimeUpdate={(e) => {
            const el = e.currentTarget;
            if (Number.isFinite(el.duration) && el.duration > 0) {
              setProgress(el.currentTime / el.duration);
              reportVideoProgress(reel.id, el.currentTime, el.duration);
            }
          }}
          onError={() => {
            console.warn('⚠️ Video load issue for reel:', reel.id, videoUrl.substring(0, 80));
            setIsLoading(false);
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


      {isPaused && (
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

      <div style={{
        position: 'absolute',
        bottom: 0,
        left: 0,
        right: 0,
        height: '40%',
        background: 'linear-gradient(transparent, rgba(0,0,0,0.8))',
        pointerEvents: 'none',
      }} />

      <div style={{
        position: 'absolute',
        bottom: 80,
        left: 16,
        right: 76,
        zIndex: 10,
      }}>
        <div style={{
          display: 'flex',
          alignItems: 'center',
          gap: 10,
          marginBottom: 16,
        }}>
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

          <span style={{
            color: '#FFFFFF',
            fontSize: 15,
            fontWeight: 700,
            textShadow: '0 1px 4px rgba(0,0,0,0.5)',
          }}>
            {reel.authorName || 'User'}
          </span>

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

        <div
          style={{
            marginTop: 12,
            height: 3,
            borderRadius: 2,
            background: 'rgba(255,255,255,0.35)',
            overflow: 'hidden',
          }}
        >
          <div
            style={{
              width: `${Math.min(100, Math.max(0, progress * 100))}%`,
              height: '100%',
              background: '#FFFFFF',
            }}
          />
        </div>
      </div>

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


function apiPostVideoUrl(post: Post): string | null {
  const anyPost = post as unknown as { videos?: string[]; media?: string | string[]; mediaType?: string };
  if (Array.isArray(anyPost.videos) && anyPost.videos[0]) return anyPost.videos[0];
  const media = anyPost.media;
  const first = Array.isArray(media) ? media[0] : media;
  if (!first) return null;
  const looksVideo =
    anyPost.mediaType === 'video' ||
    /\.(mp4|webm|ogg|mov)(\?|$)/i.test(first) ||
    first.startsWith('data:video/') ||
    first.includes('video');
  return looksVideo ? first : null;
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

export default function Videos() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [searchParams] = useSearchParams();
  const requestedPostId = searchParams.get('post');

  const { posts: apiPosts, isLoading: feedLoading } = usePostDistribution();
  const [reels, setReels] = useState<Reel[]>([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [hasLoaded, setHasLoaded] = useState(false);
  const [extraReel, setExtraReel] = useState<Reel | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  const [videoFeedReels, setVideoFeedReels] = useState<Reel[]>([]);
  const [videoFeedSettled, setVideoFeedSettled] = useState(false);
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const page = await fetchFeed({ contentType: 'video', limit: 20 });
        if (cancelled) return;
        const out: Reel[] = [];
        for (const p of page.posts) {
          const v = apiPostVideoUrl(p);
          if (v) out.push(apiPostToReel(p, v));
        }
        setVideoFeedReels(out);
      } catch {
      } finally {
        if (!cancelled) setVideoFeedSettled(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const apiReels = useMemo<Reel[]>(() => {
    const out: Reel[] = [];
    for (const p of apiPosts) {
      const v = apiPostVideoUrl(p);
      if (v) out.push(apiPostToReel(p, v));
    }
    return out;
  }, [apiPosts]);

  const loadReels = useCallback(() => {
    const allPosts = purgeLegacyDemoReels(JSON.parse(localStorage.getItem('lokips_all_posts') || '[]'));

    const videoPosts = allPosts.filter((post: any) =>
      post.video ||
      post.mediaType === 'video' ||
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

    const mappedVideoPosts = videoPosts.map((post: any) => ({
      ...post,
      authorId: post.userId || post.authorId,
    }));

    const seen = new Set<string>();
    const combined: Reel[] = [];
    const push = (r: Reel) => {
      if (!r?.id || seen.has(r.id)) return;
      seen.add(r.id);
      combined.push(r);
    };
    if (extraReel) push(extraReel);
    videoFeedReels.forEach(push);
    apiReels.forEach(push);
    (mappedVideoPosts as Reel[]).forEach(push);

    setReels(combined);
    if (videoFeedSettled) setHasLoaded(true);
  }, [apiReels, extraReel, videoFeedReels, videoFeedSettled]);

  useEffect(() => {
    loadReels();
    window.addEventListener('lokips-posts-changed', loadReels);
    return () => window.removeEventListener('lokips-posts-changed', loadReels);
  }, [loadReels]);

  useEffect(() => {
    if (!requestedPostId) return;
    if (reels.some((r) => r.id === requestedPostId)) return;
    if (extraReel?.id === requestedPostId) return;
    let cancelled = false;
    void (async () => {
      try {
        const post = await fetchPost(requestedPostId);
        const v = apiPostVideoUrl(post);
        if (!cancelled && v) setExtraReel(apiPostToReel(post, v));
      } catch {
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [requestedPostId, reels, extraReel]);

  const positionedForRef = useRef<string | null>(null);
  useEffect(() => {
    if (!requestedPostId || reels.length === 0) return;
    if (positionedForRef.current === requestedPostId) return;
    const index = reels.findIndex((r) => r.id === requestedPostId);
    if (index < 0) return;
    positionedForRef.current = requestedPostId;
    setCurrentIndex(index);
    requestAnimationFrame(() => {
      const el = containerRef.current;
      if (!el) return;
      const previous = el.style.scrollBehavior;
      el.style.scrollBehavior = 'auto';
      el.scrollTop = index * el.clientHeight;
      el.style.scrollBehavior = previous;
    });
  }, [requestedPostId, reels]);

  function handleScroll() {
    if (!containerRef.current) return;
    const scrollTop = containerRef.current.scrollTop;
    const reelHeight = containerRef.current.clientHeight;
    const newIndex = Math.round(scrollTop / reelHeight);
    if (newIndex !== currentIndex && newIndex >= 0 && newIndex < reels.length) {
      track('video_swiped', { direction: newIndex > currentIndex ? 'next' : 'previous' });
      setCurrentIndex(newIndex);
    }
  }

  function viewPost(postId: string, scrollToComments = false) {
    const hash = scrollToComments ? '&scrollTo=comments' : '';
    navigate(`/social?post=${postId}${hash}`);
  }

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
    
    const allUsers = JSON.parse(localStorage.getItem('lokips_all_users') || '[]');
    const userIndex = allUsers.findIndex((u: any) => u.id === currentUser.id);
    if (userIndex !== -1) {
      allUsers[userIndex] = currentUser;
      localStorage.setItem('lokips_all_users', JSON.stringify(allUsers));
    }
    
    setReels(prev => [...prev]);
  }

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
          reels.map((reel, index) => (
            <ReelItem
              key={reel.id}
              reel={reel}
              isActive={index === currentIndex}
              currentUserId={user?.id || ''}
              isFollowing={isFollowing(reel.authorId)}
              onFollow={() => toggleFollow(reel.authorId)}
              onViewPost={(scrollToComments) => viewPost(reel.id, scrollToComments)}
              onBack={() => navigate(-1)}
            />
          ))
        )}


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