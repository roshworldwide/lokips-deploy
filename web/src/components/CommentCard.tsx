import React, { useState } from 'react';
import { Heart, MoreHorizontal, Trash2, Flag } from 'lucide-react';
import { ReplyIcon } from '@/components/icons/ReplyIcon';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { formatDistanceToNow } from 'date-fns';
import { useLanguage } from '@/contexts/LanguageContext';

interface Comment {
  id: string;
  author: {
    id: string;
    name: string;
    username: string;
    avatar: string;
  };
  content: string;
  createdAt: string;
  likes: number;
  isLiked: boolean;
  replies?: Comment[];
  parentId?: string;
}

interface CommentCardProps {
  comment: Comment;
  postOwnerId: string;
  currentUserId: string;
  depth: number;
  onReply: (commentId: string, parentUsername: string) => void;
  onLike: (commentId: string) => void;
  onDelete: (commentId: string) => void;
}

export function CommentCard({
  comment,
  postOwnerId,
  currentUserId,
  depth,
  onReply,
  onLike,
  onDelete,
}: CommentCardProps) {
  const { t } = useLanguage();
  const [showMenu, setShowMenu] = useState(false);
  const [showReplies, setShowReplies] = useState(true);

  const isOwnComment = currentUserId === comment.author.id;
  const isPostOwner = currentUserId === postOwnerId;
  const canDelete = isOwnComment || isPostOwner;

  const timeAgo = formatDistanceToNow(new Date(comment.createdAt), { addSuffix: true })
    .replace('about ', '')
    .replace(' ago', '')
    .replace('minutes', 'm')
    .replace('minute', 'm')
    .replace('hours', 'h')
    .replace('hour', 'h')
    .replace('days', 'd')
    .replace('day', 'd');

  return (
    <div className="relative">
      {/* Connecting Line for Nested Replies */}
      {depth > 0 && (
        <div className="absolute left-0 top-0 bottom-0 w-0.5 bg-border" />
      )}

      <div className={`${depth > 0 ? 'ml-8' : ''} mb-3`}>
        <div className="flex gap-3 group">
          {/* Avatar */}
          <Avatar className="w-10 h-10 flex-shrink-0">
            <AvatarImage src={comment.author.avatar} />
            <AvatarFallback>{comment.author.name[0]}</AvatarFallback>
          </Avatar>

          {/* Comment Content */}
          <div className="flex-1 min-w-0">
            {/* Header */}
            <div className="flex items-center gap-2 mb-1">
              <span className="font-semibold text-sm hover:underline cursor-pointer">
                {comment.author.name}
              </span>
              <span className="text-sm text-muted-foreground">
                @{comment.author.username}
              </span>
              <span className="text-sm text-muted-foreground">·</span>
              <span className="text-sm text-muted-foreground">{timeAgo}</span>

              {/* More Menu */}
              <div className="ml-auto relative">
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-8 w-8 p-0 opacity-0 group-hover:opacity-100 transition-opacity"
                  onClick={() => setShowMenu(!showMenu)}
                >
                  <MoreHorizontal className="w-4 h-4" />
                </Button>

                {showMenu && (
                  <>
                    <div
                      className="fixed inset-0 z-10"
                      onClick={() => setShowMenu(false)}
                    />
                    <div className="absolute right-0 top-8 z-20 bg-background border border-border rounded-lg shadow-xl py-1 min-w-[160px]">
                      {canDelete && (
                        <button
                          onClick={() => {
                            onDelete(comment.id);
                            setShowMenu(false);
                          }}
                          className="w-full px-4 py-2 text-left hover:bg-accent transition-colors flex items-center gap-2 text-red-600"
                        >
                          <Trash2 className="w-4 h-4" />
                          {t('common.delete', 'Delete')}
                        </button>
                      )}
                      {!isOwnComment && (
                        <button
                          onClick={() => {
                            console.log('Report comment:', comment.id);
                            setShowMenu(false);
                          }}
                          className="w-full px-4 py-2 text-left hover:bg-accent transition-colors flex items-center gap-2"
                        >
                          <Flag className="w-4 h-4" />
                          {t('common.report', 'Report')}
                        </button>
                      )}
                    </div>
                  </>
                )}
              </div>
            </div>

            {/* Comment Text */}
            <p className="text-sm mb-2 whitespace-pre-wrap break-words">
              {comment.content}
            </p>

            {/* Actions */}
            <div className="flex items-center gap-4">
              <button
                onClick={() => onLike(comment.id)}
                className="flex items-center gap-1 text-muted-foreground hover:text-red-500 transition-colors group/like"
              >
                <Heart
                  className={`w-4 h-4 ${
                    comment.isLiked ? 'fill-red-500 text-red-500' : ''
                  } group-hover/like:scale-110 transition-transform`}
                />
                {comment.likes > 0 && (
                  <span className="text-xs">{comment.likes}</span>
                )}
              </button>

              <button
                onClick={() => onReply(comment.id, comment.author.username)}
                className="flex items-center gap-1 text-muted-foreground hover:text-primary transition-colors"
              >
                <ReplyIcon className="w-4 h-4" />
                <span className="text-xs">{t('feed.reply', 'Reply')}</span>
              </button>
            </div>

            {/* Nested Replies */}
            {comment.replies && comment.replies.length > 0 && (
              <div className="mt-3">
                {/* Toggle Replies Button - Only show for deep threads (depth > 3) or many replies (5+) */}
                {(depth > 2 || comment.replies.length >= 5) && (
                  <button
                    onClick={() => setShowReplies(!showReplies)}
                    className="text-sm text-primary hover:underline mb-2"
                  >
                    {showReplies ? 'Hide' : 'Show'} {comment.replies.length}{' '}
                    {comment.replies.length === 1 ? 'reply' : 'replies'}
                  </button>
                )}

                {/* Replies */}
                {showReplies && (
                  <div className="space-y-3">
                    {comment.replies.map((reply) => (
                      <CommentCard
                        key={reply.id}
                        comment={reply}
                        postOwnerId={postOwnerId}
                        currentUserId={currentUserId}
                        depth={depth + 1}
                        onReply={onReply}
                        onLike={onLike}
                        onDelete={onDelete}
                      />
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
