import React from 'react';
import { Heart, MessageSquare, Repeat2, Share2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useReplies, Reply } from '@/contexts/ReplyContext';
import { cn } from '@/lib/utils';

interface UniversalReplyActionsProps {
  reply: Reply;
  postId: string;
  onShare: (reply: Reply) => void;
  size?: 'sm' | 'md';
  className?: string;
}

export function UniversalReplyActions({ 
  reply, 
  postId,
  onShare,
  size = 'sm',
  className 
}: UniversalReplyActionsProps) {
  const {
    toggleReplyLike,
    toggleReplyRepost,
    isReplyLiked,
    isReplyReposted
  } = useReplies();

  const liked = isReplyLiked(reply.id);
  const reposted = isReplyReposted(reply.id);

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
          toggleReplyLike(postId, reply.id);
        }}
      >
        <Heart className={cn(
          iconSizes[size], 
          'mr-1',
          liked ? 'fill-current text-red-500' : ''
        )} />
        <span className={cn(textSizes[size], liked ? 'text-red-500' : '')}>
          {reply.likes}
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
          toggleReplyRepost(postId, reply.id);
        }}
      >
        <Repeat2 className={cn(
          iconSizes[size], 
          'mr-1',
          reposted ? 'fill-current text-pink-500' : ''
        )} />
        <span className={cn(textSizes[size], reposted ? 'text-pink-500' : '')}>
          {reply.reposts}
        </span>
      </Button>
      
      {/* Share Button */}
      <Button 
        variant="ghost" 
        size="sm" 
        className="h-6 px-2 hover:text-blue-500 hover:bg-blue-500/10"
        onClick={(e) => {
          e.stopPropagation();
          onShare(reply);
        }}
      >
        <Share2 className={cn(iconSizes[size])} />
      </Button>
    </div>
  );
}