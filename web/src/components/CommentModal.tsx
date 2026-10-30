import React, { useState, useEffect } from 'react';
import { X, Image as ImageIcon, Smile, MapPin, BarChart3, FileText } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Avatar, AvatarImage, AvatarFallback } from '@/components/ui/avatar';
import { CheckCircle2 } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { getRelativeTime } from '@/lib/index';
import { useLanguage } from '@/contexts/LanguageContext';

interface CommentModalProps {
  isOpen: boolean;
  onClose: () => void;
  post: {
    id: string;
    userId: string;
    content: string;
    timestamp: string;
    media?: string;
    author: {
      id: string;
      name: string;
      username: string;
      avatar: string;
      isVerified?: boolean;
    };
  };
  onSubmit: (content: string) => void;
}

export function CommentModal({ isOpen, onClose, post, onSubmit }: CommentModalProps) {
  const { t } = useLanguage();
  const { user: currentUser } = useAuth();
  const [replyContent, setReplyContent] = useState('');
  const [charCount, setCharCount] = useState(0);
  const maxChars = 280;

  // Prevent body scroll when modal is open - X.com style
  useEffect(() => {
    if (isOpen) {
      // Save current scroll position
      const scrollY = window.scrollY;
      document.body.style.position = 'fixed';
      document.body.style.top = `-${scrollY}px`;
      document.body.style.width = '100%';
      document.body.style.overflow = 'hidden';
    } else {
      // Restore scroll position
      const scrollY = document.body.style.top;
      document.body.style.position = '';
      document.body.style.top = '';
      document.body.style.width = '';
      document.body.style.overflow = '';
      if (scrollY) {
        window.scrollTo(0, parseInt(scrollY || '0') * -1);
      }
    }
    
    return () => {
      document.body.style.position = '';
      document.body.style.top = '';
      document.body.style.width = '';
      document.body.style.overflow = '';
    };
  }, [isOpen]);

  const handleContentChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    const content = e.target.value;
    if (content.length <= maxChars) {
      setReplyContent(content);
      setCharCount(content.length);
    }
  };

  const handleSubmit = () => {
    if (replyContent.trim()) {
      onSubmit(replyContent);
      setReplyContent('');
      setCharCount(0);
      // Small delay to ensure smooth scroll restoration
      setTimeout(() => {
        onClose();
      }, 100);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      onClose();
    }
    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
      handleSubmit();
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-[70] bg-black/60 backdrop-blur-sm flex items-end lg:items-start justify-center lg:pt-12 px-0 lg:px-4">
      {/* Backdrop */}
      <div 
        className="absolute inset-0 z-0"
        onClick={onClose}
      />
      
      {/* X.com Style Bottom Sheet Modal - Mobile First */}
      <div className="relative z-10 bg-background rounded-t-2xl lg:rounded-2xl w-full max-w-2xl shadow-2xl min-h-[50vh] max-h-[90vh] lg:max-h-[85vh] overflow-hidden border border-border">
          {/* Header - X.com Style */}
          <div className="flex items-center justify-between px-4 py-3 border-b border-border">
            <button
              onClick={onClose}
              className="p-2 hover:bg-muted rounded-full transition-colors -ml-2"
            >
              <X className="w-5 h-5" />
            </button>
            <Button variant="ghost" size="sm" className="text-primary font-medium">
              {t('compose.drafts', 'Drafts')}
            </Button>
          </div>

          {/* Content Area */}
          <div className="overflow-y-auto max-h-[calc(85vh-120px)]">
            {/* Original Post - X.com Style */}
            <div className="px-4 py-3">
              <div className="flex gap-3">
                <div className="flex flex-col items-center">
                  <Avatar className="w-10 h-10">
                    <AvatarImage src={post.author.avatar} />
                    <AvatarFallback>{post.author.name[0]}</AvatarFallback>
                  </Avatar>
                  <div className="w-0.5 bg-muted flex-1 mt-2 min-h-[20px]"></div>
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-1 mb-1">
                    <span className="font-semibold text-foreground">
                      {post.author.name}
                    </span>
                    {post.author.isVerified && (
                      <CheckCircle2 className="w-4 h-4 text-primary fill-primary/10" />
                    )}
                    <span className="text-muted-foreground text-sm">
                      @{post.author.username}
                    </span>
                    <span className="text-muted-foreground/50">·</span>
                    <span className="text-muted-foreground text-sm">
                      {getRelativeTime(post.timestamp)}
                    </span>
                  </div>
                  <p className="text-foreground whitespace-pre-wrap leading-normal mb-3">
                    {post.content}
                  </p>
                  {post.media && (
                    <div className="mb-3 rounded-2xl overflow-hidden border border-border/50">
                      <img 
                        src={post.media} 
                        alt={t('reply.post_media', 'Post media')} 
                        // Contain, per the media spec — this box is capped at
                        // max-h-80 whatever the photo is, so filling it would
                        // crop a tall or wide shot.
                        className="w-full max-h-80 bg-black object-contain"
                      />
                    </div>
                  )}
                  <div className="text-muted-foreground text-sm">
                    {t('feed.replying_to', 'Replying to')}{' '}
                    <span className="text-primary">@{post.author.username}</span>
                  </div>
                </div>
              </div>
            </div>

            {/* Reply Input - X.com Style (No Border) */}
            <div className="px-4 pb-4">
              <div className="flex gap-3">
                <Avatar className="w-10 h-10">
                  <AvatarImage src={currentUser?.avatar} />
                  <AvatarFallback>{currentUser?.name?.[0]}</AvatarFallback>
                </Avatar>
                <div className="flex-1">
                  <textarea
                    placeholder={t('reply.placeholder', 'Post your reply')}
                    value={replyContent}
                    onChange={handleContentChange}
                    onKeyDown={handleKeyDown}
                    className="w-full min-h-[120px] text-xl resize-none border-none outline-none bg-transparent placeholder:text-muted-foreground/60 leading-normal"
                    autoFocus
                    style={{ 
                      fontFamily: 'inherit',
                      fontSize: '20px',
                      lineHeight: '1.5'
                    }}
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Footer - X.com Style */}
          <div className="border-t border-border px-4 py-3">
            <div className="flex items-center justify-between">
              {/* Media Options */}
              <div className="flex items-center gap-1">
                <button className="p-2 hover:bg-primary/10 rounded-full transition-colors">
                  <ImageIcon className="w-5 h-5 text-primary" />
                </button>
                <button className="p-2 hover:bg-primary/10 rounded-full transition-colors">
                  <FileText className="w-5 h-5 text-primary" />
                </button>
                <button className="p-2 hover:bg-primary/10 rounded-full transition-colors">
                  <BarChart3 className="w-5 h-5 text-primary" />
                </button>
                <button className="p-2 hover:bg-primary/10 rounded-full transition-colors">
                  <Smile className="w-5 h-5 text-primary" />
                </button>
                <button className="p-2 hover:bg-primary/10 rounded-full transition-colors">
                  <MapPin className="w-5 h-5 text-primary" />
                </button>
              </div>

              {/* Character Count and Reply Button */}
              <div className="flex items-center gap-3">
                {charCount > 0 && (
                  <div className="flex items-center gap-2">
                    <div className="relative w-6 h-6">
                      <svg className="w-6 h-6 transform -rotate-90" viewBox="0 0 24 24">
                        <circle
                          cx="12"
                          cy="12"
                          r="10"
                          stroke="currentColor"
                          strokeWidth="2"
                          fill="none"
                          className="text-muted-foreground/20"
                        />
                        <circle
                          cx="12"
                          cy="12"
                          r="10"
                          stroke="currentColor"
                          strokeWidth="2"
                          fill="none"
                          strokeDasharray={`${(charCount / maxChars) * 62.83} 62.83`}
                          className={charCount > maxChars * 0.8 ? 'text-destructive' : 'text-primary'}
                        />
                      </svg>
                    </div>
                    {charCount > maxChars * 0.8 && (
                      <span className={`text-xs ${charCount > maxChars ? 'text-destructive' : 'text-muted-foreground'}`}>
                        {maxChars - charCount}
                      </span>
                    )}
                  </div>
                )}
                <Button
                  onClick={handleSubmit}
                  disabled={!replyContent.trim() || charCount > maxChars}
                  className="rounded-full px-6 font-semibold"
                >
                  {t('feed.reply', 'Reply')}
                </Button>
              </div>
            </div>
          </div>
        </div>
    </div>
  );
}