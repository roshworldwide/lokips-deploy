import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, Volume2, VolumeX, Play, Heart, Repeat2, MessageSquare, Share2 } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';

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

function getDemoReels(): Reel[] {
  return [
    {
      id: 'reel-demo-1',
      authorName: 'Sarah Chen',
      authorHandle: 'sarah_ai',
      authorId: 'mock-sarah',
      authorAvatar: null,
      content: 'Check out our new AI model in action! Real-time object detection running at 60fps.',
      video: 'https://test-videos.co.uk/vids/bigbuckbunny/mp4/h264/360/Big_Buck_Bunny_360_10s_1MB.mp4',
      mediaType: 'video',
      likes: 456,
      reposts: 89,
      comments: 34,
      createdAt: Date.now() - 3600000,
      timestamp: new Date(Date.now() - 3600000).toISOString(),
    },
    {
      id: 'reel-demo-2',
      authorName: 'Alex Rivera',
      authorHandle: 'alex_dev',
      authorId: 'mock-alex',
      authorAvatar: null,
      content: 'Built this dashboard in 2 hours using our new component library. What do you think?',
      video: 'https://test-videos.co.uk/vids/bigbuckbunny/mp4/h264/360/Big_Buck_Bunny_360_10s_2MB.mp4',
      mediaType: 'video',
      likes: 789,
      reposts: 156,
      comments: 67,
      createdAt: Date.now() - 7200000,
      timestamp: new Date(Date.now() - 7200000).toISOString(),
    },
    {
      id: 'reel-demo-3',
      authorName: 'Emma Wilson',
      authorHandle: 'emma_w',
      authorId: 'mock-emma',
      authorAvatar: null,
      content: 'Voice cloning demo — input any text and hear it in any voice. The future of TTS is here!',
      video: 'https://test-videos.co.uk/vids/bigbuckbunny/mp4/h264/360/Big_Buck_Bunny_360_10s_5MB.mp4',
      mediaType: 'video',
      likes: 1234,
      reposts: 345,
      comments: 123,
      createdAt: Date.now() - 14400000,
      timestamp: new Date(Date.now() - 14400000).toISOString(),
    },
    {
      id: 'reel-demo-4',
      authorName: 'Mike Johnson',
      authorHandle: 'mike_j',
      authorId: 'mock-mike',
      authorAvatar: null,
      content: 'Startup pitch day! Here is our 60-second elevator pitch for the AI marketplace.',
      video: 'https://test-videos.co.uk/vids/bigbuckbunny/mp4/h264/720/Big_Buck_Bunny_720_10s_1MB.mp4',
      mediaType: 'video',
      likes: 567,
      reposts: 98,
      comments: 45,
      createdAt: Date.now() - 28800000,
      timestamp: new Date(Date.now() - 28800000).toISOString(),
    },
    {
      id: 'reel-demo-5',
      authorName: 'Lisa Wang',
      authorHandle: 'lisa_wang',
      authorId: 'mock-lisa',
      authorAvatar: null,
      content: 'Tutorial: How to deploy your ML model in under 5 minutes using our platform.',
      video: 'https://test-videos.co.uk/vids/bigbuckbunny/mp4/h264/720/Big_Buck_Bunny_720_10s_2MB.mp4',
      mediaType: 'video',
      likes: 890,
      reposts: 234,
      comments: 89,
      createdAt: Date.now() - 43200000,
      timestamp: new Date(Date.now() - 43200000).toISOString(),
    },
    {
      id: 'reel-demo-6',
      authorName: 'David Park',
      authorHandle: 'david_p',
      authorId: 'mock-david',
      authorAvatar: null,
      content: 'Live coding session: Building a neural network from scratch in Python.',
      video: 'https://test-videos.co.uk/vids/bigbuckbunny/mp4/h264/720/Big_Buck_Bunny_720_10s_5MB.mp4',
      mediaType: 'video',
      likes: 2341,
      reposts: 567,
      comments: 234,
      createdAt: Date.now() - 86400000,
      timestamp: new Date(Date.now() - 86400000).toISOString(),
    },
    {
      id: 'reel-demo-7',
      authorName: 'Rachel Kim',
      authorHandle: 'rachel_k',
      authorId: 'mock-rachel',
      authorAvatar: null,
      content: 'Product demo: Our new AI-powered video editor can remove backgrounds in real-time!',
      video: 'https://test-videos.co.uk/vids/bigbuckbunny/mp4/h264/1080/Big_Buck_Bunny_1080_10s_1MB.mp4',
      mediaType: 'video',
      likes: 3456,
      reposts: 890,
      comments: 456,
      createdAt: Date.now() - 172800000,
      timestamp: new Date(Date.now() - 172800000).toISOString(),
    },
  ];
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
  const [videoError, setVideoError] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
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
      // Demo reel — add it to localStorage so we can track engagement
      const demoPost = { ...reel, likedBy: [currentUser.id] as string[], likes: (reel.likes || 0) + 1, reposts: reel.reposts || 0, repostedBy: [] as string[] };
      allPosts.unshift(demoPost);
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
      const demoPost = { ...reel, repostedBy: [currentUser.id] as string[], reposts: (reel.reposts || 0) + 1, likedBy: [] as string[] };
      allPosts.unshift(demoPost);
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
  


  // Auto-play when active, pause when not
  useEffect(() => {
    if (!videoRef.current) return;
    if (isActive) {
      videoRef.current.play().catch(() => {}); // Catch autoplay errors
      setIsPaused(false);
    } else {
      videoRef.current.pause();
      videoRef.current.currentTime = 0;
    }
  }, [isActive]);

  // Tap to pause/play
  function handleTap(e: React.MouseEvent) {
    // Don't pause if tapping on buttons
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

  // Get video URL - re-read from localStorage to get fresh data URL for user-uploaded posts
  const getVideoUrl = useCallback(() => {
    // Re-read from localStorage so blob/data URLs are always fresh
    const allPosts = JSON.parse(localStorage.getItem('lokips_all_posts') || '[]');
    const stored = allPosts.find((p: any) => p.id === reel.id);
    const src = stored || reel;
    if (src.video) return src.video as string;
    if (src.mediaUrl) return src.mediaUrl as string;
    if (Array.isArray(src.media) && (src.media as string[]).length > 0) return (src.media as string[])[0];
    if (typeof src.media === 'string' && src.media.length > 0) return src.media;
    // Also check videos[] array (set by PostCreationModal for user-uploaded videos)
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


      {/* Pause icon overlay */}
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

      {/* Bottom content — user info + view post */}
      <div style={{
        position: 'absolute',
        bottom: 80,
        left: 16,
        right: 16,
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
          onClick={(e) => { e.stopPropagation(); setIsMuted(!isMuted); }}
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


export default function Videos() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [reels, setReels] = useState<Reel[]>([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const containerRef = useRef<HTMLDivElement>(null);

  // Load video posts — extracted so it can be called on mount AND on post changes
  const loadReels = useCallback(() => {
    const allPosts = JSON.parse(localStorage.getItem('lokips_all_posts') || '[]');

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

    // Get demo reels
    const demoReels = getDemoReels();

    // Add demo reels to localStorage if they don't exist yet
    const existingIds = new Set(allPosts.map((p: any) => p.id));
    const newDemoReels = demoReels.filter(r => !existingIds.has(r.id));
    if (newDemoReels.length > 0) {
      localStorage.setItem('lokips_all_posts', JSON.stringify([...newDemoReels, ...allPosts]));
    }

    // Map userId → authorId for real video posts
    const mappedVideoPosts = videoPosts.map((post: any) => ({
      ...post,
      authorId: post.userId || post.authorId,
    }));

    // Combine: demo reels first, then real user video posts (no duplicates)
    const demoIds = new Set(demoReels.map(r => r.id));
    const userVideos = mappedVideoPosts.filter((p: any) => !demoIds.has(p.id));
    setReels([...demoReels, ...userVideos]);
  }, []);

  // Load on mount; reload when social feed posts change
  useEffect(() => {
    loadReels();
    window.addEventListener('lokips-posts-changed', loadReels);
    return () => window.removeEventListener('lokips-posts-changed', loadReels);
  }, [loadReels]);

  // Handle vertical swipe/scroll
  function handleScroll() {
    if (!containerRef.current) return;
    const scrollTop = containerRef.current.scrollTop;
    const reelHeight = containerRef.current.clientHeight;
    const newIndex = Math.round(scrollTop / reelHeight);
    if (newIndex !== currentIndex && newIndex >= 0 && newIndex < reels.length) {
      setCurrentIndex(newIndex);
    }
  }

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
        {reels.length === 0 ? (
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


        {/* Back button — top left */}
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

        {/* Reel counter — top right */}
        {reels.length > 0 && (
          <div style={{
            position: 'absolute',
            top: 16,
            right: 16,
            background: 'rgba(0,0,0,0.5)',
            borderRadius: 20,
            padding: '4px 12px',
            color: '#FFFFFF',
            fontSize: 13,
            fontWeight: 600,
            zIndex: 100,
            backdropFilter: 'blur(8px)',
          }}>
            {currentIndex + 1} / {reels.length}
          </div>
        )}
      </div>
    </div>
  );
}