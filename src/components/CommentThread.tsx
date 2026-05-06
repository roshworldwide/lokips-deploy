import React, { useState, useEffect } from 'react';
import { MessageSquare, Loader2 } from 'lucide-react';
import { CommentCard } from './CommentCard';
import { ReplyForm } from './ReplyForm';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { createToolNotification } from './NotificationSystem';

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

interface CommentThreadProps {
  postId: string;
  postOwnerId: string;
  currentUser: {
    id: string;
    name: string;
    username: string;
    avatar: string;
  };
  initialComments?: Comment[];
  defaultExpanded?: boolean;
}

// Mock data for demonstration
const MOCK_COMMENTS: Comment[] = [
  {
    id: '1',
    author: {
      id: 'user1',
      name: 'Sarah Chen',
      username: 'sarah_dev',
      avatar: 'https://api.dicebear.com/7.x/avataaars/svg?seed=Sarah',
    },
    content: 'This is amazing! Really love the approach you took here. 🚀',
    createdAt: new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString(),
    likes: 12,
    isLiked: false,
    replies: [
      {
        id: '2',
        author: {
          id: 'user2',
          name: 'Alex Johnson',
          username: 'alex_code',
          avatar: 'https://api.dicebear.com/7.x/avataaars/svg?seed=Alex',
        },
        content: 'Totally agree! The implementation is clean and efficient.',
        createdAt: new Date(Date.now() - 1 * 60 * 60 * 1000).toISOString(),
        likes: 5,
        isLiked: true,
        replies: [
          {
            id: '3',
            author: {
              id: 'user1',
              name: 'Sarah Chen',
              username: 'sarah_dev',
              avatar: 'https://api.dicebear.com/7.x/avataaars/svg?seed=Sarah',
            },
            content: 'Thanks! Spent a lot of time optimizing it.',
            createdAt: new Date(Date.now() - 30 * 60 * 1000).toISOString(),
            likes: 3,
            isLiked: false,
          },
        ],
      },
    ],
  },
  {
    id: '4',
    author: {
      id: 'user3',
      name: 'Maria Garcia',
      username: 'maria_tech',
      avatar: 'https://api.dicebear.com/7.x/avataaars/svg?seed=Maria',
    },
    content: 'Quick question - how does this handle edge cases with large datasets?',
    createdAt: new Date(Date.now() - 45 * 60 * 1000).toISOString(),
    likes: 8,
    isLiked: false,
    replies: [],
  },
];

// Helper function to update tool's commentsCount in localStorage
function updateToolCommentsCount(toolId: string, count: number) {
  try {
    // Update in lokips_user_tools (live tools)
    const liveTools = JSON.parse(localStorage.getItem('lokips_user_tools') || '[]');
    const liveIndex = liveTools.findIndex((t: any) => t.id === toolId);
    if (liveIndex !== -1) {
      liveTools[liveIndex].commentsCount = count;
      localStorage.setItem('lokips_user_tools', JSON.stringify(liveTools));
      console.log('✅ Updated commentsCount in lokips_user_tools:', toolId, 'count:', count);
    }
    
    // Update in lokips_offline_tools (offline tools)
    const offlineTools = JSON.parse(localStorage.getItem('lokips_offline_tools') || '[]');
    const offlineIndex = offlineTools.findIndex((t: any) => t.id === toolId);
    if (offlineIndex !== -1) {
      offlineTools[offlineIndex].commentsCount = count;
      localStorage.setItem('lokips_offline_tools', JSON.stringify(offlineTools));
      console.log('✅ Updated commentsCount in lokips_offline_tools:', toolId, 'count:', count);
    }
    
    // Dispatch event to refresh tool data in UI
    window.dispatchEvent(new CustomEvent('tool-published'));
  } catch (error) {
    console.error('Error updating tool commentsCount:', error);
  }
}

export function CommentThread({
  postId,
  postOwnerId,
  currentUser,
  initialComments = MOCK_COMMENTS,
  defaultExpanded = false,
}: CommentThreadProps) {
  // Load comments from localStorage or use initial comments
  const [comments, setComments] = useState<Comment[]>(() => {
    try {
      const storedComments = localStorage.getItem(`lokips_tool_comments_${postId}`);
      if (storedComments) {
        const parsed = JSON.parse(storedComments);
        console.log('📥 Loaded comments from localStorage for tool:', postId, 'count:', parsed.length);
        return parsed;
      }
    } catch (error) {
      console.error('Error loading comments from localStorage:', error);
    }
    // Use initialComments (empty array for user tools, MOCK_COMMENTS for demo tools)
    return initialComments;
  });
  
  const [showComments, setShowComments] = useState(defaultExpanded);
  const [newComment, setNewComment] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [replyingTo, setReplyingTo] = useState<{
    commentId: string;
    username: string;
  } | null>(null);

  const totalComments = countComments(comments);
  
  // Save comments to localStorage whenever they change
  useEffect(() => {
    try {
      localStorage.setItem(`lokips_tool_comments_${postId}`, JSON.stringify(comments));
      console.log('💾 Saved comments to localStorage for tool:', postId, 'count:', comments.length);
      
      // Update tool's commentsCount in localStorage
      updateToolCommentsCount(postId, totalComments);
    } catch (error) {
      console.error('Error saving comments to localStorage:', error);
    }
  }, [comments, postId, totalComments]);

  function countComments(comments: Comment[]): number {
    return comments.reduce((count, comment) => {
      return count + 1 + (comment.replies ? countComments(comment.replies) : 0);
    }, 0);
  }

  const handleAddComment = async () => {
    if (!newComment.trim()) return;

    setIsSubmitting(true);
    // Simulate API call
    await new Promise((resolve) => setTimeout(resolve, 500));

    const comment: Comment = {
      id: Date.now().toString(),
      author: currentUser,
      content: newComment,
      createdAt: new Date().toISOString(),
      likes: 0,
      isLiked: false,
      replies: [],
    };

    setComments([comment, ...comments]);
    setNewComment('');
    setIsSubmitting(false);
    
    // Create notification for tool owner
    try {
      // Get tool data to find owner
      const liveTools = JSON.parse(localStorage.getItem('lokips_user_tools') || '[]');
      const offlineTools = JSON.parse(localStorage.getItem('lokips_offline_tools') || '[]');
      const allTools = [...liveTools, ...offlineTools];
      const tool = allTools.find((t: any) => t.id === postId);
      
      if (tool) {
        const toolOwnerId = tool.sellerId || tool.publisherId || tool.userId;
        createToolNotification(
          'comment',
          tool.id,
          tool.name,
          toolOwnerId,
          currentUser.id,
          currentUser.name,
          currentUser.avatar
        );
      }
    } catch (error) {
      console.error('Error creating comment notification:', error);
    }
  };

  const handleReply = (commentId: string, username: string) => {
    setReplyingTo({ commentId, username });
  };

  const handleSubmitReply = (content: string) => {
    if (!replyingTo) return;

    const newReply: Comment = {
      id: Date.now().toString(),
      author: currentUser,
      content,
      createdAt: new Date().toISOString(),
      likes: 0,
      isLiked: false,
      replies: [],
      parentId: replyingTo.commentId,
    };

    // Add reply to the correct parent comment
    const addReplyToComment = (comments: Comment[]): Comment[] => {
      return comments.map((comment) => {
        if (comment.id === replyingTo.commentId) {
          return {
            ...comment,
            replies: [...(comment.replies || []), newReply],
          };
        }
        if (comment.replies) {
          return {
            ...comment,
            replies: addReplyToComment(comment.replies),
          };
        }
        return comment;
      });
    };

    setComments(addReplyToComment(comments));
    setReplyingTo(null);
  };

  const handleLike = (commentId: string) => {
    const toggleLike = (comments: Comment[]): Comment[] => {
      return comments.map((comment) => {
        if (comment.id === commentId) {
          return {
            ...comment,
            isLiked: !comment.isLiked,
            likes: comment.isLiked ? comment.likes - 1 : comment.likes + 1,
          };
        }
        if (comment.replies) {
          return {
            ...comment,
            replies: toggleLike(comment.replies),
          };
        }
        return comment;
      });
    };

    setComments(toggleLike(comments));
  };

  const handleDelete = (commentId: string) => {
    if (!confirm('Are you sure you want to delete this comment?')) return;

    const deleteComment = (comments: Comment[]): Comment[] => {
      return comments
        .filter((comment) => comment.id !== commentId)
        .map((comment) => ({
          ...comment,
          replies: comment.replies ? deleteComment(comment.replies) : [],
        }));
    };

    setComments(deleteComment(comments));
  };

  return (
    <div className="border-t border-border pt-4">
      {/* Comments Header */}
      <button
        onClick={() => setShowComments(!showComments)}
        className="flex items-center gap-2 text-muted-foreground hover:text-foreground transition-colors mb-4"
      >
        <MessageSquare className="w-5 h-5" />
        <span className="font-semibold">
          {totalComments} {totalComments === 1 ? 'Comment' : 'Comments'}
        </span>
      </button>

      {showComments && (
        <div className="space-y-4">
          {/* New Comment Form */}
          <div className="flex gap-3">
            <Avatar className="w-10 h-10 flex-shrink-0">
              <AvatarImage src={currentUser.avatar} />
              <AvatarFallback>{currentUser.name[0]}</AvatarFallback>
            </Avatar>

            <div className="flex-1">
              <Textarea
                placeholder="Write a comment..."
                value={newComment}
                onChange={(e) => setNewComment(e.target.value)}
                className="min-h-[80px] resize-none"
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
                    handleAddComment();
                  }
                }}
              />
              <div className="flex items-center justify-between mt-2">
                <span className="text-xs text-muted-foreground">
                  Press Cmd/Ctrl + Enter to comment
                </span>
                <Button
                  size="sm"
                  onClick={handleAddComment}
                  disabled={!newComment.trim() || isSubmitting}
                >
                  {isSubmitting ? (
                    <>
                      <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                      Posting...
                    </>
                  ) : (
                    'Comment'
                  )}
                </Button>
              </div>
            </div>
          </div>

          {/* Comments List */}
          {comments.length === 0 ? (
            <div className="text-center py-12">
              <MessageSquare className="w-12 h-12 mx-auto mb-3 text-muted-foreground" />
              <p className="text-muted-foreground">Be the first to reply!</p>
            </div>
          ) : (
            <div className="space-y-4">
              {comments.map((comment) => (
                <div key={comment.id}>
                  <CommentCard
                    comment={comment}
                    postOwnerId={postOwnerId}
                    currentUserId={currentUser.id}
                    depth={0}
                    onReply={handleReply}
                    onLike={handleLike}
                    onDelete={handleDelete}
                  />

                  {/* Inline Reply Form */}
                  {replyingTo?.commentId === comment.id && (
                    <div className="ml-8">
                      <ReplyForm
                        currentUser={currentUser}
                        replyingTo={replyingTo.username}
                        onSubmit={handleSubmitReply}
                        onCancel={() => setReplyingTo(null)}
                      />
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}