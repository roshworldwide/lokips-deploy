import React from 'react';
import { Heart, Repeat2, Share2 } from 'lucide-react';
import { ReplyIcon } from '@/components/icons/ReplyIcon';
import { Button } from '@/components/ui/button';
import { useCommentInteractions } from '@/hooks/useCommentInteractions';
import { cn } from '@/lib/utils';
import { useLanguage } from '@/contexts/LanguageContext';

interface CommentActionsProps {
  comment: any;
  comments: any[];
  setComments: (updater: (prev: any[]) => any[]) => void;
  onReply: (commentId: string) => void;
  onShare: (comment: any) => void;
  onOpenThread?: (commentId: string) => void;
  size?: 'sm' | 'md';
  className?: string;
}

export function CommentActions({ 
  comment, 
  comments,
  setComments,
  onReply, 
  onShare,
  onOpenThread,
  size = 'sm',
  className 
}: CommentActionsProps) {
  const { t } = useLanguage();
  const {
    handleLike,
    handleRepost,
    isLiked,
    isReposted,
    getLikes,
    getReposts
  } = useCommentInteractions(comments, setComments);

  const liked = isLiked(comment.id);
  const reposted = isReposted(comment.id);
  const likes = getLikes(comment.id);
  const reposts = getReposts(comment.id);

  const iconSizes = {
    sm: 'w-3 h-3',
    md: 'w-4 h-4'
  };

  const textSizes = {
    sm: 'text-xs',
    md: 'text-sm'
  };

  return (
    <div className={cn('flex items-center gap-4 text-muted-foreground', className)}>
      {/* Reply Button - Opens thread view */}
      <Button
        variant="ghost"
        size="sm"
        className="h-6 px-2 hover:text-blue-500 hover:bg-blue-500/10"
        onClick={(e) => {
          e.stopPropagation();
          // Always prioritize inline reply
          onReply(comment.id);
        }}
      >
        <ReplyIcon className={cn(iconSizes[size], 'mr-1')} />
        <span className={textSizes[size]}>{t('feed.reply', 'Reply')}</span>
      </Button>
      
      {/* Like Button */}
      <Button 
        variant="ghost" 
        size="sm" 
        className={cn(
          'h-6 px-2 hover:text-red-500 hover:bg-red-500/10',
          liked ? 'text-red-500' : ''
        )}
        onClick={(e) => {
          e.stopPropagation();
          handleLike(comment.id);
        }}
      >
        <Heart className={cn(
          iconSizes[size], 
          'mr-1',
          liked ? 'fill-current text-red-500' : ''
        )} />
        <span className={cn(textSizes[size], liked ? 'text-red-500' : '')}>
          {likes}
        </span>
      </Button>
      
      {/* Repost Button */}
      <Button 
        variant="ghost" 
        size="sm" 
        className={cn(
          'h-6 px-2 hover:text-pink-500 hover:bg-pink-500/10',
          reposted ? 'text-pink-500' : ''
        )}
        onClick={(e) => {
          e.stopPropagation();
          handleRepost(comment.id);
        }}
      >
        <Repeat2 className={cn(
          iconSizes[size], 
          'mr-1',
          reposted ? 'fill-current text-pink-500' : ''
        )} />
        <span className={cn(textSizes[size], reposted ? 'text-pink-500' : '')}>
          {reposts}
        </span>
      </Button>
      
      {/* Share Button */}
      <Button 
        variant="ghost" 
        size="sm" 
        className="h-6 px-2 hover:text-blue-500 hover:bg-blue-500/10"
        onClick={(e) => {
          e.stopPropagation();
          onShare(comment);
        }}
      >
        <Share2 className={cn(iconSizes[size])} />
      </Button>
    </div>
  );
}