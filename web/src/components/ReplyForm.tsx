import React, { useState, useRef, useEffect } from 'react';
import { X } from 'lucide-react';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { useLanguage } from '@/contexts/LanguageContext';

interface ReplyFormProps {
  currentUser: {
    id: string;
    name: string;
    username: string;
    avatar: string;
  };
  replyingTo: string;
  onSubmit: (content: string) => void;
  onCancel: () => void;
}

export function ReplyForm({
  currentUser,
  replyingTo,
  onSubmit,
  onCancel,
}: ReplyFormProps) {
  const { t } = useLanguage();
  const [content, setContent] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    // Auto-focus on mount
    textareaRef.current?.focus();
  }, []);

  const handleSubmit = async () => {
    if (!content.trim()) return;

    setIsSubmitting(true);
    // Simulate API call
    await new Promise((resolve) => setTimeout(resolve, 500));
    onSubmit(content);
    setContent('');
    setIsSubmitting(false);
  };

  return (
    <div className="border border-border rounded-lg p-4 bg-accent/20 mb-3">
      {/* Replying To Label */}
      <div className="flex items-center justify-between mb-3">
        <span className="text-sm text-muted-foreground">
          {t('feed.replying_to', 'Replying to')}{' '}
          <span className="text-primary">@{replyingTo}</span>
        </span>
        <Button
          variant="ghost"
          size="sm"
          onClick={onCancel}
          className="h-6 w-6 p-0"
        >
          <X className="w-4 h-4" />
        </Button>
      </div>

      {/* Reply Input */}
      <div className="flex gap-3">
        <Avatar className="w-10 h-10 flex-shrink-0">
          <AvatarImage src={currentUser.avatar} />
          <AvatarFallback>{currentUser.name[0]}</AvatarFallback>
        </Avatar>

        <div className="flex-1">
          <Textarea
            ref={textareaRef}
            placeholder={t('reply.write_placeholder', 'Write your reply...')}
            value={content}
            onChange={(e) => setContent(e.target.value)}
            className="min-h-[80px] resize-none bg-background"
            onKeyDown={(e) => {
              if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
                handleSubmit();
              }
            }}
          />

          <div className="flex items-center justify-between mt-2">
            <span className="text-xs text-muted-foreground">
              {t('reply.shortcut_reply', 'Press Cmd/Ctrl + Enter to reply')}
            </span>
            <div className="flex gap-2">
              <Button variant="outline" size="sm" onClick={onCancel}>
                {t('common.cancel', 'Cancel')}
              </Button>
              <Button
                size="sm"
                onClick={handleSubmit}
                disabled={!content.trim() || isSubmitting}
              >
                {isSubmitting ? 'Replying...' : 'Reply'}
              </Button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
