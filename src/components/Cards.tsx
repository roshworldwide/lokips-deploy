import { useImpression } from '@/lib/analytics/useImpression';
import { track } from '@/lib/analytics/analytics';
import React, { useState, useRef, useEffect, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import { updateTool } from '@/lib/api/tools';
import { useToolInteractions } from '@/contexts/ToolInteractionsContext';
import { UniversalShareModal } from './UniversalShareModal';
import { ReportPostModal } from './ReportPostModal';
import { CommentModal } from './CommentModal';
import { PostDetailModal } from './PostDetailModal';
import { 
  Star, 
  MessageSquare, 
  Heart, 
  Share2, 
  MoreHorizontal, 
  CheckCircle2, 
  Eye,
  TrendingUp,
  Layers,
  Mail,
  Phone,
  X,
  Repeat2,
  Bookmark,
  Flag,
  Shield,
  UserPlus,
  UserMinus,
  UserX,
  VolumeX,
  Volume2,
  Plus,
  BarChart3,
  EyeOff,
  Settings,
  Globe
} from 'lucide-react';
import { motion } from 'framer-motion';
import { 
  AITool, 
  Post, 
  User, 
  ROUTE_PATHS, 
  formatCurrency, 
  formatCompactNumber, 
  getRelativeTime,
  MOCK_USERS,
  formatImpressions,
  generateImpressions
} from '@/lib/index';
import { demoUsers } from '@/data/index';
import { useAuth } from '@/hooks/useAuth';
import { useUserInteractions } from '@/contexts/UserInteractionsContext';
import { useReplies } from '@/contexts/ReplyContext';
import { usePostDistribution } from '@/contexts/PostDistributionContext';
import {
  likePost as apiLikePost,
  unlikePost as apiUnlikePost,
  savePost as apiSavePost,
  unsavePost as apiUnsavePost,
  repostPost as apiRepostPost,
  unrepostPost as apiUnrepostPost,
} from '@/lib/api/posts';
import { Card, CardContent, CardFooter, CardHeader } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { UserAvatar } from '@/components/UserAvatar';
import { VideoPlayer } from '@/components/VideoPlayer';
import { MeatballMenu } from '@/components/MeatballMenu';
import { VerifiedBadge, isUserVerified, SubscriptionBadge, getUserSubscriptionTier, normalizeTier } from '@/components/VerifiedBadge';
import { CodeSnippetBlock } from '@/components/CodeSnippet';

const renderContentWithHashtags = (content: string, navigate: any) => {
  const parts = content.split(/(`[^`]+`|@\w+|#\w+)/g);
  return parts.map((part, index) => {
    if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
      const code = part.slice(1, -1);
      return (
        <code key={index} style={{
          padding: '1px 6px', borderRadius: 4,
          background: '#EFF3F4', color: '#E01E5A',
          fontSize: '0.9em', fontFamily: "'Fira Code', Consolas, monospace",
          fontWeight: 500,
        }}>
          {code}
        </code>
      );
    }
    if (part.startsWith('@') && part.length > 1) {
      const username = part.slice(1);
      return (
        <span
          key={index}
          onClick={(e) => {
            e.stopPropagation();
            navigate(`/profile/${username}`);
          }}
          style={{ color: '#1D9BF0', cursor: 'pointer', fontWeight: 500 }}
        >
          {part}
        </span>
      );
    }
    if (part.startsWith('#')) {
      return (
        <span
          key={index}
          onClick={(e) => {
            e.stopPropagation();
            const query = encodeURIComponent(part);
            navigate(`/search/results?q=${query}`);
          }}
          className="text-primary hover:underline cursor-pointer"
        >
          {part}
        </span>
      );
    }
    return part;
  });
};
const _sessionViewedTools = new Set<string>();

const _sessionViewedPosts = new Set<string>();

import { CommentThread } from '@/components/CommentThread';
import { PostReplyThread } from '@/components/PostReplyThread';
import { ThreadCreator } from '@/components/ThreadCreator';
import { UniversalPostActions } from '@/components/UniversalPostActions';
import { FeedVideo } from '@/components/feed/FeedVideo';
import { cn } from '@/lib/utils';

export function AIToolCard({ tool }: { tool: AITool }) {
  const navigate = useNavigate();
  const impressionRef = useImpression('wn_tool_impression', tool?.id, {
    tool_id: tool?.id ?? '',
    source: 'search',
  });
  const { user: currentUser } = useAuth();
  const {
    isToolLiked,
    isToolSaved,
    likeTool,
    unlikeTool,
    saveTool,
    unsaveTool
  } = useUserInteractions();
  
  const safeTool = {
    ...tool,
    tagline: tool.tagline || tool.description || '',
    name: tool.name || 'Untitled',
    description: tool.description || '',
    category: tool.category || 'Other',
    imageUrl: tool.imageUrl || '/placeholder.svg',
    price: tool.price || 'Free',
    commentsCount: tool.commentsCount || 0,
    sharesCount: tool.sharesCount || 0,
    likesCount: tool.likesCount || 0,
  };
  
  if (process.env.NODE_ENV === 'development') {
    console.log('🔧 AIToolCard rendering:', {
      toolId: safeTool.id,
      toolName: safeTool.name,
      publisherName: (tool as any).publisherName,
      verification: 'Tool name should be from form, NOT publisher name'
    });
  }
  
  const toolData = safeTool as any;
  const baseSeller = MOCK_USERS.find(u => u.id === safeTool.sellerId) || {
    id: safeTool.sellerId || toolData.publisherId || 'unknown',
    name: toolData.publisherName || 'Unknown Publisher',
    username: toolData.publisherHandle || 'unknown',
    avatar: toolData.publisherAvatar || null,
  };

  const sellerId = (baseSeller as { id?: string }).id;
  const seller = baseSeller;
  const [isTaglineExpanded, setIsTaglineExpanded] = useState(false);
  
  const isOwner = currentUser?.id === safeTool.sellerId || 
                  currentUser?.id === (toolData.publisherId) || 
                  currentUser?.id === (toolData.userId);
  
  const { get: getEngagement, toggleLike: toggleToolLike, toggleSave: toggleToolSave, seed: seedEngagement } = useToolInteractions();
  const engagement = getEngagement(safeTool as unknown as { id: string; likesCount?: number; isLiked?: boolean });
  React.useEffect(() => {
    if (safeTool?.id) seedEngagement(safeTool as never);
  }, [safeTool, seedEngagement]);
  const isLiked = engagement.isLiked;
  const isSaved = engagement.isSaved;
  const [showMoreOptions, setShowMoreOptions] = useState(false);
  const [showShareModal, setShowShareModal] = useState(false);
  
  const actualLikesCount = engagement.likes;
  const actualCommentsCount = engagement.comments;
  const actualViewsCount = engagement.views;
  
  const toolImpressionsCount = useMemo(() => {
    const isDemoTool = safeTool.id.startsWith('tool-') && parseInt(safeTool.id.split('-')[1]) < 1000;
    
    if (!isDemoTool) {
      return safeTool.impressions || 0;
    }
    
    if (safeTool.impressions && safeTool.impressions > 0) return safeTool.impressions;
    
    const hash = safeTool.id.split('').reduce((acc, char) => acc + char.charCodeAt(0), 0);
    const baseImpressions = 500 + (hash % 1500);
    const multiplier = 10 + (hash % 40);
    const initialEngagement = (safeTool.likesCount || 0) + (safeTool.commentsCount || 0) + (safeTool.sharesCount || 0);
    
    return Math.floor(baseImpressions + (initialEngagement * multiplier));
  }, [safeTool.id, safeTool.impressions]);
  
  const toolRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const isDemoTool = !safeTool.id.startsWith('tool-') || parseInt(safeTool.id.split('-')[1]) < 1_000_000_000;

    if (isDemoTool || _sessionViewedTools.has(safeTool.id) || !toolRef.current) {
      return;
    }
    
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          console.log('👁️ Tool visibility:', safeTool.id, 'intersecting:', entry.isIntersecting, 'ratio:', entry.intersectionRatio);
          
          if (entry.isIntersecting && entry.intersectionRatio >= 0.5 && !_sessionViewedTools.has(safeTool.id)) {
            _sessionViewedTools.add(safeTool.id);
            
          }
        });
      },
      { threshold: 0.5 }
    );
    
    observer.observe(toolRef.current);
    
    return () => observer.disconnect();
  }, [safeTool.id]);
  
  const TAGLINE_LIMIT = 50;
  const shouldTruncate = (safeTool.tagline || '').length > TAGLINE_LIMIT;
  const displayTagline = shouldTruncate
    ? safeTool.tagline.slice(0, TAGLINE_LIMIT) + '...'
    : safeTool.tagline;
    
  const handleCardClick = (e: React.MouseEvent) => {
    const target = e.target as HTMLElement;
    const isInteractiveElement = target.closest('button') || 
                                target.closest('a') || 
                                target.closest('[role="button"]');
    
    if (!isInteractiveElement) {
      track('wn_tool_clicked', { tool_id: safeTool.id });
      navigate(`/tool/${safeTool.id}`);
    }
  };
  
  const handleShare = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    console.log('📲 Share button clicked for tool:', safeTool.name);
    track('share_external', { dest: 'tool_share_modal' });
    setShowShareModal(true);
  };
  
  const handleLike = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    void toggleToolLike(safeTool.id);
  };
  
  const handleSave = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    void toggleToolSave(safeTool.id);
  };
  
  return (
    <motion.div
      ref={(node: HTMLDivElement | null) => {
        (toolRef as React.MutableRefObject<HTMLDivElement | null>).current = node;
        impressionRef.current = node;
      }}
      whileHover={{ y: -2 }}
      transition={{ type: 'spring', stiffness: 300, damping: 20 }}
      className="w-full h-full"
    >
      <Card
        className="border border-black/20 bg-card hover:bg-accent/5 transition-all duration-200 w-full h-full flex flex-col cursor-pointer rounded-2xl sm:rounded-2xl rounded-lg shadow-sm hover:shadow-md mobile-tool-card"
        onClick={handleCardClick}
      >
        <div className="p-3 sm:p-4 pb-2 sm:pb-3 flex-shrink-0">
          <div className="flex items-start justify-between">
            <div className="flex items-center gap-2 sm:gap-3 flex-1 min-w-0">
              <button
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  navigate(`/profile/${seller?.username || (seller as any)?.handle || seller?.id}`);
                }}
                className="hover:opacity-80 transition-opacity"
              >
                <UserAvatar 
                  name={seller?.name || 'User'}
                  imageUrl={seller?.avatar}
                  size="sm"
                  className="border border-border"
                />
              </button>
              <div className="min-w-0 flex-1 overflow-hidden">
                <div className="flex items-center gap-0.5 min-w-0">
                  <button
                    onClick={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      navigate(`/profile/${seller?.username || (seller as any)?.handle || seller?.id}`);
                    }}
                    className="font-semibold text-foreground hover:text-primary transition-colors text-[11px] sm:text-xs text-left"
                    style={{ lineHeight: '1', marginBottom: 0, maxWidth: 'fit-content' }}
                  >
                    {seller?.name}
                  </button>
                  {(() => { const t = getUserSubscriptionTier(sellerId); return t ? <SubscriptionBadge tier={t} size={12} /> : null; })()}
                  {isUserVerified(sellerId) && <VerifiedBadge size={12} />}
                </div>
                <p className="text-[10px] sm:text-xs text-muted-foreground truncate" style={{ lineHeight: '1', marginTop: 1 }}>
                  @{seller?.username}
                </p>
                <div className="flex items-center gap-1 flex-wrap mt-0.5">
                  <Badge className="bg-primary/10 text-primary text-[10px] sm:text-xs px-1.5 sm:px-2 py-0.5 whitespace-nowrap flex-shrink-0">
                    {safeTool.category || 'AI Tool'}
                  </Badge>
                  {safeTool.parameters && (
                    <Badge variant="secondary" className="text-[10px] sm:text-xs px-1 sm:px-2 py-0.5 font-mono hidden sm:inline-flex">
                      {safeTool.parameters}
                    </Badge>
                  )}
                </div>
              </div>
            </div>
            <div className="flex items-center gap-2 relative">
              <button
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  setShowMoreOptions(!showMoreOptions);
                }}
                className="w-5 h-5 text-muted-foreground hover:text-foreground transition-colors"
              >
                <MoreHorizontal className="w-5 h-5" />
              </button>
            </div>
          </div>
        </div>

        <div className="px-2 sm:px-4 pb-2 sm:pb-3 flex-shrink-0">
          <div className="relative aspect-video rounded-lg sm:rounded-2xl overflow-hidden border border-border bg-muted/40">
            <img
              src={safeTool.imageUrl}
              alt={safeTool.name}
              className={
                safeTool.imageUrl.includes('google.com/s2/favicons')
                  ? 'w-full h-full object-contain p-6 sm:p-8'
                  : 'w-full h-full object-cover'
              }
              loading="lazy"
              onError={(e) => {
                const img = e.currentTarget;
                if (!img.src.endsWith('/placeholder.svg')) {
                  img.src = '/placeholder.svg';
                  img.className = 'w-full h-full object-contain p-6 sm:p-8 opacity-50';
                }
              }}
            />
          </div>
        </div>

        <div className="px-2 sm:px-4 pb-2 sm:pb-3 flex-1 flex flex-col">
          <Link to={`/tool/${safeTool.id}`} className="group">
            <h3 className="font-bold text-sm sm:text-lg text-foreground group-hover:text-primary transition-colors mb-1 sm:mb-2">
              {safeTool.name}
            </h3>
          </Link>
          
          <div className="mb-2 sm:mb-3 flex-1">
            <p className="text-muted-foreground leading-relaxed text-xs sm:text-base line-clamp-2">
              {displayTagline}
            </p>
          </div>
        </div>

        <div className="px-2 sm:px-4 py-2 sm:py-3 border-t border-border flex-shrink-0">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-1.5 sm:gap-6">
              <button 
                className="flex items-center gap-1 sm:gap-2 text-muted-foreground hover:text-primary transition-colors group"
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  navigate(`/tool/${safeTool.id}`);
                }}
              >
                <MessageSquare className="w-4 h-4 sm:w-5 sm:h-5 group-hover:bg-primary/10 rounded-full p-0.5" />
                <span className="text-xs sm:text-sm">{formatCompactNumber(actualCommentsCount)}</span>
              </button>
              
              <button
                className="hidden sm:flex items-center gap-1 sm:gap-2 text-muted-foreground hover:text-green-600 transition-colors group relative z-10"
                onClick={handleShare}
                onMouseDown={(e) => e.stopPropagation()}
                onTouchStart={(e) => e.stopPropagation()}
              >
                <Share2 className="w-4 h-4 sm:w-5 sm:h-5 group-hover:bg-green-600/10 rounded-full p-0.5" />
              </button>
              <button
                className={`flex items-center gap-1 sm:gap-2 transition-colors group ${
                  isLiked ? 'text-red-500' : 'text-muted-foreground hover:text-red-500'
                }`}
                onClick={handleLike}
              >
                <Heart className={`w-4 h-4 sm:w-5 sm:h-5 group-hover:bg-red-500/10 rounded-full p-0.5 ${
                  isLiked ? 'fill-current' : ''
                }`} />
                <span className="text-xs sm:text-sm">
                  {formatCompactNumber(actualLikesCount)}
                </span>
              </button>

              <div className="flex items-center gap-1 sm:gap-2 text-muted-foreground cursor-default" title="Views">
                <BarChart3 className="w-4 h-4 sm:w-5 sm:h-5" />
                <span className="text-xs sm:text-sm">
                  {formatCompactNumber(actualViewsCount)}
                </span>
              </div>
            </div>

          </div>
        </div>
        
        {showMoreOptions && (
          <div className="absolute top-16 right-4 z-50 bg-background border border-border rounded-lg shadow-lg py-2 min-w-48">
            {isOwner ? (
              <>
                {safeTool.listingType === 'offline' ? (
                  <button
                    onClick={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      setShowMoreOptions(false);
                      if (confirm(`Publish "${safeTool.name}" to Web Network?`)) {
                        updateTool(safeTool.id, { isPublished: true })
                          .then(() => {
                            window.dispatchEvent(new CustomEvent('tool-published'));
                            alert('Tool published to Web Network');
                            window.location.reload();
                          })
                          .catch((error) => {
                            console.error('Error publishing tool:', error);
                            alert('Failed to publish tool. Please try again.');
                          });
                      }
                    }}
                    className="w-full px-4 py-3 text-left hover:bg-accent/50 transition-colors flex items-center gap-3 text-sm"
                  >
                    <Globe className="w-4 h-4" />
                    Publish to Web Network
                  </button>
                ) : (
                  <button
                    onClick={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      setShowMoreOptions(false);
                      if (confirm(`Move "${safeTool.name}" to offline (Profile)?`)) {
                        updateTool(safeTool.id, { isPublished: false })
                          .then(() => {
                            window.dispatchEvent(new CustomEvent('tool-published'));
                            alert('Tool moved to offline (Profile section)');
                            window.location.reload();
                          })
                          .catch((error) => {
                            console.error('Error moving tool to offline:', error);
                            alert('Failed to move tool. Please try again.');
                          });
                      }
                    }}
                    className="w-full px-4 py-3 text-left hover:bg-accent/50 transition-colors flex items-center gap-3 text-sm"
                  >
                    <EyeOff className="w-4 h-4" />
                    Offline Project
                  </button>
                )}
                
                <button
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    setShowMoreOptions(false);
                    navigate(`/manage-projects?tool=${safeTool.id}`);
                  }}
                  className="w-full px-4 py-3 text-left hover:bg-accent/50 transition-colors flex items-center gap-3 text-sm"
                >
                  <Settings className="w-4 h-4" />
                  Manage Project
                </button>
              </>
            ) : (
              <>
                <button
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    setShowMoreOptions(false);
                    void toggleToolSave(safeTool.id);
                  }}
                  className="w-full px-4 py-3 text-left hover:bg-accent/50 transition-colors flex items-center gap-3 text-sm"
                >
                  <Bookmark className="w-4 h-4" />
                  {isSaved ? 'Unsave Tool' : 'Save Tool'}
                </button>
                <button
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    setShowMoreOptions(false);
                    alert('Report modal will open here');
                  }}
                  className="w-full px-4 py-3 text-left hover:bg-accent/50 transition-colors flex items-center gap-3 text-sm"
                >
                  <Flag className="w-4 h-4" />
                  Report Project
                </button>
                <button
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    setShowMoreOptions(false);
                    if (confirm('Are you sure you want to hide this tool? You won\'t see it again.')) {
                      alert('Tool hidden from your feed');
                    }
                  }}
                  className="w-full px-4 py-3 text-left hover:bg-accent/50 transition-colors flex items-center gap-3 text-sm"
                >
                  <Eye className="w-4 h-4" />
                  Not Interested
                </button>
                <button
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    setShowMoreOptions(false);
                    if (confirm(`Are you sure you want to block ${seller?.name}? You won't see their content anymore.`)) {
                      alert(`${seller?.name} has been blocked`);
                    }
                  }}
                  className="w-full px-4 py-2 text-left hover:bg-muted transition-colors flex items-center gap-2 text-red-600"
                >
                  <Shield className="w-4 h-4" />
                  Block Publisher
                </button>
              </>
            )}
          </div>
        )}
      </Card>
      
      <UniversalShareModal 
        isOpen={showShareModal}
        onClose={() => setShowShareModal(false)}
        item={tool}
        itemType="tool"
        title={tool.name}
      />
    </motion.div>
  );
}

export function PostCard({ post, onPostClick, hideRepost = false }: { post: Post; onPostClick?: () => void; hideRepost?: boolean }) {
  const { user: currentUser } = useAuth();
  const [showFullContent, setShowFullContent] = useState(false);
  const [showThreadedComments, setShowThreadedComments] = useState(false);
  const [showThreadCreator, setShowThreadCreator] = useState(false);
  const [localPost, setLocalPost] = useState(post);
  
  useEffect(() => {
    setLocalPost(post);
  }, [post]);
  const {
    isPostLiked,
    isPostSaved,
    isPostReposted,
    likePost,
    unlikePost,
    savePost,
    unsavePost,
    repostPost,
    unrepostPost
  } = useUserInteractions();
  const { getReplyCount } = useReplies();
  const { deletePost } = usePostDistribution();
  const navigate = useNavigate();
  const location = useLocation();
  const postAny = post as any;
  const isOwnPost = !!currentUser?.id && (post.userId === currentUser.id || postAny.user?.id === currentUser.id);
  const authorName = isOwnPost
    ? (currentUser?.name || post.authorName || 'You')
    : (post.authorName || postAny.author?.name || postAny.displayName ||
       postAny.userName || postAny.user?.name || postAny.name || 'Unknown');
  const authorHandle = isOwnPost
    ? (currentUser?.username || post.authorHandle || 'you')
    : (post.authorHandle || postAny.author?.handle || postAny.author?.username ||
       postAny.username || postAny.handle || postAny.user?.username ||
       postAny.user?.handle || 'unknown');
  const authorAvatar = isOwnPost
    ? (currentUser?.avatar || post.authorAvatar || null)
    : (post.authorAvatar || postAny.author?.avatar || postAny.author?.profileImage ||
       postAny.avatar || postAny.user?.avatar || null);
  
  const impressionsCount = useMemo(() => {
    const isDemoPost = post.id.startsWith('sp') || 
                       post.id.startsWith('p-') || 
                       post.id.startsWith('post-demo') ||
                       post.id.startsWith('demo') ||
                       post.id.startsWith('refresh');
    
    const isRealUserPost = post.id.includes('p-new-');
    
    if (!isDemoPost || isRealUserPost) {
      return post.impressions || 0;
    }
    
    if (post.impressions && post.impressions > 0) return post.impressions;
    
    const hash = post.id.split('').reduce((acc, char) => acc + char.charCodeAt(0), 0);
    const baseImpressions = 100 + (hash % 900);
    const multiplier = 10 + (hash % 40);
    
    const initialEngagement = (post.likes || 0) + (post.comments || 0) + (post.shares || 0);
    
    return Math.floor(baseImpressions + (initialEngagement * multiplier));
  }, [post.id, post.impressions]);
  
  const postRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const isRealUserPost = post.id.includes('p-new-');
    const isDemoPost = !isRealUserPost && (
      post.id.startsWith('sp') || post.id.startsWith('p-') ||
      post.id.startsWith('post-demo') || post.id.startsWith('demo') ||
      post.id.startsWith('refresh')
    );

    if (isDemoPost || _sessionViewedPosts.has(post.id) || !postRef.current) return;

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting && entry.intersectionRatio >= 0.5 && !_sessionViewedPosts.has(post.id)) {
            _sessionViewedPosts.add(post.id);

            try {
              const posts = JSON.parse(localStorage.getItem('lokips_all_posts') || '[]');
              const postIndex = posts.findIndex((p: any) => p.id === post.id);

              if (postIndex !== -1) {
                posts[postIndex].impressions = (posts[postIndex].impressions || 0) + 1;
                localStorage.setItem('lokips_all_posts', JSON.stringify(posts));

                window.dispatchEvent(new CustomEvent('lokips-impression-updated', {
                  detail: { postId: post.id, impressions: posts[postIndex].impressions }
                }));
              }
            } catch (error) {
              console.error('Failed to track impression:', error);
            }
          }
        });
      },
      { threshold: 0.5 }
    );

    observer.observe(postRef.current);

    return () => observer.disconnect();
  }, [post.id]);
  
  const author = {
    id: post.userId,
    name: authorName,
    username: authorHandle,
    avatar: authorAvatar,
    isFollowing: false,
  };
  
  const isClubPost = post.isClubPost === true && post.clubName && post.clubId;
  const isOnProfilePage = location.pathname.includes('/profile');
  
  const readEngagementFromStorage = () => {
    return {
      isLiked: !!post.isLiked,
      isReposted: !!post.isReposted,
      likesCount: post.likes ?? 0,
      repostsCount: post.reposts ?? 0,
    };
  };

  const initialEngagement = readEngagementFromStorage();
  const isLiked = initialEngagement.isLiked;
  const isReposted = initialEngagement.isReposted;
  const [savedState, setSavedState] = useState<boolean>(!!post.isSaved);
  const isSaved = savedState;

  const [likesCount, setLikesCount] = useState(initialEngagement.likesCount);
  const [repostsCount, setRepostsCount] = useState(initialEngagement.repostsCount);
  const [likedState, setLikedState] = useState(initialEngagement.isLiked);
  const [repostedState, setRepostedState] = useState(initialEngagement.isReposted);
  const [showShareModal, setShowShareModal] = useState(false);
  const [showReportModal, setShowReportModal] = useState(false);
  const [showCommentModal, setShowCommentModal] = useState(false);
  const [showPostDetail, setShowPostDetail] = useState(false);
  const [showPostOptions, setShowPostOptions] = useState(false);
  const [isHidden, setIsHidden] = useState(false);
  const [menuPosition, setMenuPosition] = useState({ top: 0, left: 0 });
  const menuButtonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const refresh = () => {
      const eng = readEngagementFromStorage();
      setLikesCount(eng.likesCount);
      setRepostsCount(eng.repostsCount);
      setLikedState(eng.isLiked);
      setRepostedState(eng.isReposted);
    };
    refresh();
    window.addEventListener('lokips-posts-changed', refresh);
    return () => window.removeEventListener('lokips-posts-changed', refresh);
  }, [post.id, post.likes, post.reposts]);


  const handleLike = async (e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    const next = !likedState;
    setLikedState(next);
    setLikesCount((c) => Math.max(0, next ? c + 1 : c - 1));
    try {
      if (next) await apiLikePost(post.id);
      else await apiUnlikePost(post.id);
    } catch (err) {
      setLikedState(!next);
      setLikesCount((c) => Math.max(0, next ? c - 1 : c + 1));
      console.error('like failed:', err);
    }
  };

  const handleRepost = async (e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    const next = !repostedState;
    setRepostedState(next);
    setRepostsCount((c) => Math.max(0, next ? c + 1 : c - 1));
    try {
      if (next) await apiRepostPost(post.id);
      else await apiUnrepostPost(post.id);
    } catch (err) {
      setRepostedState(!next);
      setRepostsCount((c) => Math.max(0, next ? c - 1 : c + 1));
      console.error('repost failed:', err);
    }
  };

  const handleSave = async (e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    const next = !savedState;
    setSavedState(next);
    try {
      if (next) await apiSavePost(post.id);
      else await apiUnsavePost(post.id);
      window.dispatchEvent(new CustomEvent('lokips-post-saved-changed', { detail: { postId: post.id, saved: next } }));
    } catch (err) {
      setSavedState(!next);
      console.error('save failed:', err);
    }
  };
  
  
  const handleSavePost = () => {
    if (isSaved) {
      unsavePost(post.id);
      alert('Post removed from saved');
    } else {
      savePost(post.id, post);
      alert('Post saved!');
    }
    setShowPostOptions(false);
  };
  
  const handleReportPost = () => {
    setShowPostOptions(false);
    alert('Thank you for your report. We will review this post.');
  };

  
  const updateMenuPosition = () => {
    if (menuButtonRef.current) {
      const rect = menuButtonRef.current.getBoundingClientRect();
      const menuHeight = 400;
      const menuWidth = 250;
      
      let top = rect.bottom + 8;
      let left = rect.right - menuWidth;
      
      if (top + menuHeight > window.innerHeight) {
        top = Math.max(10, rect.top - menuHeight - 8);
      }
      
      if (left < 10) {
        left = 10;
      }
      
      if (left + menuWidth > window.innerWidth - 10) {
        left = window.innerWidth - menuWidth - 10;
      }
      
      setMenuPosition({ top, left });
    }
  };
  
  useEffect(() => {
    if (showPostOptions) {
      let ticking = false;
      
      const handleScroll = () => {
        if (!ticking) {
          requestAnimationFrame(() => {
            updateMenuPosition();
            ticking = false;
          });
          ticking = true;
        }
      };
      
      const handleResize = () => updateMenuPosition();
      
      window.addEventListener('scroll', handleScroll, { passive: true });
      window.addEventListener('resize', handleResize);
      
      return () => {
        window.removeEventListener('scroll', handleScroll);
        window.removeEventListener('resize', handleResize);
      };
    }
  }, [showPostOptions]);
  
  useEffect(() => {
    if (showPostOptions) {
      const handleClickOutside = (event: MouseEvent) => {
        if (menuButtonRef.current && !menuButtonRef.current.contains(event.target as Node)) {
          const menuElement = document.querySelector('[data-menu-version="v224-restored"]');
          if (menuElement && !menuElement.contains(event.target as Node)) {
            setShowPostOptions(false);
          }
        }
      };
      
      document.addEventListener('mousedown', handleClickOutside);
      return () => document.removeEventListener('mousedown', handleClickOutside);
    }
  }, [showPostOptions]);
  
  if (isHidden) {
    return null;
  }

  const handleComment = (content: string) => {
    console.log('New comment:', content);
  };

  const handlePostClick = (e: React.MouseEvent) => {
    if (showPostOptions) {
      setShowPostOptions(false);
      return;
    }
    
    const target = e.target as HTMLElement;
    
    if (target.closest('button') || 
        target.closest('a') || 
        target.closest('[role="button"]') ||
        target.closest('input') ||
        target.closest('textarea')) {
      return;
    }
    
    e.preventDefault();
    e.stopPropagation();
    if (onPostClick) {
      onPostClick();
    } else {
      setShowPostDetail(true);
    }
  };

  return (
    <>
      <Card ref={postRef} data-post-id={post.id} className="border-0 border-b border-border/50 bg-card overflow-visible rounded-none shadow-none cursor-pointer hover:bg-muted/30 transition-colors w-full" onClick={handlePostClick}>
        {(post as any).isPinned && (
          <div className="px-3 pt-2 sm:px-4 flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
            <span aria-hidden>📌</span>
            <span>Pinned post</span>
          </div>
        )}
        <CardHeader className="px-3 py-3 sm:p-4 flex flex-row items-start justify-between space-y-0">
          <div className="flex gap-2 flex-1 min-w-0">
            <button
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                navigate(`/profile/${author?.username}`);
              }}
              className="hover:opacity-80 transition-opacity flex-shrink-0"
            >
              <UserAvatar
                name={author?.name || 'User'}
                imageUrl={author?.avatar}
                size="sm"
                className="border border-border"
              />
            </button>
            <div className="flex flex-col flex-1 min-w-0">
              <div className="flex items-center gap-0.5 min-w-0">
                <button
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    navigate(`/profile/${author?.username}`);
                  }}
                  className="text-left font-bold text-sm leading-tight flex-shrink-0 hover:underline"
                  style={{ maxWidth: 'fit-content' }}
                >
                  {author?.name}
                </button>
                {(() => { const t = normalizeTier((post as any).authorSubscriptionTier) ?? getUserSubscriptionTier(post.userId || ""); return t ? <SubscriptionBadge tier={t} size={13} /> : null; })()}
                {isUserVerified(post.userId) && <VerifiedBadge size={14} />}
                <span className="text-muted-foreground text-sm leading-tight flex-shrink-0">@{author?.username}</span>
                <span className="text-muted-foreground/50 flex-shrink-0">·</span>
                <span className="text-muted-foreground text-sm flex-shrink-0">{getRelativeTime(post.timestamp)}</span>
                
                {isClubPost && isOnProfilePage && (
                  <>
                    <span className="text-muted-foreground/50 flex-shrink-0">·</span>
                    <span
                      className="club-post-tag"
                      onClick={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        navigate(`/club/${post.clubId}`);
                      }}
                    >
                      👥 {post.clubName}
                    </span>
                  </>
                )}
              </div>
            </div>
          </div>
          <MeatballMenu post={post} />
        </CardHeader>



        <CardContent className="px-3 py-0 pb-3">
          <div className="linkedin-body-lg text-foreground whitespace-pre-wrap">
            {post.content.length > 140 && !showFullContent ? (
              <>
                {renderContentWithHashtags(post.content.substring(0, 140), navigate)}...
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    setShowFullContent(true);
                  }}
                  className="text-primary hover:underline ml-2 font-medium"
                >
                  Show more
                </button>
              </>
            ) : (
              <>
                {renderContentWithHashtags(post.content, navigate)}
                {post.content.length > 140 && showFullContent && (
                  <button
                    onClick={() => setShowFullContent(false)}
                    className="text-primary hover:underline ml-2 font-medium"
                  >
                    Show less
                  </button>
                )}
              </>
            )}
          </div>

          {(post as any).codeSnippets && (post as any).codeSnippets.length > 0 && (
            <div style={{ marginLeft: 0 }}>
              {(post as any).codeSnippets.map((snippet: any, i: number) => (
                <CodeSnippetBlock key={snippet.id || i} snippet={snippet} />
              ))}
            </div>
          )}

          {(() => {
            const mediaUrl: string | null = (() => {
              if (post.media) {
                const url = Array.isArray(post.media) ? post.media[0] : post.media as string;
                if (url && url.length > 0) return url;
              }
              if ((post as any).videos && (post as any).videos.length > 0) {
                const v = (post as any).videos[0];
                if (v && v.length > 0) return v;
              }
              return null;
            })();

            if (!mediaUrl) {
              if ((post as any).mediaType === 'video') {
                return (
                  <div className="mt-3 rounded-xl overflow-hidden border border-border/50 bg-black/80 flex items-center justify-center" style={{ minHeight: 120 }}>
                    <span className="text-white/60 text-sm">📹 Video unavailable (storage limit)</span>
                  </div>
                );
              }
              return null;
            }

            const isVideo = (post as any).mediaType === 'video' ||
                           !!(mediaUrl.match(/\.(mp4|webm|ogg|mov)$/i)) ||
                           mediaUrl.includes('video') ||
                           mediaUrl.startsWith('data:video/');

            return (
              <div className="mt-3 rounded-xl overflow-hidden border border-border/50">
                {isVideo ? (
                  <FeedVideo
                    src={mediaUrl}
                    postId={post.id}
                    className="w-full rounded-xl"
                  />
                ) : (
                  <img src={mediaUrl} alt="" className="w-full object-cover max-h-[400px] hover:opacity-95 transition-opacity" />
                )}
              </div>
            );
          })()}

          {false && (
            <div className="mt-3 space-y-3">
              {(post as any).videos.map((video: string, index: number) => (
                <VideoPlayer
                  key={index}
                  src={video}
                  className="w-full rounded-xl overflow-hidden"
                  autoPlay={false}
                />
              ))}
            </div>
          )}
          
          {!post.media && (post as any).images && (post as any).images.length > 0 && (
            <div className="mt-3 grid gap-2 rounded-xl overflow-hidden">
              {(post as any).images.length === 1 ? (
                <img 
                  src={(post as any).images[0]} 
                  alt="Post image" 
                  className="w-full object-cover max-h-[400px] hover:opacity-95 transition-opacity" 
                />
              ) : (
                <div className={`grid gap-2 ${
                  (post as any).images.length === 2 ? 'grid-cols-2' : 
                  (post as any).images.length === 3 ? 'grid-cols-2' : 
                  'grid-cols-2'
                }`}>
                  {(post as any).images.map((image: string, index: number) => (
                    <img 
                      key={index}
                      src={image} 
                      alt={`Post image ${index + 1}`} 
                      className={`w-full object-cover hover:opacity-95 transition-opacity ${
                        (post as any).images.length === 3 && index === 0 ? 'row-span-2 h-full' : 'h-48'
                      }`}
                    />
                  ))}
                </div>
              )}
            </div>
          )}
        </CardContent>


        <CardFooter className="px-3 py-2">
          <UniversalPostActions 
            post={localPost}
            size="sm"
            variant="default"
            className="w-full"
            showRepost={!hideRepost}
            impressionsCount={impressionsCount}
          />
        </CardFooter>
      </Card>

      <UniversalShareModal 
        isOpen={showShareModal}
        onClose={() => setShowShareModal(false)}
        item={post}
        itemType="post"
        title={`Post by ${author?.name || 'User'}`}
      />
      
      <ReportPostModal
        post={post}
        author={author}
        isOpen={showReportModal}
        onClose={() => setShowReportModal(false)}
      />
      {showThreadedComments && (
        <div
          className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
          onClick={() => setShowThreadedComments(false)}
        >
          <div
            className="w-full max-w-2xl max-h-[90vh] overflow-y-auto bg-background rounded-lg shadow-lg p-4"
            onClick={(e) => e.stopPropagation()}
          >
            <PostReplyThread
              postId={post.id}
              postOwnerId={post.userId}
              postAuthorHandle={post.authorHandle}
              defaultExpanded={true}
            />
          </div>
        </div>
      )}
      
      <ThreadCreator
        initialPost={post}
        onThreadCreate={(threadPosts) => {
          console.log('Thread created:', threadPosts);
        }}
        onClose={() => setShowThreadCreator(false)}
        isOpen={showThreadCreator}
      />
      
      <PostDetailModal
        isOpen={showPostDetail}
        onClose={() => setShowPostDetail(false)}
        post={post}
        onLike={handleLike}
        onRepost={handleRepost}
        onShare={() => {
          track('post_shared', { post_id: post.id, dest: 'external' });
          setShowShareModal(true);
        }}
        onComment={handleComment}
      />
    </>
  );
}

export function UserCard({ user }: { user: User }) {
  return (
    <Card className="border-black/20 bg-card p-4 hover:bg-accent/5 transition-colors cursor-pointer group">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <UserAvatar 
            name={user.name}
            imageUrl={user.avatar}
            size="md"
          />
          <div className="flex flex-col">
            <div className="flex items-center gap-1">
              <h4 className="font-bold text-sm">{user.name}</h4>
              {user.isVerified && <CheckCircle2 className="w-3.5 h-3.5 text-primary" />}
            </div>
            <span className="text-xs text-muted-foreground">@{user.username}</span>
            <p className="text-xs text-muted-foreground mt-1 line-clamp-1">{user.bio}</p>
          </div>
        </div>
        <Button size="sm" variant="outline" className="rounded-full font-bold h-8 group-hover:bg-primary group-hover:text-primary-foreground transition-all">
          Follow
        </Button>
      </div>
    </Card>
  );
}

export function TrendingCard({ title, items }: { title: string, items: any[] }) {
  return (
    <Card className="border-black/20 bg-card overflow-hidden">
      <div className="p-4 border-b border-border flex items-center gap-2">
        <TrendingUp className="w-4 h-4 text-primary" />
        <h3 className="font-bold">{title}</h3>
      </div>
      <div className="flex flex-col">
        {items.map((item, idx) => (
          <div 
            key={idx} 
            className="p-4 hover:bg-accent/50 transition-colors cursor-pointer border-b border-border/50 last:border-0 group"
          >
            <div className="flex justify-between items-start">
              <div>
                <span className="text-[10px] uppercase font-bold text-muted-foreground tracking-wider">
                  {item.category || 'Trending'}
                </span>
                <h4 className="font-semibold text-sm group-hover:text-primary transition-colors">
                  {item.name || item.tag || item.content}
                </h4>
                <span className="text-xs text-muted-foreground">
                  {item.stat || `${formatCompactNumber(item.count || 0)} posts`}
                </span>
              </div>
              {item.imageUrl && (
                <img src={item.imageUrl} alt="" className="w-12 h-12 rounded-lg object-cover" />
              )}
            </div>
          </div>
        ))}
      </div>
      <div className="p-3 bg-muted/20">
        <Button variant="link" className="text-primary text-xs p-0 h-auto font-bold">
          Show more
        </Button>
      </div>
    </Card>
  );
}

export function XPostStyleToolCard({ tool }: { tool: AITool }) {
  const navigate = useNavigate();
  const seller = MOCK_USERS.find(u => u.id === tool.sellerId);
  const [showShareModal, setShowShareModal] = useState(false);
  
  const formatCurrency = (price: number | 'free') => {
    if (price === 'free') return 'Free';
    return `$${price}`;
  };
  
  const handleShare = async (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    
    const shareData = {
      title: tool.name,
      text: tool.tagline,
      url: `${window.location.origin}/tool/${tool.id}`
    };
    
    if (navigator.share) {
      try {
        await navigator.share(shareData);
      } catch (error) {
        console.log('Share cancelled');
      }
    } else {
      try {
        await navigator.clipboard.writeText(shareData.url);
        alert('Link copied to clipboard!');
      } catch (error) {
        console.error('Failed to copy link');
      }
    }
  };

  const formatCompactNumber = (num: number) => {
    if (num >= 1000000) return `${(num / 1000000).toFixed(1)}M`;
    if (num >= 1000) return `${(num / 1000).toFixed(1)}K`;
    return num.toString();
  };

  return (
    <motion.div
      whileHover={{ y: -2 }}
      transition={{ type: 'spring', stiffness: 300, damping: 20 }}
      className="bg-card border border-border rounded-2xl p-4 hover:shadow-lg transition-all duration-300 cursor-pointer h-full flex flex-col"
      onClick={() => navigate(`/tool/${tool.id}`)}
    >
      <div className="flex items-start gap-3 mb-4">
        <img 
          src={seller?.avatar} 
          alt={seller?.name}
          className="w-10 h-10 rounded-full flex-shrink-0"
        />
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <h4 className="font-semibold text-[11px] sm:text-xs min-w-0" style={{ wordBreak: 'break-word', lineHeight: '1.2' }}>{seller?.name}</h4>
            {seller?.isVerified && (
              <div className="w-4 h-4 bg-primary rounded-full flex items-center justify-center flex-shrink-0">
                <span className="text-primary-foreground text-xs">✓</span>
              </div>
            )}
            <span className="text-xs text-muted-foreground">@{seller?.username}</span>
          </div>
          <p className="text-xs text-muted-foreground">
            {new Date(tool.publishedAt).toLocaleDateString()}
          </p>
        </div>
        <button className="p-1 hover:bg-accent rounded-full transition-colors">
          <MoreHorizontal className="w-4 h-4 text-muted-foreground" />
        </button>
      </div>

      <div className="space-y-3 flex-1 flex flex-col">
        <div className="relative aspect-video overflow-hidden rounded-xl bg-muted">
          <img 
            src={tool.imageUrl} 
            alt={tool.name} 
            className="w-full h-full object-cover"
          />
          <div className="absolute top-2 right-2 flex gap-2">
            <Badge className="bg-background/90 backdrop-blur-sm text-foreground border-none text-xs">
              {tool.type === 'Tools' ? <Layers className="w-3 h-3 mr-1" /> : null}
              {tool.type.toUpperCase()}
            </Badge>
            {tool.parameters && (
              <Badge variant="secondary" className="bg-primary/90 text-primary-foreground border-none font-mono text-xs">
                {tool.parameters}
              </Badge>
            )}
          </div>
        </div>

        <div className="space-y-2 flex-1">
          <div className="flex items-start justify-between gap-2">
            <h3 className="font-bold text-lg leading-tight hover:text-primary transition-colors">
              {tool.name}
            </h3>
            <span className="font-bold text-primary text-lg flex-shrink-0">
              {formatCurrency(tool.price)}
            </span>
          </div>
          
          <p className="text-muted-foreground text-sm line-clamp-2">
            {tool.tagline}
          </p>

          <div className="flex items-center gap-2 text-sm">
            <span className="text-muted-foreground text-xs font-medium uppercase bg-secondary/50 px-2 py-1 rounded-full">{tool.category}</span>
          </div>

          <div className="flex flex-wrap gap-1 min-h-[28px] items-start">
            {tool.tags.slice(0, 3).map(tag => (
              <span key={tag} className="text-xs px-2 py-1 rounded-full bg-secondary text-secondary-foreground font-medium">
                #{tag}
              </span>
            ))}
          </div>
        </div>
      </div>

      <div className="pt-3 mt-3 border-t border-border/50 space-y-3">
        <div className="flex items-center gap-6 text-muted-foreground">
          <button 
            className="flex items-center gap-1 hover:text-blue-500 transition-colors"
            onClick={(e) => {
              e.stopPropagation();
              navigate(`/tool/${tool.id}`);
            }}
          >
            <MessageSquare className="w-4 h-4" />
            <span className="text-xs">{formatCompactNumber(tool.commentsCount || 0)}</span>
          </button>
          
          <button
            className="flex items-center gap-1 hover:text-green-500 transition-colors relative z-10"
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              console.log('📲 XPost Share button clicked for tool:', tool.name);
              setShowShareModal(true);
            }}
            onMouseDown={(e) => e.stopPropagation()}
            onTouchStart={(e) => e.stopPropagation()}
          >
            <Share2 className="w-4 h-4" />
            <span className="text-xs">{formatCompactNumber(tool.sharesCount || 0)}</span>
          </button>

          <button className="flex items-center gap-1 hover:text-red-500 transition-colors">
            <Heart className="w-4 h-4" />
            <span className="text-xs">{formatCompactNumber(tool.likesCount || 0)}</span>
          </button>

          <div className="flex items-center gap-1 text-muted-foreground cursor-default">
            <BarChart3 className="w-4 h-4" />
            <span className="text-xs">{formatImpressions(tool.impressions || tool.likesCount || 0)}</span>
          </div>
        </div>
        
        <Button 
          className="w-full h-10 rounded-xl bg-primary text-primary-foreground hover:bg-primary/90 font-semibold"
          onClick={(e) => {
            e.stopPropagation();
            navigate(`/tool/${tool.id}`);
          }}
        >
          View Details
        </Button>
      </div>
      
      <UniversalShareModal 
        isOpen={showShareModal}
        onClose={() => setShowShareModal(false)}
        item={tool}
        itemType="tool"
        title={tool.name}
      />
    </motion.div>
  );
}