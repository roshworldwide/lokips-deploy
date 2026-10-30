import React, { useState, useRef, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { 
  X, 
  Image, 
  Smile, 
  AtSign, 
  Send,
  Globe,
  Users,
  Shield,
  Lock
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Avatar, AvatarImage, AvatarFallback } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { useAuth } from '@/hooks/useAuth';
import { PostWithReplies, Reply, ReplyPermission } from '@/hooks/useReplySystem';
import { demoUsers } from '@/data/index';
import { cn } from '@/lib/utils';
import { useLanguage } from '@/contexts/LanguageContext';

interface ReplyComposerProps {
  isOpen: boolean;
  onClose: () => void;
  post: PostWithReplies;
  parentReply?: Reply;
  onSubmit: (content: string, mentionedUsers: string[], media?: string[]) => void;
  className?: string;
}

export function ReplyComposer({ 
  isOpen, 
  onClose, 
  post, 
  parentReply, 
  onSubmit,
  className 
}: ReplyComposerProps) {
  const { t } = useLanguage();
  const { user } = useAuth();
  const [content, setContent] = useState('');
  const [mentionedUsers, setMentionedUsers] = useState<string[]>([]);
  const [showMentions, setShowMentions] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const allUsers = JSON.parse(localStorage.getItem('lokips_all_users') || '[]');
  const postAuthor = demoUsers.find(u => u.id === post.userId) ||
                     allUsers.find((u: any) => u.id === post.userId) ||
                     (user?.id === post.userId ? user : null);
  const replyToUser = parentReply ? 
                      (demoUsers.find(u => u.id === parentReply.userId) ||
                       allUsers.find((u: any) => u.id === parentReply.userId) ||
                       (user?.id === parentReply.userId ? user : null)) : 
                      postAuthor;

  // Character limit
  const CHARACTER_LIMIT = 280;
  const remainingChars = CHARACTER_LIMIT - content.length;

  // Auto-focus textarea when opened
  useEffect(() => {
    if (isOpen && textareaRef.current) {
      textareaRef.current.focus();
      
      // Auto-mention the user we're replying to
      if (replyToUser && !mentionedUsers.includes(replyToUser.username || '')) {
        const mention = `@${replyToUser.username} `;
        setContent(mention);
        setMentionedUsers([replyToUser.username || '']);
        // Set cursor after the mention
        setTimeout(() => {
          if (textareaRef.current) {
            textareaRef.current.setSelectionRange(mention.length, mention.length);
          }
        }, 0);
      }
    }
  }, [isOpen, replyToUser, mentionedUsers]);

  // Handle mention detection
  const handleContentChange = (value: string) => {
    setContent(value);
    
    // Extract mentions from content
    const mentionPattern = /@(\w+)/g;
    const mentions = value.match(mentionPattern)?.map(m => m.slice(1)) || [];
    setMentionedUsers(mentions);
  };

  // Handle submit
  const handleSubmit = async () => {
    if (!content.trim() || isSubmitting) return;
    
    setIsSubmitting(true);
    
    try {
      await onSubmit(content.trim(), mentionedUsers);
      setContent('');
      setMentionedUsers([]);
      onClose();
    } catch (error) {
      console.error('Error submitting reply:', error);
    } finally {
      setIsSubmitting(false);
    }
  };

  // Handle key press
  const handleKeyPress = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
      e.preventDefault();
      handleSubmit();
    }
  };

  // Get reply permission icon
  const getPermissionIcon = (permission: ReplyPermission) => {
    switch (permission) {
      case 'everyone':
        return <Globe className="w-4 h-4" />;
      case 'following':
        return <Users className="w-4 h-4" />;
      case 'mentioned':
        return <AtSign className="w-4 h-4" />;
      case 'verified':
        return <Shield className="w-4 h-4" />;
      default:
        return <Lock className="w-4 h-4" />;
    }
  };

  if (!isOpen) return null;

  return (
    <AnimatePresence>
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm"
        onClick={onClose}
      >
        <motion.div
          initial={{ opacity: 0, scale: 0.95, y: 20 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.95, y: 20 }}
          className={cn(
            "fixed inset-x-4 top-20 bottom-20 md:inset-x-auto md:left-1/2 md:top-1/2 md:-translate-x-1/2 md:-translate-y-1/2",
            "md:w-full md:max-w-lg md:h-auto md:max-h-[80vh]",
            "bg-background border rounded-2xl shadow-2xl overflow-hidden",
            className
          )}
          onClick={(e) => e.stopPropagation()}
        >
          {/* Header */}
          <div className="flex items-center justify-between p-4 border-b">
            <div className="flex items-center gap-3">
              <Button
                variant="ghost"
                size="sm"
                onClick={onClose}
                className="h-8 w-8 p-0"
              >
                <X className="w-4 h-4" />
              </Button>
              <h2 className="font-semibold text-lg">
                {parentReply
                  ? t('reply.to_reply', 'Reply to reply')
                  : t('reply.to_post', 'Reply to post')}
              </h2>
            </div>
            <Button
              onClick={handleSubmit}
              disabled={!content.trim() || isSubmitting || remainingChars < 0}
              size="sm"
              className="px-6"
            >
              {isSubmitting ? (
                <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
              ) : (
                <>
                  <Send className="w-4 h-4 mr-2" />
                  {t('feed.reply', 'Reply')}
                </>
              )}
            </Button>
          </div>

          {/* Content */}
          <div className="flex-1 overflow-y-auto">
            {/* Original Post/Reply Context */}
            <div className="p-4 border-b bg-muted/30">
              <div className="flex gap-3">
                <Avatar className="w-10 h-10 flex-shrink-0">
                  <AvatarImage src={replyToUser?.avatar} />
                  <AvatarFallback>{replyToUser?.name?.[0] || 'U'}</AvatarFallback>
                </Avatar>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 mb-1">
                    <span className="font-medium text-sm">{replyToUser?.name || 'User'}</span>
                    <span className="text-xs text-muted-foreground">@{replyToUser?.username || 'user'}</span>
                    {replyToUser?.isVerified && (
                      <Badge variant="secondary" className="text-xs px-1.5 py-0.5">
                        ✓
                      </Badge>
                    )}
                  </div>
                  <p className="text-sm text-muted-foreground line-clamp-3">
                    {parentReply ? parentReply.content : post.content}
                  </p>
                </div>
              </div>
            </div>

            {/* Reply Composer */}
            <div className="p-4">
              <div className="flex gap-3">
                <Avatar className="w-10 h-10 flex-shrink-0">
                  <AvatarImage src={user?.avatar} />
                  <AvatarFallback>{user?.name?.[0] || 'U'}</AvatarFallback>
                </Avatar>
                <div className="flex-1 min-w-0">
                  {/* Replying to indicator */}
                  <div className="mb-2">
                    <span className="text-sm text-muted-foreground">
                      Replying to{' '}
                      <span className="text-primary font-medium">
                        @{replyToUser?.username || 'user'}
                      </span>
                    </span>
                  </div>

                  {/* Text input */}
                  <Textarea
                    ref={textareaRef}
                    value={content}
                    onChange={(e) => handleContentChange(e.target.value)}
                    onKeyDown={handleKeyPress}
                    placeholder={t('reply.placeholder', 'Post your reply')}
                    className="min-h-[120px] text-base resize-none border-none p-0 focus-visible:ring-0 bg-transparent"
                    maxLength={CHARACTER_LIMIT}
                  />

                  {/* Mentioned users */}
                  {mentionedUsers.length > 0 && (
                    <div className="mt-3 flex flex-wrap gap-2">
                      {mentionedUsers.map((username, index) => (
                        <Badge key={index} variant="secondary" className="text-xs">
                          @{username}
                        </Badge>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Footer */}
          <div className="p-4 border-t bg-muted/30">
            <div className="flex items-center justify-between">
              {/* Reply permission info */}
              <div className="flex items-center gap-2 text-xs text-muted-foreground">
                {getPermissionIcon(post.replySettings.permission)}
                <span>
                  {post.replySettings.permission === 'everyone' 
                    ? 'Everyone can reply' 
                    : post.replySettings.permission === 'following'
                    ? 'People you follow can reply'
                    : post.replySettings.permission === 'mentioned'
                    ? 'Only mentioned people can reply'
                    : 'Only verified accounts can reply'
                  }
                </span>
              </div>

              {/* Character count */}
              <div className="flex items-center gap-3">
                <span className={cn(
                  "text-xs font-medium",
                  remainingChars < 20 ? "text-orange-500" : "text-muted-foreground",
                  remainingChars < 0 ? "text-red-500" : ""
                )}>
                  {remainingChars}
                </span>
                
                {/* Progress circle */}
                <div className="relative w-5 h-5">
                  <svg className="w-5 h-5 transform -rotate-90" viewBox="0 0 20 20">
                    <circle
                      cx="10"
                      cy="10"
                      r="8"
                      stroke="currentColor"
                      strokeWidth="2"
                      fill="none"
                      className="text-muted-foreground/20"
                    />
                    <circle
                      cx="10"
                      cy="10"
                      r="8"
                      stroke="currentColor"
                      strokeWidth="2"
                      fill="none"
                      strokeDasharray={`${2 * Math.PI * 8}`}
                      strokeDashoffset={`${2 * Math.PI * 8 * (1 - (CHARACTER_LIMIT - content.length) / CHARACTER_LIMIT)}`}
                      className={cn(
                        "transition-all duration-200",
                        remainingChars < 20 ? "text-orange-500" : "text-primary",
                        remainingChars < 0 ? "text-red-500" : ""
                      )}
                    />
                  </svg>
                </div>
              </div>
            </div>
          </div>
        </motion.div>
      </motion.div>
    </AnimatePresence>
  );
}