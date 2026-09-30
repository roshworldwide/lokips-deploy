import React, { useState, useEffect, useRef, useCallback, memo } from 'react';
import { createPortal } from 'react-dom';
import { ArrowLeft, Volume2, VolumeX, Play } from 'lucide-react';
import { MeatballMenu } from '@/components/MeatballMenu';

// ─── Types ────────────────────────────────────────────────────────────────────
export interface VideoPost {
  id: string;
  content?: string;
  text?: string;
  userId?: string;
  authorId?: string;
  authorName?: string;
  userName?: string;
  authorHandle?: string;
  userHandle?: string;
  authorAvatar?: string | null;
  userAvatar?: string | null;
  video?: string;
  videoUrl?: string;
  mediaUrl?: string;
  media?: string | string[] | null;
  mediaType?: string;
  videos?: string[];
  likes?: number | any[];
  comments?: number | any[];
  reposts?: number | any[];
  impressions?: number;
  isVerified?: boolean;
  [key: string]: any;
}

export function getVideoSrc(post: VideoPost): string | null {
  if (post.video) return post.video;
  if (post.videoUrl) return post.videoUrl;
  if (post.videos && post.videos.length > 0) return post.videos[0];
  if (post.mediaUrl && (post.mediaUrl.includes('video') || post.mediaUrl.endsWith('.mp4') || post.mediaUrl.endsWith('.webm'))) return post.mediaUrl;
  if (typeof post.media === 'string' && post.media) return post.media;
  if (Array.isArray(post.media) && post.media.length > 0) return post.media[0];
  return null;
}

export function isVideoPost(post: VideoPost): boolean {
  if (post.mediaType === 'video') return true;
  if (post.video || post.videoUrl) return true;
  if (post.videos && post.videos.length > 0) return true;
  if (post.mediaUrl && (post.mediaUrl.includes('video') || post.mediaUrl.endsWith('.mp4') || post.mediaUrl.endsWith('.webm'))) return true;
  const src = getVideoSrc(post);
  if (src && (src.includes('video') || src.startsWith('data:video') || src.endsWith('.mp4') || src.endsWith('.webm'))) return true;
  return false;
}

// ─── All 7 demo reels matching Videos.tsx exactly ────────────────────────────
export function getDemoReels(): VideoPost[] {
  return [
    { id: 'reel-demo-1', authorName: 'Sarah Chen', authorHandle: 'sarah_ai', authorId: 'mock-sarah', authorAvatar: null, content: 'Check out our new AI model in action! Real-time object detection running at 60fps.', video: 'https://test-videos.co.uk/vids/bigbuckbunny/mp4/h264/360/Big_Buck_Bunny_360_10s_1MB.mp4', mediaType: 'video', likes: 456, reposts: 89, comments: 34, createdAt: Date.now() - 3600000 },
    { id: 'reel-demo-2', authorName: 'Alex Rivera', authorHandle: 'alex_dev', authorId: 'mock-alex', authorAvatar: null, content: 'Built this dashboard in 2 hours using our new component library. What do you think?', video: 'https://test-videos.co.uk/vids/bigbuckbunny/mp4/h264/360/Big_Buck_Bunny_360_10s_2MB.mp4', mediaType: 'video', likes: 789, reposts: 156, comments: 67, createdAt: Date.now() - 7200000 },
    { id: 'reel-demo-3', authorName: 'Emma Wilson', authorHandle: 'emma_w', authorId: 'mock-emma', authorAvatar: null, content: 'Voice cloning demo — input any text and hear it in any voice. The future of TTS is here!', video: 'https://test-videos.co.uk/vids/bigbuckbunny/mp4/h264/360/Big_Buck_Bunny_360_10s_5MB.mp4', mediaType: 'video', likes: 1234, reposts: 345, comments: 123, createdAt: Date.now() - 14400000 },
    { id: 'reel-demo-4', authorName: 'Mike Johnson', authorHandle: 'mike_j', authorId: 'mock-mike', authorAvatar: null, content: 'Startup pitch day! Here is our 60-second elevator pitch for the AI marketplace.', video: 'https://test-videos.co.uk/vids/bigbuckbunny/mp4/h264/720/Big_Buck_Bunny_720_10s_1MB.mp4', mediaType: 'video', likes: 567, reposts: 98, comments: 45, createdAt: Date.now() - 28800000 },
    { id: 'reel-demo-5', authorName: 'Lisa Wang', authorHandle: 'lisa_wang', authorId: 'mock-lisa', authorAvatar: null, content: 'Tutorial: How to deploy your ML model in under 5 minutes using our platform.', video: 'https://test-videos.co.uk/vids/bigbuckbunny/mp4/h264/720/Big_Buck_Bunny_720_10s_2MB.mp4', mediaType: 'video', likes: 890, reposts: 234, comments: 89, createdAt: Date.now() - 43200000 },
    { id: 'reel-demo-6', authorName: 'David Park', authorHandle: 'david_p', authorId: 'mock-david', authorAvatar: null, content: 'Live coding session: Building a neural network from scratch in Python.', video: 'https://test-videos.co.uk/vids/bigbuckbunny/mp4/h264/720/Big_Buck_Bunny_720_10s_5MB.mp4', mediaType: 'video', likes: 2341, reposts: 567, comments: 234, createdAt: Date.now() - 86400000 },
    { id: 'reel-demo-7', authorName: 'Rachel Kim', authorHandle: 'rachel_k', authorId: 'mock-rachel', authorAvatar: null, content: 'Product demo: Our new AI-powered video editor can remove backgrounds in real-time!', video: 'https://test-videos.co.uk/vids/bigbuckbunny/mp4/h264/1080/Big_Buck_Bunny_1080_10s_1MB.mp4', mediaType: 'video', likes: 3456, reposts: 890, comments: 456, createdAt: Date.now() - 172800000 },
  ];
}

export function seedDemoReels() {
  const allPosts: VideoPost[] = JSON.parse(localStorage.getItem('lokips_all_posts') || '[]');
  const existingIds = new Set(allPosts.map(p => p.id));
  const newReels = getDemoReels().filter(r => !existingIds.has(r.id));
  if (newReels.length > 0) {
    localStorage.setItem('lokips_all_posts', JSON.stringify([...newReels, ...allPosts]));
  }
}

export function buildAllVideos(): VideoPost[] {
  seedDemoReels();
  const demoReels = getDemoReels();
  const allPosts: VideoPost[] = JSON.parse(localStorage.getItem('lokips_all_posts') || '[]');
  const demoIds = new Set(demoReels.map(r => r.id));
  const userVideoPosts = allPosts
    .filter(p => !demoIds.has(p.id) && isVideoPost(p))
    .map(p => ({ ...p, authorId: p.userId || p.authorId }));
  return [...demoReels, ...userVideoPosts];
}

// ─── Full-column Reel Player (fills entire center column — same as Videos page) ─
interface ReelPlayerProps {
  allVideos: VideoPost[];
  startIndex: number;
  onClose: () => void;
  onViewPost: (postId: string) => void;
}

export function VideoReelPlayer({ allVideos, startIndex, onClose, onViewPost }: ReelPlayerProps) {
  const [currentIndex, setCurrentIndex] = useState(startIndex);
  const [isMuted, setIsMuted] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [videoError, setVideoError] = useState(false);
  const [following, setFollowing] = useState<string[]>([]);
  // Fixed positioning for portal — fills center column just like Videos page
  const [colStyle, setColStyle] = useState<React.CSSProperties>({});
  const videoRef = useRef<HTMLVideoElement>(null);
  const scrollCooldown = useRef(false);
  const touchStartY = useRef(0);

  const currentUser = JSON.parse(localStorage.getItem('lokips_current_user') || '{}');

  useEffect(() => {
    const f = JSON.parse(localStorage.getItem('lokips_following_' + currentUser.id) || '[]');
    setFollowing(f);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Measure layout to position the portal overlay in the center column
  useEffect(() => {
    function measure() {
      let navH = 56;
      const headers = Array.from(document.querySelectorAll('header, [class*="fixed top-0"]')) as HTMLElement[];
      for (const h of headers) {
        const rect = h.getBoundingClientRect();
        if (rect.height > 0 && rect.top <= 1) navH = Math.max(navH, rect.bottom);
      }
      const w = window.innerWidth;
      if (w >= 1024) {
        const leftSidebar = document.querySelector('[class*="w-72"], [class*="sidebar"], nav') as HTMLElement | null;
        const leftW = leftSidebar ? leftSidebar.getBoundingClientRect().right : 280;
        const rightPanel = document.querySelector('[class*="xl:block"][class*="hidden"], [class*="right-panel"]') as HTMLElement | null;
        const rightW = rightPanel ? (w - rightPanel.getBoundingClientRect().left) : 0;
        setColStyle({ position: 'fixed', left: leftW, right: rightW, top: navH, bottom: 0, zIndex: 9999 });
      } else {
        setColStyle({ position: 'fixed', left: 0, right: 0, top: navH, bottom: 0, zIndex: 9999 });
      }
    }
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, []);

  // Lock body scroll while player is open
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = prev; };
  }, []);

  // Auto-play when video changes
  useEffect(() => {
    setIsLoading(true);
    setVideoError(false);
    setIsPaused(false);
    const vid = videoRef.current;
    if (!vid) return;
    vid.load();
    const p = vid.play();
    if (p) p.catch(() => setIsPaused(true));
  }, [currentIndex]);

  const currentVideo = allVideos[currentIndex];
  const videoSrc = currentVideo ? getVideoSrc(currentVideo) : null;
  const authorName = currentVideo?.authorName || currentVideo?.userName || 'User';
  const authorHandle = currentVideo?.authorHandle || currentVideo?.userHandle || 'user';
  const authorAvatar = currentVideo?.authorAvatar || currentVideo?.userAvatar || null;
  const authorId = currentVideo?.userId || currentVideo?.authorId || '';
  const isSelf = authorId === currentUser.id;

  const allUsers = JSON.parse(localStorage.getItem('lokips_all_users') || '[]');
  const isVerified = allUsers.find((u: any) => u.id === authorId)?.isVerified === true;
  const isFollowing = following.includes(authorId);

  function handleTap(e: React.MouseEvent) {
    if ((e.target as HTMLElement).closest('button') || (e.target as HTMLElement).closest('a')) return;
    const vid = videoRef.current;
    if (!vid) return;
    if (vid.paused) { vid.play(); setIsPaused(false); }
    else { vid.pause(); setIsPaused(true); }
  }

  const goNext = useCallback(() => {
    if (currentIndex < allVideos.length - 1) setCurrentIndex(i => i + 1);
  }, [currentIndex, allVideos.length]);

  const goPrev = useCallback(() => {
    if (currentIndex > 0) setCurrentIndex(i => i - 1);
  }, [currentIndex]);

  function handleWheel(e: React.WheelEvent) {
    e.preventDefault();
    e.stopPropagation();
    if (scrollCooldown.current) return;
    scrollCooldown.current = true;
    setTimeout(() => { scrollCooldown.current = false; }, 800);
    if (e.deltaY > 30) goNext();
    else if (e.deltaY < -30) goPrev();
  }

  function handleTouchStart(e: React.TouchEvent) {
    touchStartY.current = e.touches[0].clientY;
  }

  function handleTouchEnd(e: React.TouchEvent) {
    const diff = touchStartY.current - e.changedTouches[0].clientY;
    if (diff > 60) goNext();
    else if (diff < -60) goPrev();
  }

  function handleFollow(e: React.MouseEvent) {
    e.stopPropagation();
    if (following.includes(authorId)) return;
    const updated = [...following, authorId];
    setFollowing(updated);
    localStorage.setItem('lokips_following_' + currentUser.id, JSON.stringify(updated));
    const users = JSON.parse(localStorage.getItem('lokips_all_users') || '[]');
    const idx = users.findIndex((u: any) => u.id === authorId);
    if (idx >= 0) {
      users[idx].followersCount = (users[idx].followersCount || 0) + 1;
      localStorage.setItem('lokips_all_users', JSON.stringify(users));
    }
    window.dispatchEvent(new Event('follow-update'));
  }

  if (!currentVideo) return null;

  const playerContent = (
    <div
      onClick={handleTap}
      onWheel={handleWheel}
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
      style={{
        ...colStyle,
        background: '#000',
        overflow: 'hidden',
        userSelect: 'none',
      }}
    >
      {/* Video */}
      {videoError ? (
        <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', color: '#FFF', gap: 12 }}>
          <div style={{ fontSize: 48 }}>⚠️</div>
          <div style={{ fontSize: 15 }}>Video failed to load</div>
        </div>
      ) : (
        <>
          <video
            ref={videoRef}
            src={videoSrc || undefined}
            autoPlay
            loop
            muted={isMuted}
            playsInline
            onLoadedData={() => setIsLoading(false)}
            onError={() => { setVideoError(true); setIsLoading(false); }}
            style={{
              width: '100%', height: '100%', objectFit: 'cover',
              position: 'absolute', top: 0, left: 0,
              display: isLoading ? 'none' : 'block',
              cursor: 'pointer',
            }}
          />
          {isLoading && (
            <div style={{ position: 'absolute', top: '50%', left: '50%', transform: 'translate(-50%,-50%)', color: '#FFF', fontSize: 15 }}>
              Loading video...
            </div>
          )}
        </>
      )}

      {/* Pause indicator */}
      {isPaused && (
        <div style={{
          position: 'absolute', top: '50%', left: '50%',
          transform: 'translate(-50%,-50%)',
          width: 72, height: 72, borderRadius: '50%',
          background: 'rgba(0,0,0,0.55)',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          pointerEvents: 'none',
        }}>
          <Play className="w-9 h-9" style={{ color: '#FFF' }} fill="white" />
        </div>
      )}

      {/* Bottom gradient */}
      <div style={{
        position: 'absolute', bottom: 0, left: 0, right: 0, height: '50%',
        background: 'linear-gradient(transparent, rgba(0,0,0,0.88))',
        pointerEvents: 'none',
      }} />

      {/* Back button */}
      <button
        onClick={(e) => { e.stopPropagation(); onClose(); }}
        style={{
          position: 'absolute', top: 16, left: 16, zIndex: 20,
          width: 42, height: 42, borderRadius: '50%',
          background: 'rgba(0,0,0,0.5)', border: 'none',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          color: '#FFF', cursor: 'pointer', backdropFilter: 'blur(10px)',
        }}
      >
        <ArrowLeft className="w-5 h-5" />
      </button>

      {/* Video counter */}
      <div style={{
        position: 'absolute', top: 20, right: 16, zIndex: 20,
        padding: '4px 12px', borderRadius: 20,
        background: 'rgba(0,0,0,0.55)',
        fontSize: 13, color: '#FFF', fontWeight: 600,
        backdropFilter: 'blur(8px)',
      }}>
        {currentIndex + 1} / {allVideos.length}
      </div>

      {/* Bottom content overlay */}
      <div style={{ position: 'absolute', bottom: 80, left: 16, right: 16, zIndex: 10 }}>
        {/* Post text */}
        {(currentVideo.content || currentVideo.text) && (
          <p style={{
            fontSize: 14, color: '#FFF', margin: '0 0 14px',
            lineHeight: 1.5, fontWeight: 500,
            display: '-webkit-box', WebkitLineClamp: 3,
            WebkitBoxOrient: 'vertical', overflow: 'hidden',
          } as React.CSSProperties}>
            {currentVideo.content || currentVideo.text}
          </p>
        )}

        {/* Author row */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 16 }}>
          <div style={{
            width: 42, height: 42, borderRadius: '50%',
            overflow: 'hidden', border: '2px solid #FFF',
            flexShrink: 0, background: '#1D9BF0',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            color: '#FFF', fontSize: 16, fontWeight: 700,
          }}>
            {authorAvatar
              ? <img src={authorAvatar} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
              : (authorName[0] || 'U').toUpperCase()
            }
          </div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
              <span style={{ color: '#FFF', fontSize: 15, fontWeight: 700, textShadow: '0 1px 6px rgba(0,0,0,0.6)' }}>
                {authorName}
              </span>
              {isVerified && (
                <svg width={15} height={15} viewBox="0 0 24 24" fill="none" style={{ flexShrink: 0 }}>
                  <circle cx="12" cy="12" r="10" fill="#1D9BF0" />
                  <path d="M9 12.5L11 14.5L15.5 10" stroke="#FFF" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              )}
              <span style={{ color: 'rgba(255,255,255,0.7)', fontSize: 13 }}>@{authorHandle}</span>
            </div>
          </div>
          {!isSelf && (
            <button
              onClick={handleFollow}
              style={{
                padding: '5px 18px', borderRadius: 9999,
                fontSize: 13, fontWeight: 700, cursor: 'pointer', flexShrink: 0,
                border: isFollowing ? '1.5px solid rgba(255,255,255,0.6)' : 'none',
                background: isFollowing ? 'transparent' : '#FFF',
                color: isFollowing ? '#FFF' : '#0F1419',
              }}
            >{isFollowing ? 'Following' : 'Follow'}</button>
          )}
        </div>

        {/* View Post button — same pill style as Videos section */}
        <button
          onClick={(e) => { e.stopPropagation(); onViewPost(currentVideo.id); }}
          style={{
            width: '100%', padding: '13px 0', borderRadius: 9999,
            border: '1px solid rgba(255,255,255,0.25)',
            background: 'rgba(255,255,255,0.95)',
            color: '#0F1419', fontSize: 15, fontWeight: 700,
            cursor: 'pointer', display: 'flex', alignItems: 'center',
            justifyContent: 'center', gap: 6, backdropFilter: 'blur(10px)',
          }}
        >View Post →</button>
      </div>

      {/* Mute button */}
      <button
        onClick={(e) => { e.stopPropagation(); setIsMuted(m => !m); }}
        style={{
          position: 'absolute', bottom: 28, right: 16, zIndex: 20,
          width: 40, height: 40, borderRadius: '50%',
          background: 'rgba(0,0,0,0.55)', border: 'none',
          color: '#FFF', cursor: 'pointer',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          backdropFilter: 'blur(8px)',
        }}
      >
        {isMuted ? <VolumeX className="w-5 h-5" /> : <Volume2 className="w-5 h-5" />}
      </button>

      {/* Scroll hint */}
      {currentIndex < allVideos.length - 1 && (
        <div style={{
          position: 'absolute', bottom: 10, left: '50%', transform: 'translateX(-50%)',
          fontSize: 11, color: 'rgba(255,255,255,0.45)',
          animation: 'vsfloat 2s ease-in-out infinite',
          pointerEvents: 'none', whiteSpace: 'nowrap',
        }}>Scroll for more ↓</div>
      )}

      <style>{`
        @keyframes vsfloat {
          0%, 100% { transform: translateX(-50%) translateY(0); }
          50% { transform: translateX(-50%) translateY(5px); }
        }
      `}</style>
    </div>
  );

  return createPortal(playerContent, document.body);
}

// ─── VideoShowcase Grid ───────────────────────────────────────────────────────
interface VideoShowcaseProps {
  onVideoOpen: (allVideos: VideoPost[], startIndex: number) => void;
  onViewPost: (postId: string) => void;
}

export const VideoShowcase = memo(function VideoShowcase({ onVideoOpen, onViewPost }: VideoShowcaseProps) {
  const [following, setFollowing] = useState<string[]>([]);
  const [gridVideos, setGridVideos] = useState<VideoPost[]>([]);
  const [allVideos, setAllVideos] = useState<VideoPost[]>([]);

  useEffect(() => {
    const combined = buildAllVideos();
    setGridVideos(combined.slice(0, 4));
    setAllVideos(combined);

    const currentUser = JSON.parse(localStorage.getItem('lokips_current_user') || '{}');
    const f = JSON.parse(localStorage.getItem('lokips_following_' + currentUser.id) || '[]');
    setFollowing(f);

    const handleFollowUpdate = () => {
      const f2 = JSON.parse(localStorage.getItem('lokips_following_' + currentUser.id) || '[]');
      setFollowing(f2);
    };
    window.addEventListener('follow-update', handleFollowUpdate);
    return () => window.removeEventListener('follow-update', handleFollowUpdate);
  }, []);

  if (gridVideos.length < 2) return null;

  const currentUser = JSON.parse(localStorage.getItem('lokips_current_user') || '{}');

  function handleFollow(authorId: string, e: React.MouseEvent) {
    e.stopPropagation();
    if (following.includes(authorId)) return;
    const updated = [...following, authorId];
    setFollowing(updated);
    localStorage.setItem('lokips_following_' + currentUser.id, JSON.stringify(updated));
    const allUsersArr = JSON.parse(localStorage.getItem('lokips_all_users') || '[]');
    const idx = allUsersArr.findIndex((u: any) => u.id === authorId);
    if (idx >= 0) {
      allUsersArr[idx].followersCount = (allUsersArr[idx].followersCount || 0) + 1;
      localStorage.setItem('lokips_all_users', JSON.stringify(allUsersArr));
    }
    window.dispatchEvent(new Event('follow-update'));
  }

  function handleCardClick(video: VideoPost, gridIndex: number) {
    const playerIndex = allVideos.findIndex(v => v.id === video.id);
    onVideoOpen(allVideos, playerIndex >= 0 ? playerIndex : gridIndex);
  }

  return (
    <div style={{ padding: '12px 16px', borderBottom: '1px solid #EFF3F4' }}>
      {/* 2×2 Grid */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 8 }}>
        {gridVideos.map((video, index) => {
          const authorId = video.userId || video.authorId || '';
          const authorName = video.authorName || video.userName || 'User';
          const authorHandle = video.authorHandle || video.userHandle || 'user';
          const authorAvatar = video.authorAvatar || video.userAvatar || null;
          const isFollowingAuthor = following.includes(authorId);
          const isSelf = authorId === currentUser.id;
          const videoSrc = getVideoSrc(video);
          const previewText = (video.content || video.text || '').substring(0, 80);

          return (
            <div
              key={video.id}
              onClick={() => handleCardClick(video, index)}
              style={{
                borderRadius: 12, overflow: 'hidden', cursor: 'pointer',
                background: '#111', position: 'relative', aspectRatio: '9/14',
              }}
            >
              {/* Video thumbnail */}
              {videoSrc && (
                <video
                  src={videoSrc}
                  muted
                  preload="metadata"
                  style={{ width: '100%', height: '100%', objectFit: 'cover', position: 'absolute', top: 0, left: 0 }}
                  onLoadedMetadata={(e) => { (e.target as HTMLVideoElement).currentTime = 1; }}
                />
              )}

              {/* Dark gradient + info overlay */}
              <div style={{
                position: 'absolute', bottom: 0, left: 0, right: 0,
                background: 'linear-gradient(transparent, rgba(0,0,0,0.85))',
                padding: '28px 10px 10px',
              }}>
                {previewText && (
                  <p style={{
                    fontSize: 11, color: '#FFF', margin: '0 0 7px', lineHeight: 1.35, fontWeight: 500,
                    display: '-webkit-box', WebkitLineClamp: 3, WebkitBoxOrient: 'vertical', overflow: 'hidden',
                  } as React.CSSProperties}>{previewText}</p>
                )}
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 5, minWidth: 0, flex: 1 }}>
                    <div style={{
                      width: 22, height: 22, borderRadius: '50%', background: '#1D9BF0',
                      color: '#FFF', display: 'flex', alignItems: 'center', justifyContent: 'center',
                      fontSize: 9, fontWeight: 700, flexShrink: 0, overflow: 'hidden',
                    }}>
                      {authorAvatar
                        ? <img src={authorAvatar} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                        : (authorName[0] || 'U').toUpperCase()
                      }
                    </div>
                    <span style={{
                      fontSize: 11, color: '#FFF', fontWeight: 600,
                      overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
                    }}>@{authorHandle}</span>
                  </div>
                  {!isSelf && !isFollowingAuthor && (
                    <button
                      onClick={(e) => handleFollow(authorId, e)}
                      style={{
                        padding: '2px 8px', borderRadius: 9999, fontSize: 10, fontWeight: 700,
                        background: '#FFF', color: '#0F1419', border: 'none', cursor: 'pointer', flexShrink: 0,
                      }}
                    >Follow</button>
                  )}
                </div>
              </div>

              {/* Meatball menu */}
              <div
                onClick={(e) => e.stopPropagation()}
                style={{ position: 'absolute', top: 6, right: 6, zIndex: 5 }}
              >
                <MeatballMenu post={video} />
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
});

// ─── Legacy InlineVideoPlayer export (for backward compat) ───────────────────
export function InlineVideoPlayer({ startVideo, onBack }: { startVideo: VideoPost; onBack: () => void }) {
  const allVideos = buildAllVideos();
  const startIndex = allVideos.findIndex(v => v.id === startVideo.id);
  return (
    <div style={{ width: '100%', height: '100%' }}>
      <VideoReelPlayer
        allVideos={allVideos}
        startIndex={startIndex >= 0 ? startIndex : 0}
        onClose={onBack}
        onViewPost={(postId) => {
          onBack();
          setTimeout(() => {
            window.dispatchEvent(new CustomEvent('navigate-to-post', { detail: { postId } }));
          }, 100);
        }}
      />
    </div>
  );
}
