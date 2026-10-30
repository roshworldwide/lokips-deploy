import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { 
  Heart, 
  Repeat2, 
  Share2, 
  MoreHorizontal,
  ChevronDown,
  ChevronUp,
  Eye,
  EyeOff,
  Globe,
  Users,
  AtSign,
  Shield,
  Lock
} from 'lucide-react';
import { ReplyIcon } from '@/components/icons/ReplyIcon';
import { Button } from '@/components/ui/button';
import { Avatar, AvatarImage, AvatarFallback } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { 
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { useAuth } from '@/hooks/useAuth';
import { PostWithReplies, Reply, useReplySystem } from '@/hooks/useReplySystem';
import { demoUsers } from '@/data/index';
import { formatCompactNumber, getRelativeTime } from '@/lib/index';
import { cn } from '@/lib/utils';
import { ReplyComposer } from './ReplyComposer';
import { useLanguage } from '@/contexts/LanguageContext';
import { ShareModal } from './ShareModal';

interface ReplyThreadProps {
  post: PostWithReplies;
  onReplySubmit: (content: string, parentReplyId?: string, mentionedUsers?: string[]) => void;
  onLike: (replyId: string) => void;
  onRepost: (replyId: string) => void;
  onShare: (reply: Reply) => void;
  onHideReply?: (replyId: string) => void;
  className?: string;
}

export function ReplyThread({ 
  post, 
  onReplySubmit, 
  onLike, 
  onRepost, 
  onShare,
  onHideReply,
  className 
}: ReplyThreadProps) {
  const { t } = useLanguage();
  const { user } = useAuth();
  const { sortReplies, getHiddenReplies, canReply, getReplyPermissionText, getReplyPermissionIcon } = useReplySystem();
  
  const [expandedReplies, setExpandedReplies] = useState<Set<string>>(new Set());
  const [showHiddenReplies, setShowHiddenReplies] = useState(false);
  const [replyComposer, setReplyComposer] = useState<{
    isOpen: boolean;
    parentReply?: Reply;
  }>({ isOpen: false });
  const [shareModal, setShareModal] = useState<{
    isOpen: boolean;
    reply?: Reply;
  }>({ isOpen: false });
  const [likedReplies, setLikedReplies] = useState<Set<string>>(new Set());
  const [repostedReplies, setRepostedReplies] = useState<Set<string>>(new Set());

  // Sort replies intelligently
  const sortedReplies = sortReplies(post.replies, post.userId, user?.id);
  const hiddenReplies = getHiddenReplies(post.replies);
  
  // Check if user can reply
  const { canReply: canReplyToPost, reason } = canReply(post);

  // Toggle reply expansion
  const toggleReplyExpansion = (replyId: string) => {
    setExpandedReplies(prev => {
      const newSet = new Set(prev);
      if (newSet.has(replyId)) {
        newSet.delete(replyId);
      } else {
        newSet.add(replyId);
      }
      return newSet;
    });
  };

  // Handle reply actions
  const handleReplyLike = (replyId: string) => {
    setLikedReplies(prev => {
      const newSet = new Set(prev);
      if (newSet.has(replyId)) {
        newSet.delete(replyId);
      } else {
        newSet.add(replyId);
      }
      return newSet;
    });
    onLike(replyId);
  };

  const handleReplyRepost = (replyId: string) => {
    setRepostedReplies(prev => {
      const newSet = new Set(prev);
      if (newSet.has(replyId)) {
        newSet.delete(replyId);
      } else {
        newSet.add(replyId);
      }
      return newSet;
    });
    onRepost(replyId);
  };

  // Open reply composer
  const openReplyComposer = (parentReply?: Reply) => {
    setReplyComposer({ isOpen: true, parentReply });
  };

  // Handle reply submission
  const handleReplySubmission = (content: string, mentionedUsers: string[]) => {
    onReplySubmit(content, replyComposer.parentReply?.id, mentionedUsers);
    setReplyComposer({ isOpen: false });
  };

  // Get permission icon
  const getPermissionIcon = () => {
    switch (post.replySettings.permission) {
      case 'everyone':
        return <Globe className="w-4 h-4 text-green-500" />;
      case 'following':
        return <Users className="w-4 h-4 text-blue-500" />;
      case 'mentioned':
        return <AtSign className="w-4 h-4 text-purple-500" />;
      case 'verified':
        return <Shield className="w-4 h-4 text-yellow-500" />;
      default:
        return <Lock className="w-4 h-4 text-red-500" />;
    }
  };

  // Render a single reply
  const renderReply = (reply: Reply, level: number = 0) => {
    const replyAuthor = demoUsers.find(u => u.id === reply.userId);
    const isExpanded = expandedReplies.has(reply.id);
    const hasNestedReplies = reply.replies && reply.replies.length > 0;
    const isLiked = likedReplies.has(reply.id);
    const isReposted = repostedReplies.has(reply.id);
    const isPostAuthor = reply.userId === post.userId;
    const canHide = user?.id === post.userId && !reply.isHidden;

    return (
      <motion.div
        key={reply.id}
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        className={cn(
          "border-l-2 border-transparent",
          level > 0 && "ml-6 pl-4 border-l-border/30"
        )}
      >
        <div className="flex gap-3 py-3">
          <Avatar className="w-10 h-10 flex-shrink-0">
            <AvatarImage src={replyAuthor?.avatar} />
            <AvatarFallback>{replyAuthor?.name?.[0] || 'U'}</AvatarFallback>
          </Avatar>
          
          <div className="flex-1 min-w-0">
            {/* Reply Header */}
            <div className="flex items-center gap-2 mb-1">
              <span className="font-medium text-sm">{replyAuthor?.name || 'User'}</span>
              <span className="text-xs text-muted-foreground">@{replyAuthor?.username || 'user'}</span>
              
              {/* Badges */}
              {isPostAuthor && (
                <Badge variant="secondary" className="text-xs px-1.5 py-0.5">
                  {t('reply.author', 'Author')}
                </Badge>
              )}
              {replyAuthor?.isVerified && (
                <Badge variant="secondary" className="text-xs px-1.5 py-0.5">
                  ✓
                </Badge>
              )}
              {(replyAuthor?.isPremium || false) && (
                <Badge variant="secondary" className="text-xs px-1.5 py-0.5 bg-gradient-to-r from-purple-500 to-pink-500 text-white">
                  ⭐
                </Badge>
              )}
              
              <span className="text-xs text-muted-foreground">
                {getRelativeTime(reply.timestamp)}
              </span>
              
              {/* More options */}
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="ghost" size="sm" className="h-6 w-6 p-0 ml-auto">
                    <MoreHorizontal className="w-3 h-3" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  {canHide && (
                    <DropdownMenuItem onClick={() => onHideReply?.(reply.id)}>
                      <EyeOff className="w-4 h-4 mr-2" />
                      {t('reply.hide', 'Hide reply')}
                    </DropdownMenuItem>
                  )}
                  <DropdownMenuItem>
                    {t('reply.report', 'Report reply')}
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
            
            {/* Reply Content */}
            <div className="text-sm text-foreground mb-3">
              {reply.content}
            </div>
            
            {/* Reply Media */}
            {reply.media && reply.media.length > 0 && (
              <div className="mb-3 rounded-xl overflow-hidden">
                <img 
                  src={reply.media[0]} 
                  alt={t('reply.media', 'Reply media')} 
                  className="w-full max-w-sm h-auto" 
                />
              </div>
            )}
            
            {/* Reply Actions */}
            <div className="flex items-center gap-1 text-muted-foreground">
              {/* Reply Button */}
              <Button
                variant="ghost"
                size="sm"
                className="h-8 px-2 hover:text-blue-500 hover:bg-blue-500/10"
                onClick={() => openReplyComposer(reply)}
              >
                <ReplyIcon className="w-4 h-4 mr-1" />
                <span className="text-xs">{reply.replies?.length || 0}</span>
              </Button>
              
              {/* Like Button */}
              <Button
                variant="ghost"
                size="sm"
                className={cn(
                  "h-8 px-2 hover:text-red-500 hover:bg-red-500/10",
                  isLiked && "text-red-500"
                )}
                onClick={() => handleReplyLike(reply.id)}
              >
                <Heart className={cn("w-4 h-4 mr-1", isLiked && "fill-current")} />
                <span className="text-xs">{reply.likes + (isLiked ? 1 : 0)}</span>
              </Button>
              
              {/* Repost Button */}
              <Button
                variant="ghost"
                size="sm"
                className={cn(
                  "h-8 px-2 hover:text-pink-500 hover:bg-pink-500/10",
                  isReposted && "text-pink-500"
                )}
                onClick={() => handleReplyRepost(reply.id)}
              >
                <Repeat2 className={cn("w-4 h-4 mr-1", isReposted && "fill-current")} />
                <span className="text-xs">{reply.reposts + (isReposted ? 1 : 0)}</span>
              </Button>
              
              {/* Share Button */}
              <Button
                variant="ghost"
                size="sm"
                className="h-8 px-2 hover:text-blue-500 hover:bg-blue-500/10"
                onClick={() => setShareModal({ isOpen: true, reply })}
              >
                <Share2 className="w-4 h-4" />
              </Button>
            </div>
            
            {/* Show/Hide Nested Replies */}
            {hasNestedReplies && (
              <Button
                variant="ghost"
                size="sm"
                className="h-8 px-2 mt-2 text-xs text-muted-foreground hover:text-primary"
                onClick={() => toggleReplyExpansion(reply.id)}
              >
                {isExpanded ? (
                  <ChevronUp className="w-3 h-3 mr-1" />
                ) : (
                  <ChevronDown className="w-3 h-3 mr-1" />
                )}
                <span>
                  {isExpanded ? 'Hide' : 'Show'} {reply.replies.length} {reply.replies.length === 1 ? 'reply' : 'replies'}
                </span>
              </Button>
            )}
          </div>
        </div>
        
        {/* Nested Replies */}
        <AnimatePresence>
          {hasNestedReplies && isExpanded && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              className="overflow-hidden"
            >
              {sortReplies(reply.replies, post.userId, user?.id).map(nestedReply => 
                renderReply(nestedReply, level + 1)
              )}
            </motion.div>
          )}
        </AnimatePresence>
      </motion.div>
    );
  };

  return (
    <div className={cn("space-y-1", className)}>
      {/* Reply Permission Info */}
      <div className="flex items-center gap-2 px-4 py-2 bg-muted/30 rounded-lg text-sm text-muted-foreground">
        {getPermissionIcon()}
        <span>{getReplyPermissionText(post.replySettings.permission)}</span>
      </div>

      {/* Reply Count */}
      {post.replyCount > 0 && (
        <div className="px-4 py-2 text-sm font-medium text-muted-foreground">
          {formatCompactNumber(post.replyCount)} {post.replyCount === 1 ? 'reply' : 'replies'}
        </div>
      )}

      {/* Main Reply Button */}
      {canReplyToPost ? (
        <div className="px-4 py-3 border-b">
          <Button
            onClick={() => openReplyComposer()}
            className="w-full justify-start h-12 bg-muted/50 hover:bg-muted text-muted-foreground hover:text-foreground"
            variant="ghost"
          >
            <Avatar className="w-8 h-8 mr-3">
              <AvatarImage src={user?.avatar} />
              <AvatarFallback>{user?.name?.[0] || 'U'}</AvatarFallback>
            </Avatar>
            <span>{t('reply.placeholder', 'Post your reply')}</span>
          </Button>
        </div>
      ) : (
        <div className="px-4 py-3 border-b">
          <div className="flex items-center gap-3 p-3 bg-muted/30 rounded-lg text-sm text-muted-foreground">
            <Lock className="w-4 h-4" />
            <span>{reason}</span>
          </div>
        </div>
      )}

      {/* Replies List */}
      <div className="divide-y">
        {sortedReplies.map(reply => renderReply(reply))}
      </div>

      {/* Hidden Replies Section */}
      {hiddenReplies.length > 0 && (
        <div className="px-4 py-3 border-t">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setShowHiddenReplies(!showHiddenReplies)}
            className="text-muted-foreground hover:text-foreground"
          >
            <EyeOff className="w-4 h-4 mr-2" />
            {showHiddenReplies ? 'Hide' : 'Show'} {hiddenReplies.length} hidden {hiddenReplies.length === 1 ? 'reply' : 'replies'}
          </Button>
          
          <AnimatePresence>
            {showHiddenReplies && (
              <motion.div
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                exit={{ opacity: 0, height: 0 }}
                className="mt-3 space-y-2 opacity-60"
              >
                {hiddenReplies.map(reply => renderReply(reply))}
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      )}

      {/* Empty State */}
      {sortedReplies.length === 0 && hiddenReplies.length === 0 && (
        <div className="px-4 py-12 text-center text-muted-foreground">
          <ReplyIcon className="w-16 h-16 mx-auto mb-4 opacity-30" />
          <p className="text-lg mb-2">{t('reply.no_replies', 'No replies yet')}</p>
          <p className="text-sm">
            {canReplyToPost
              ? t('reply.be_first', 'Be the first to reply.')
              : t('reply.conversation_restricted', 'This conversation is restricted.')}
          </p>
        </div>
      )}

      {/* Reply Composer Modal */}
      <ReplyComposer
        isOpen={replyComposer.isOpen}
        onClose={() => setReplyComposer({ isOpen: false })}
        post={post}
        parentReply={replyComposer.parentReply}
        onSubmit={handleReplySubmission}
      />

      {/* Share Modal */}
      {shareModal.reply && (
        <ShareModal
          isOpen={shareModal.isOpen}
          onClose={() => setShareModal({ isOpen: false })}
          post={{
            ...shareModal.reply,
            userId: shareModal.reply.userId,
            comments: shareModal.reply.replies?.length || 0,
            reposts: shareModal.reply.reposts,
            shares: shareModal.reply.shares || 0
          } as any}
        />
      )}
    </div>
  );
}