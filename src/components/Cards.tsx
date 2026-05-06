import React, { useState, useRef, useEffect, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { Link, useNavigate, useLocation } from 'react-router-dom';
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
import { Card, CardContent, CardFooter, CardHeader } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { UserAvatar } from '@/components/UserAvatar';
import { VideoPlayer } from '@/components/VideoPlayer';
import { MeatballMenu } from '@/components/MeatballMenu';
import { VerifiedBadge, isUserVerified, SubscriptionBadge, getUserSubscriptionTier } from '@/components/VerifiedBadge';
import { CodeSnippetBlock } from '@/components/CodeSnippet';

// Utility function to render text with clickable hashtags, @mentions, and inline code (backticks)
const renderContentWithHashtags = (content: string, navigate: any) => {
  // Split by backtick code, @mentions AND hashtags
  const parts = content.split(/(`[^`]+`|@\w+|#\w+)/g);
  return parts.map((part, index) => {
    // Inline code with backticks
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
    // @mentions — render as clickable blue text, navigate to profile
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
    // Hashtags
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
// Module-level Set: persists across component remounts within the same browser tab session.
// Prevents the same tool impression from being counted more than once per session.
const _sessionViewedTools = new Set<string>();

// Module-level Set for post impressions: survives tab-switches and remounts.
// One impression per post per browser session — same behaviour as X.com.
const _sessionViewedPosts = new Set<string>();

import { CommentThread } from '@/components/CommentThread';
import { ThreadedCommentSystem } from '@/components/ThreadedCommentSystem';
import { ThreadCreator } from '@/components/ThreadCreator';
import { UniversalPostActions } from '@/components/UniversalPostActions';
import { cn } from '@/lib/utils';

/**
 * AIToolCard - Used in Web Network and Profile to showcase AI Tools/Models
 */
export function AIToolCard({ tool }: { tool: AITool }) {
  const navigate = useNavigate();
  const { user: currentUser } = useAuth();
  const {
    isToolLiked,
    isToolSaved,
    likeTool,
    unlikeTool,
    saveTool,
    unsaveTool
  } = useUserInteractions();
  
  // Normalize tool data with safety fallbacks to prevent crashes
  const safeTool = {
    ...tool,
    tagline: tool.tagline || tool.description || '',
    name: tool.name || 'Untitled',
    description: tool.description || '',
    category: tool.category || 'Other',
    imageUrl: tool.imageUrl || '/placeholder-tool.png',
    price: tool.price || 'Free',
    commentsCount: tool.commentsCount || 0,
    sharesCount: tool.sharesCount || 0,
    likesCount: tool.likesCount || 0,
  };
  
  // Debug log to verify tool name vs publisher name
  if (process.env.NODE_ENV === 'development') {
    console.log('🔧 AIToolCard rendering:', {
      toolId: safeTool.id,
      toolName: safeTool.name,
      publisherName: (tool as any).publisherName,
      verification: 'Tool name should be from form, NOT publisher name'
    });
  }
  
  // Find seller from MOCK_USERS or create fallback from tool data
  const toolData = safeTool as any; // Type assertion for user-published tools with extra fields
  const baseSeller = MOCK_USERS.find(u => u.id === safeTool.sellerId) || {
    id: safeTool.sellerId || toolData.publisherId || 'unknown',
    name: toolData.publisherName || 'Unknown Publisher',
    username: toolData.publisherHandle || 'unknown',
    avatar: toolData.publisherAvatar || null,
  };

  const getSellerStatus = (_sellerId: string) => {
    try {
      const currentUser = JSON.parse(localStorage.getItem('lokips_current_user') || 'null');
      if (currentUser && currentUser.id === _sellerId) {
        return { isHiring: currentUser.isHiring || false, openToWork: currentUser.openToWork || false };
      }
    } catch { /* ignore */ }
    return { isHiring: false, openToWork: false };
  };

  const sellerId = (baseSeller as any).id;
  const [sellerStatus, setSellerStatus] = useState(() => getSellerStatus(sellerId));

  useEffect(() => {
    setSellerStatus(getSellerStatus(sellerId));
    const handler = () => setSellerStatus(getSellerStatus(sellerId));
    window.addEventListener('lokips-profile-updated', handler);
    return () => window.removeEventListener('lokips-profile-updated', handler);
  }, [sellerId]);

  const seller = { ...baseSeller, ...sellerStatus };
  const [isTaglineExpanded, setIsTaglineExpanded] = useState(false);
  
  // Check if current user is the owner
  const isOwner = currentUser?.id === safeTool.sellerId || 
                  currentUser?.id === (toolData.publisherId) || 
                  currentUser?.id === (toolData.userId);
  
  // Use context state instead of local state
  const isLiked = isToolLiked(safeTool.id);
  const isSaved = isToolSaved(safeTool.id);
  const [showMoreOptions, setShowMoreOptions] = useState(false);
  const [showShareModal, setShowShareModal] = useState(false);
  
  // likesCount in localStorage is the persisted ground truth.
  // likeTool()/unlikeTool() already write the updated count to localStorage,
  // so do NOT add +1 for isLiked — that would double-count the like.
  const actualLikesCount = safeTool.likesCount || 0;
  
  // Calculate impressions once and memoize - STATIC
  const toolImpressionsCount = useMemo(() => {
    // Only generate mock impressions for demo tools (IDs starting with 'tool-' followed by number < 1000)
    const isDemoTool = safeTool.id.startsWith('tool-') && parseInt(safeTool.id.split('-')[1]) < 1000;
    
    if (!isDemoTool) {
      // Real user tool - use actual impressions (can be 0)
      return safeTool.impressions || 0;
    }
    
    // Demo tools only: Generate stable impressions based ONLY on tool ID
    if (safeTool.impressions && safeTool.impressions > 0) return safeTool.impressions;
    
    const hash = safeTool.id.split('').reduce((acc, char) => acc + char.charCodeAt(0), 0);
    const baseImpressions = 500 + (hash % 1500); // 500-2000 base
    const multiplier = 10 + (hash % 40); // 10-50x multiplier
    const initialEngagement = (safeTool.likesCount || 0) + (safeTool.commentsCount || 0) + (safeTool.sharesCount || 0);
    
    return Math.floor(baseImpressions + (initialEngagement * multiplier));
  }, [safeTool.id, safeTool.impressions]); // ONLY id and impressions
  
  // ✅ REAL IMPRESSION TRACKING: Track when tool is viewed
  const toolRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    // Real user tools have IDs like 'tool-1776786626115' (tool- prefix + 13-digit timestamp).
    // Demo tools have IDs like t1, t2, m1, a1 — they never start with 'tool-{large number}'.
    const isDemoTool = !safeTool.id.startsWith('tool-') || parseInt(safeTool.id.split('-')[1]) < 1_000_000_000;

    // Use module-level Set: survives component remount so one page visit = one impression max.
    if (isDemoTool || _sessionViewedTools.has(safeTool.id) || !toolRef.current) {
      return;
    }
    
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          console.log('👁️ Tool visibility:', safeTool.id, 'intersecting:', entry.isIntersecting, 'ratio:', entry.intersectionRatio);
          
          // Tool is visible >= 50% and hasn't been counted this session
          if (entry.isIntersecting && entry.intersectionRatio >= 0.5 && !_sessionViewedTools.has(safeTool.id)) {
            _sessionViewedTools.add(safeTool.id);
            
            // Increment impression count in localStorage
            try {
              // Check both live and offline tools
              const liveTools = JSON.parse(localStorage.getItem('lokips_user_tools') || '[]');
              const offlineTools = JSON.parse(localStorage.getItem('lokips_offline_tools') || '[]');
              
              const liveIndex = liveTools.findIndex((t: any) => t.id === safeTool.id);
              const offlineIndex = offlineTools.findIndex((t: any) => t.id === safeTool.id);
              
              if (liveIndex !== -1) {
                liveTools[liveIndex].impressions = (liveTools[liveIndex].impressions || 0) + 1;
                localStorage.setItem('lokips_user_tools', JSON.stringify(liveTools));
                console.log('👁️ Impression tracked for tool:', safeTool.id, 'new count:', liveTools[liveIndex].impressions);
                
                // Trigger tools reload event to update UI
                window.dispatchEvent(new CustomEvent('lokips-tools-updated'));
              } else if (offlineIndex !== -1) {
                offlineTools[offlineIndex].impressions = (offlineTools[offlineIndex].impressions || 0) + 1;
                localStorage.setItem('lokips_offline_tools', JSON.stringify(offlineTools));
                console.log('👁️ Impression tracked for offline tool:', safeTool.id, 'new count:', offlineTools[offlineIndex].impressions);
                
                // Trigger tools reload event to update UI
                window.dispatchEvent(new CustomEvent('lokips-tools-updated'));
              } else {
                console.warn('⚠️ Tool not found in localStorage:', safeTool.id, 'This is likely a demo tool');
              }
            } catch (error) {
              console.error('Failed to track tool impression:', error);
            }
          }
        });
      },
      { threshold: 0.5 } // Trigger when 50% of tool is visible
    );
    
    observer.observe(toolRef.current);
    
    return () => observer.disconnect();
  }, [safeTool.id]);
  
  // Truncate tagline to 50 characters with safety check
  const TAGLINE_LIMIT = 50;
  const shouldTruncate = (safeTool.tagline || '').length > TAGLINE_LIMIT;
  const displayTagline = shouldTruncate
    ? safeTool.tagline.slice(0, TAGLINE_LIMIT) + '...'
    : safeTool.tagline;
    
  // Handle card click to navigate to tool details
  const handleCardClick = (e: React.MouseEvent) => {
    // Don't navigate if clicking on interactive elements
    const target = e.target as HTMLElement;
    const isInteractiveElement = target.closest('button') || 
                                target.closest('a') || 
                                target.closest('[role="button"]');
    
    if (!isInteractiveElement) {
      navigate(`/tool/${safeTool.id}`);
    }
  };
  
  // Handle share functionality
  const handleShare = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    console.log('📲 Share button clicked for tool:', safeTool.name);
    setShowShareModal(true);
  };
  
  // Handle like functionality
  const handleLike = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (isLiked) {
      unlikeTool(safeTool.id);
    } else {
      likeTool(safeTool.id);
    }
  };
  
  const handleSave = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (isSaved) {
      unsaveTool(safeTool.id);
    } else {
      saveTool(safeTool.id);
    }
  };
  
  return (
    <motion.div
      ref={toolRef}
      whileHover={{ y: -2 }}
      transition={{ type: 'spring', stiffness: 300, damping: 20 }}
      className="w-full h-full"
    >
      {/* X.com Style Tool Card - Fixed Height */}
      <Card
        className="border border-black/20 bg-card hover:bg-accent/5 transition-all duration-200 w-full h-full flex flex-col cursor-pointer rounded-2xl sm:rounded-2xl rounded-lg shadow-sm hover:shadow-md mobile-tool-card"
        onClick={handleCardClick}
      >
        {/* Header - Publisher Info */}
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
                  isHiring={(seller as any)?.isHiring || false}
                  openToWork={(seller as any)?.openToWork || false}
                  showOutline={true}
                />
              </button>
              <div className="min-w-0 flex-1 overflow-hidden">
                {/* Row 1: Name + Verified Badge side by side */}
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
                {/* Row 2: @username */}
                <p className="text-[10px] sm:text-xs text-muted-foreground truncate" style={{ lineHeight: '1', marginTop: 1 }}>
                  @{seller?.username}
                </p>
                {/* Row 3: Category + Parameters badges */}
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

        {/* Media Block - Tool Image */}
        <div className="px-2 sm:px-4 pb-2 sm:pb-3 flex-shrink-0">
          <div className="relative aspect-video rounded-lg sm:rounded-2xl overflow-hidden border border-border">
            <img 
              src={safeTool.imageUrl} 
              alt={safeTool.name} 
              className="w-full h-full object-cover"
            />
          </div>
        </div>

        {/* Content - Flexible area */}
        <div className="px-2 sm:px-4 pb-2 sm:pb-3 flex-1 flex flex-col">
          <Link to={`/tool/${safeTool.id}`} className="group">
            <h3 className="font-bold text-sm sm:text-lg text-foreground group-hover:text-primary transition-colors mb-1 sm:mb-2">
              {safeTool.name}
            </h3>
          </Link>
          
          {/* Tagline - Max 50 characters */}
          <div className="mb-2 sm:mb-3 flex-1">
            <p className="text-muted-foreground leading-relaxed text-xs sm:text-base line-clamp-2">
              {displayTagline}
            </p>
          </div>
        </div>

        {/* Interaction Bar - X.com Style */}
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
                <span className="text-xs sm:text-sm">{formatCompactNumber(safeTool.commentsCount || 0)}</span>
              </button>
              
              <button
                className="hidden sm:flex items-center gap-1 sm:gap-2 text-muted-foreground hover:text-green-600 transition-colors group relative z-10"
                onClick={handleShare}
                onMouseDown={(e) => e.stopPropagation()}
                onTouchStart={(e) => e.stopPropagation()}
              >
                <Share2 className="w-4 h-4 sm:w-5 sm:h-5 group-hover:bg-green-600/10 rounded-full p-0.5" />
                <span className="text-xs sm:text-sm">{formatCompactNumber(safeTool.sharesCount || 0)}</span>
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

              {/* Impressions - always last */}
              <div className="flex items-center gap-1 sm:gap-2 text-muted-foreground cursor-default">
                <BarChart3 className="w-4 h-4 sm:w-5 sm:h-5" />
                <span className="text-xs sm:text-sm">
                  {formatImpressions(toolImpressionsCount)}
                </span>
              </div>
            </div>

          </div>
        </div>
        
        {/* More Options Dropdown */}
        {showMoreOptions && (
          <div className="absolute top-16 right-4 z-50 bg-background border border-border rounded-lg shadow-lg py-2 min-w-48">
            {isOwner ? (
              // Owner options
              <>
                {/* Show "Publish to Web Network" for offline tools, "Offline Project" for live tools */}
                {safeTool.listingType === 'offline' ? (
                  <button
                    onClick={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      setShowMoreOptions(false);
                      // Handle publish to web network - move from offline to live
                      if (confirm(`Publish "${safeTool.name}" to Web Network?`)) {
                        try {
                          // Remove from Offline (lokips_offline_tools)
                          const offlineTools = JSON.parse(localStorage.getItem('lokips_offline_tools') || '[]');
                          const updatedOffline = offlineTools.filter((t: any) => t.id !== safeTool.id);
                          localStorage.setItem('lokips_offline_tools', JSON.stringify(updatedOffline));
                          
                          // Add to Web Network (lokips_user_tools)
                          const liveTools = JSON.parse(localStorage.getItem('lokips_user_tools') || '[]');
                          const toolToMove = { ...safeTool, listingType: 'live' };
                          liveTools.push(toolToMove);
                          localStorage.setItem('lokips_user_tools', JSON.stringify(liveTools));
                          
                          // Dispatch event to refresh the page
                          window.dispatchEvent(new CustomEvent('tool-published'));
                          
                          alert('Tool published to Web Network');
                          // Reload page to reflect changes
                          window.location.reload();
                        } catch (error) {
                          console.error('Error publishing tool:', error);
                          alert('Failed to publish tool. Please try again.');
                        }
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
                      // Handle offline project - move to profile
                      if (confirm(`Move "${safeTool.name}" to offline (Profile)?`)) {
                        try {
                          // Remove from Web Network (lokips_user_tools)
                          const liveTools = JSON.parse(localStorage.getItem('lokips_user_tools') || '[]');
                          const updatedLive = liveTools.filter((t: any) => t.id !== safeTool.id);
                          localStorage.setItem('lokips_user_tools', JSON.stringify(updatedLive));
                          
                          // Add to Offline (lokips_offline_tools)
                          const offlineTools = JSON.parse(localStorage.getItem('lokips_offline_tools') || '[]');
                          const toolToMove = { ...safeTool, listingType: 'offline' };
                          offlineTools.push(toolToMove);
                          localStorage.setItem('lokips_offline_tools', JSON.stringify(offlineTools));
                          
                          // Dispatch event to refresh the page
                          window.dispatchEvent(new CustomEvent('tool-published'));
                          
                          alert('Tool moved to offline (Profile section)');
                          // Reload page to reflect changes
                          window.location.reload();
                        } catch (error) {
                          console.error('Error moving tool to offline:', error);
                          alert('Failed to move tool. Please try again.');
                        }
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
                    // Navigate to manage project page
                    navigate(`/manage-projects?tool=${safeTool.id}`);
                  }}
                  className="w-full px-4 py-3 text-left hover:bg-accent/50 transition-colors flex items-center gap-3 text-sm"
                >
                  <Settings className="w-4 h-4" />
                  Manage Project
                </button>
              </>
            ) : (
              // Non-owner options
              <>
                <button
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    setShowMoreOptions(false);
                    // Handle save functionality
                    if (isSaved) {
                      unsaveTool(safeTool.id);
                    } else {
                      saveTool(safeTool.id);
                    }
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
                    // Handle report functionality - open report modal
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
                    // Handle not interested functionality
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
                    // Handle block publisher functionality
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
      
      {/* Share Modal */}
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

/**
 * PostCard - Social feed component (X/LinkedIn mix) - v3.0
 */
export function PostCard({ post, onPostClick, hideRepost = false }: { post: Post; onPostClick?: () => void; hideRepost?: boolean }) {
  const { user: currentUser } = useAuth();
  const [showFullContent, setShowFullContent] = useState(false);
  const [showThreadedComments, setShowThreadedComments] = useState(false);
  const [showThreadCreator, setShowThreadCreator] = useState(false);
  const [localPost, setLocalPost] = useState(post);
  
  // Update local post when prop changes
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
  // Use author fields from post if available, otherwise lookup
  const postAny = post as any;
  const authorName = post.authorName || postAny.author?.name || postAny.displayName || 
                     postAny.userName || postAny.user?.name || postAny.name || 'Unknown';
  const authorHandle = post.authorHandle || postAny.author?.handle || postAny.author?.username || 
                       postAny.username || postAny.handle || postAny.user?.username || 
                       postAny.user?.handle || 'unknown';
  const authorAvatar = post.authorAvatar || postAny.author?.avatar || postAny.author?.profileImage || 
                       postAny.avatar || postAny.user?.avatar || null;
  
  // Calculate impressions once and memoize - STATIC, doesn't change with likes
  // Only depends on post ID to ensure consistency
  const impressionsCount = useMemo(() => {
    // ✅ REAL USER POSTS: Use actual impression count (starts at 0)
    // Only generate mock impressions for demo posts (IDs starting with 'sp', 'p-', 'post-demo', 'demo', 'refresh')
    const isDemoPost = post.id.startsWith('sp') || 
                       post.id.startsWith('p-') || 
                       post.id.startsWith('post-demo') ||
                       post.id.startsWith('demo') ||
                       post.id.startsWith('refresh');
    
    // Real user posts have IDs like 'p-new-{timestamp}' - exclude these from mock impressions
    const isRealUserPost = post.id.includes('p-new-');
    
    if (!isDemoPost || isRealUserPost) {
      // Real user post - use actual impressions (can be 0)
      return post.impressions || 0;
    }
    
    // Demo posts only: Generate stable mock impressions
    if (post.impressions && post.impressions > 0) return post.impressions;
    
    // Generate stable impressions based ONLY on post ID (not engagement)
    // This ensures impressions don't change when user likes/unlikes
    const hash = post.id.split('').reduce((acc, char) => acc + char.charCodeAt(0), 0);
    const baseImpressions = 100 + (hash % 900); // 100-1000 base
    const multiplier = 10 + (hash % 40); // 10-50x multiplier
    
    // Use INITIAL engagement values (from post object, not live state)
    const initialEngagement = (post.likes || 0) + (post.comments || 0) + (post.shares || 0);
    
    return Math.floor(baseImpressions + (initialEngagement * multiplier));
  }, [post.id, post.impressions]); // ONLY post.id and post.impressions - no likes/comments/shares
  
  // ✅ REAL IMPRESSION TRACKING: Track when post is viewed
  // Uses module-level Set so impression is counted only ONCE per browser session,
  // even if the component unmounts and remounts (e.g. switching search tabs).
  const postRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    // Track impressions for real user posts only (not demo posts)
    const isRealUserPost = post.id.includes('p-new-');
    const isDemoPost = !isRealUserPost && (
      post.id.startsWith('sp') || post.id.startsWith('p-') ||
      post.id.startsWith('post-demo') || post.id.startsWith('demo') ||
      post.id.startsWith('refresh')
    );

    // Skip demo posts or posts already counted this session
    if (isDemoPost || _sessionViewedPosts.has(post.id) || !postRef.current) return;

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          // Post is 50%+ visible and not yet counted this session
          if (entry.isIntersecting && entry.intersectionRatio >= 0.5 && !_sessionViewedPosts.has(post.id)) {
            _sessionViewedPosts.add(post.id); // Mark in module-level Set — survives remounts

            // Increment impression count in localStorage
            try {
              const posts = JSON.parse(localStorage.getItem('lokips_all_posts') || '[]');
              const postIndex = posts.findIndex((p: any) => p.id === post.id);

              if (postIndex !== -1) {
                posts[postIndex].impressions = (posts[postIndex].impressions || 0) + 1;
                localStorage.setItem('lokips_all_posts', JSON.stringify(posts));

                // Dispatch impression update event (not a full reload)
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
  
  // ✅ Get latest user status (isHiring / openToWork) — reactive to profile updates
  const getAuthorStatus = (userId: string) => {
    try {
      // Priority 1: current logged-in user → always freshest data
      const currentUser = JSON.parse(localStorage.getItem('lokips_current_user') || 'null');
      if (currentUser && currentUser.id === userId) {
        return {
          isHiring: currentUser.isHiring || false,
          openToWork: currentUser.openToWork || false,
        };
      }
      // Priority 2: all_users store for other users
      const allUsers = JSON.parse(localStorage.getItem('lokips_all_users') || '[]');
      const found = allUsers.find((u: any) => u.id === userId);
      return {
        isHiring: found?.isHiring || false,
        openToWork: found?.openToWork || false,
      };
    } catch {
      return { isHiring: false, openToWork: false };
    }
  };

  // Reactive state — re-reads when profile-updated event fires
  const [authorStatus, setAuthorStatus] = useState(() => getAuthorStatus(post.userId));

  useEffect(() => {
    // Refresh on mount and whenever a profile update is dispatched
    setAuthorStatus(getAuthorStatus(post.userId));
    const handler = () => setAuthorStatus(getAuthorStatus(post.userId));
    window.addEventListener('lokips-profile-updated', handler);
    return () => window.removeEventListener('lokips-profile-updated', handler);
  }, [post.userId]);

  const author = {
    id: post.userId,
    name: authorName,
    username: authorHandle,
    avatar: authorAvatar,
    isFollowing: false,
    isHiring: authorStatus.isHiring,
    openToWork: authorStatus.openToWork,
  };
  
  // Check if this is a club post and we're on a profile page
  const isClubPost = post.isClubPost === true && post.clubName && post.clubId;
  const isOnProfilePage = location.pathname.includes('/profile');
  
  // ✅ Read engagement state live from localStorage (reactive to Videos section changes)
  const readEngagementFromStorage = () => {
    const currentUserData = JSON.parse(localStorage.getItem('lokips_current_user') || '{}');
    const allPosts = JSON.parse(localStorage.getItem('lokips_all_posts') || '[]');
    const stored = allPosts.find((p: any) => p.id === post.id);
    const src = stored || post;
    return {
      isLiked: Array.isArray(src.likedBy) && src.likedBy.includes(currentUserData.id),
      isReposted: Array.isArray(src.repostedBy) && src.repostedBy.includes(currentUserData.id),
      likesCount: src.likes || 0,
      repostsCount: src.reposts || 0,
    };
  };

  const initialEngagement = readEngagementFromStorage();
  const currentUserData = JSON.parse(localStorage.getItem('lokips_current_user') || '{}');
  const isLiked = initialEngagement.isLiked;
  const isReposted = initialEngagement.isReposted;
  const savedPosts = JSON.parse(localStorage.getItem('lokips_saved_posts') || '[]');
  const isSaved = savedPosts.some((s: any) => s.id === post.id);

  // Keep local state for counts (these would come from backend in real app)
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

  // Sync engagement when props change (e.g. parent re-render) OR when Videos section updates posts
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


  // ✅ DIRECT localStorage logic - BYPASS context completely
  const handleLike = (e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    
    const currentUser = JSON.parse(localStorage.getItem('lokips_current_user') || 'null');
    if (!currentUser) return;
    
    const allPosts = JSON.parse(localStorage.getItem('lokips_all_posts') || '[]');
    const idx = allPosts.findIndex((p: any) => p.id === post.id);
    if (idx === -1) {
      console.error('Post not found in localStorage:', post.id);
      return;
    }
    
    const likedBy = Array.isArray(allPosts[idx].likedBy) ? [...allPosts[idx].likedBy] : [];
    const wasLiked = likedBy.includes(currentUser.id);
    
    if (wasLiked) {
      allPosts[idx].likes = Math.max(0, (allPosts[idx].likes || 0) - 1);
      allPosts[idx].likedBy = likedBy.filter((id: string) => id !== currentUser.id);
      setLikesCount(allPosts[idx].likes);
      setLikedState(false);
    } else {
      allPosts[idx].likes = (allPosts[idx].likes || 0) + 1;
      allPosts[idx].likedBy = [...likedBy, currentUser.id];
      setLikesCount(allPosts[idx].likes);
      setLikedState(true);
    }

    localStorage.setItem('lokips_all_posts', JSON.stringify(allPosts));
    window.dispatchEvent(new CustomEvent('lokips-posts-changed'));

  };

  const handleRepost = (e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    
    const currentUser = JSON.parse(localStorage.getItem('lokips_current_user') || 'null');
    if (!currentUser) return;
    
    const allPosts = JSON.parse(localStorage.getItem('lokips_all_posts') || '[]');
    const idx = allPosts.findIndex((p: any) => p.id === post.id);
    if (idx === -1) {
      console.error('Post not found in localStorage:', post.id);
      return;
    }
    
    const repostedBy = Array.isArray(allPosts[idx].repostedBy) ? [...allPosts[idx].repostedBy] : [];
    const wasReposted = repostedBy.includes(currentUser.id);
    
    if (wasReposted) {
      allPosts[idx].reposts = Math.max(0, (allPosts[idx].reposts || 0) - 1);
      allPosts[idx].repostedBy = repostedBy.filter((id: string) => id !== currentUser.id);
      setRepostsCount(allPosts[idx].reposts);
      setRepostedState(false);
    } else {
      allPosts[idx].reposts = (allPosts[idx].reposts || 0) + 1;
      allPosts[idx].repostedBy = [...repostedBy, currentUser.id];
      setRepostsCount(allPosts[idx].reposts);
      setRepostedState(true);
    }

    localStorage.setItem('lokips_all_posts', JSON.stringify(allPosts));
    window.dispatchEvent(new CustomEvent('lokips-posts-changed'));
  };

  const handleSave = (e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    
    const currentUser = JSON.parse(localStorage.getItem('lokips_current_user') || 'null');
    if (!currentUser) return;
    
    const savedPosts = JSON.parse(localStorage.getItem('lokips_saved_posts') || '[]');
    const isSaved = savedPosts.some((s: any) => s.id === post.id);
    
    if (isSaved) {
      const updated = savedPosts.filter((s: any) => s.id !== post.id);
      localStorage.setItem('lokips_saved_posts', JSON.stringify(updated));
      console.log('🔖 Unsaved:', post.id);
    } else {
      savedPosts.unshift({ ...post, savedAt: Date.now() });
      localStorage.setItem('lokips_saved_posts', JSON.stringify(savedPosts));
      console.log('💾 Saved:', post.id);
    }
    
    window.dispatchEvent(new CustomEvent('lokips-posts-changed'));
  };
  
  
  // v224 Menu Handlers - Simplified
  const handleSavePost = () => {
    if (isSaved) {
      unsavePost(post.id);
      alert('Post removed from saved');
    } else {
      savePost(post.id, post); // Pass complete post object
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
      const menuHeight = 400; // Estimated menu height
      const menuWidth = 250; // Estimated menu width
      
      // Calculate position - menu appears below and to the left of button
      let top = rect.bottom + 8;
      let left = rect.right - menuWidth;
      
      // Adjust if menu would go off bottom of screen
      if (top + menuHeight > window.innerHeight) {
        top = Math.max(10, rect.top - menuHeight - 8);
      }
      
      // Adjust if menu would go off left side of screen
      if (left < 10) {
        left = 10;
      }
      
      // Adjust if menu would go off right side of screen
      if (left + menuWidth > window.innerWidth - 10) {
        left = window.innerWidth - menuWidth - 10;
      }
      
      setMenuPosition({ top, left });
    }
  };
  
  // Update menu position on scroll and resize with throttling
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
  
  // Handle click outside menu
  useEffect(() => {
    if (showPostOptions) {
      const handleClickOutside = (event: MouseEvent) => {
        if (menuButtonRef.current && !menuButtonRef.current.contains(event.target as Node)) {
          // Check if click is inside the menu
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
  
  // Don't render if post is hidden
  if (isHidden) {
    return null;
  }

  const handleComment = (content: string) => {
    console.log('New comment:', content);
    // Here you would typically send the comment to your backend
  };

  const handlePostClick = (e: React.MouseEvent) => {
    // If menu is open, close it first and don't open post detail
    if (showPostOptions) {
      setShowPostOptions(false);
      return;
    }
    
    // Only open post detail if clicking on content area (not on buttons)
    const target = e.target as HTMLElement;
    
    // Check if click is on a button, link, or interactive element
    if (target.closest('button') || 
        target.closest('a') || 
        target.closest('[role="button"]') ||
        target.closest('input') ||
        target.closest('textarea')) {
      return; // Don't open modal for interactive elements
    }
    
    // Open post detail modal or call custom handler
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
      <Card ref={postRef} className="border-0 border-b border-border/50 bg-card overflow-visible rounded-none shadow-none cursor-pointer hover:bg-muted/30 transition-colors w-full" onClick={handlePostClick}>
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
                isHiring={author.isHiring}
                openToWork={author.openToWork}
                showOutline={true}
              />
            </button>
            <div className="flex flex-col flex-1 min-w-0">
              {/* Name, username, and time ALL on same line - X.com style */}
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
                {(() => { const t = getUserSubscriptionTier(post.userId || ""); return t ? <SubscriptionBadge tier={t} size={13} /> : null; })()}
                {isUserVerified(post.userId) && <VerifiedBadge size={14} />}
                <span className="text-muted-foreground text-sm leading-tight flex-shrink-0">@{author?.username}</span>
                <span className="text-muted-foreground/50 flex-shrink-0">·</span>
                <span className="text-muted-foreground text-sm flex-shrink-0">{getRelativeTime(post.timestamp)}</span>
                
                {/* Club Tag - Only show on profile pages for club posts */}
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
          {/* Post Content with Character Limit */}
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

          {/* Code snippets — rendered after text, before media */}
          {(post as any).codeSnippets && (post as any).codeSnippets.length > 0 && (
            <div style={{ marginLeft: 0 }}>
              {(post as any).codeSnippets.map((snippet: any, i: number) => (
                <CodeSnippetBlock key={snippet.id || i} snippet={snippet} />
              ))}
            </div>
          )}

          {(() => {
            // Check if media exists and is not empty
            const mediaUrl: string | null = (() => {
              if (post.media) {
                const url = Array.isArray(post.media) ? post.media[0] : post.media as string;
                if (url && url.length > 0) return url;
              }
              // Fallback to videos[] array
              if ((post as any).videos && (post as any).videos.length > 0) {
                const v = (post as any).videos[0];
                if (v && v.length > 0) return v;
              }
              return null;
            })();

            if (!mediaUrl) {
              // If mediaType is video but URL was stripped (storage cleanup), show placeholder
              if ((post as any).mediaType === 'video') {
                return (
                  <div className="mt-3 rounded-xl overflow-hidden border border-border/50 bg-black/80 flex items-center justify-center" style={{ minHeight: 120 }}>
                    <span className="text-white/60 text-sm">📹 Video unavailable (storage limit)</span>
                  </div>
                );
              }
              return null;
            }

            // Check if media is a video URL (file extension, URL contains 'video', or data URL with video MIME type)
            const isVideo = (post as any).mediaType === 'video' ||
                           !!(mediaUrl.match(/\.(mp4|webm|ogg|mov)$/i)) ||
                           mediaUrl.includes('video') ||
                           mediaUrl.startsWith('data:video/');

            return (
              <div className="mt-3 rounded-xl overflow-hidden border border-border/50">
                {isVideo ? (
                  <VideoPlayer
                    src={mediaUrl}
                    className="w-full rounded-xl overflow-hidden"
                    autoPlay={false}
                  />
                ) : (
                  <img src={mediaUrl} alt="" className="w-full object-cover max-h-[400px] hover:opacity-95 transition-opacity" />
                )}
              </div>
            );
          })()}

          {/* Video Content - this block is now handled by the unified media block above */}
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
          
          {/* Images - Only render if post.media is not already showing images */}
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
          {/* Universal Post Actions with Impressions */}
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

      {/* Modals */}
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
      {/* Threaded Comment System Modal */}
      {showThreadedComments && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="w-full max-w-2xl max-h-[90vh] bg-background rounded-lg shadow-lg">
            <ThreadedCommentSystem 
              post={post}
              onClose={() => setShowThreadedComments(false)}
              isModal={true}
            />
          </div>
        </div>
      )}
      
      {/* Thread Creator Modal */}
      <ThreadCreator
        initialPost={post}
        onThreadCreate={(threadPosts) => {
          console.log('Thread created:', threadPosts);
          // TODO: Handle thread creation with PostDistribution context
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
        onShare={() => setShowShareModal(true)}
        onComment={handleComment}
      />
    </>
  );
}

/**
 * UserCard - Discovery card for following new users/companies
 */
export function UserCard({ user }: { user: User }) {
  return (
    <Card className="border-black/20 bg-card p-4 hover:bg-accent/5 transition-colors cursor-pointer group">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <UserAvatar 
            name={user.name}
            imageUrl={user.avatar}
            size="md"
            isHiring={(user as any)?.isHiring || false}
            openToWork={(user as any)?.openToWork || false}
            showOutline={true}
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

/**
 * TrendingCard - Sidebar component for hot topics or tools
 */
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

/**
 * XPostStyleToolCard - X.com style tool card with profile at top and tool details below
 */
export function XPostStyleToolCard({ tool }: { tool: AITool }) {
  const navigate = useNavigate();
  const seller = MOCK_USERS.find(u => u.id === tool.sellerId);
  const [showShareModal, setShowShareModal] = useState(false);
  
  const formatCurrency = (price: number | 'free') => {
    if (price === 'free') return 'Free';
    return `$${price}`;
  };
  
  // Handle share functionality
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
      // Fallback: copy to clipboard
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
      {/* Profile Header - X.com Style */}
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

      {/* Tool Content - Like X.com post content */}
      <div className="space-y-3 flex-1 flex flex-col">
        {/* Tool Image */}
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

        {/* Tool Details */}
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

          {/* Category Only */}
          <div className="flex items-center gap-2 text-sm">
            <span className="text-muted-foreground text-xs font-medium uppercase bg-secondary/50 px-2 py-1 rounded-full">{tool.category}</span>
          </div>

          {/* Tags */}
          <div className="flex flex-wrap gap-1 min-h-[28px] items-start">
            {tool.tags.slice(0, 3).map(tag => (
              <span key={tag} className="text-xs px-2 py-1 rounded-full bg-secondary text-secondary-foreground font-medium">
                #{tag}
              </span>
            ))}
          </div>
        </div>
      </div>

      {/* Engagement Footer - X.com Style */}
      <div className="pt-3 mt-3 border-t border-border/50 space-y-3">
        {/* Engagement Metrics */}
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

          {/* Impressions - always last */}
          <div className="flex items-center gap-1 text-muted-foreground cursor-default">
            <BarChart3 className="w-4 h-4" />
            <span className="text-xs">{formatImpressions(tool.impressions || tool.likesCount || 0)}</span>
          </div>
        </div>
        
        {/* View Details Button - Full Width Below */}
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
      
      {/* Share Modal */}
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