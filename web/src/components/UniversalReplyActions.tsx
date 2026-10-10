import React from 'react';
import { Halo } from '@/components/UniversalPostActions';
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
          'group h-auto min-w-0 gap-0.5 px-0 py-0 hover:bg-transparent hover:text-red-500',
          liked ? 'text-red-500' : ''
        )}
        onClick={(e) => {
          e.stopPropagation();
          toggleReplyLike(postId, reply.id);
        }}
      >
        <Halo small tone="group-hover:bg-red-500/10">
          <Heart className={cn(
            iconSizes[size],
            liked ? 'fill-current text-red-500' : ''
          )} />
        </Halo>
        <span className={cn(textSizes[size], liked ? 'text-red-500' : '')}>
          {reply.likes}
        </span>
      </Button>

      {/* Repost Button */}
      <Button
        variant="ghost"
        size="sm"
        className={cn(
          'group h-auto min-w-0 gap-0.5 px-0 py-0 hover:bg-transparent hover:text-pink-500',
          reposted ? 'text-pink-500' : ''
        )}
        onClick={(e) => {
          e.stopPropagation();
          toggleReplyRepost(postId, reply.id);
        }}
      >
        <Halo small tone="group-hover:bg-pink-500/10">
          <Repeat2 className={cn(
            iconSizes[size],
            reposted ? 'fill-current text-pink-500' : ''
          )} />
        </Halo>
        <span className={cn(textSizes[size], reposted ? 'text-pink-500' : '')}>
          {reply.reposts}
        </span>
      </Button>

      {/* Share Button */}
      <Button
        variant="ghost"
        size="sm"
        className="group h-auto min-w-0 gap-0.5 px-0 py-0 hover:bg-transparent hover:text-blue-500"
        onClick={(e) => {
          e.stopPropagation();
          onShare(reply);
        }}
      >
        <Halo small tone="group-hover:bg-blue-500/10">
          <Share2 className={cn(iconSizes[size])} />
        </Halo>
      </Button>
    </div>
  );
}