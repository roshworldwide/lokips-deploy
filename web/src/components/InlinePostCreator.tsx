import React, { useState, useRef } from 'react';
import { BarChart3, Calendar, MapPin, X, Loader2 } from 'lucide-react';
import { MentionInput } from './MentionInput';
import { Button } from '@/components/ui/button';
import { Avatar, AvatarImage, AvatarFallback } from '@/components/ui/avatar';
import { useAuth } from '@/hooks/useAuth';
import { useLanguage } from '@/contexts/LanguageContext';
import { useToast } from '@/hooks/use-toast';
import { useComposerMedia } from '@/components/composer/useComposerMedia';
import { ComposerAttachments, ComposerToolbar } from '@/components/composer/ComposerMedia';
import { ReplySettingsModal, ReplyPermissionIndicator } from './ReplySettings';
import { ReplyPermission } from '@/hooks/useReplySystem';

import { SchedulePostPicker } from './SchedulePostPicker';
import { LocationPicker } from './LocationPicker';
import { formatScheduleLabel, type ScheduleSelection } from '@/lib/timezone';

interface InlinePostCreatorProps {
  onSubmit: (data: any) => void;
  onCancel?: () => void;
  isExpanded: boolean;
  onExpand: () => void;
}

export function InlinePostCreator({ onSubmit, onCancel, isExpanded, onExpand }: InlinePostCreatorProps) {
  const { user } = useAuth();
  const { t } = useLanguage();
  const { toast } = useToast();
  const [content, setContent] = useState('');
  // Media + code snippets live in the shared composer hook so the post composer
  // and the reply composer can never drift apart.
  const media = useComposerMedia();
  const [showPoll, setShowPoll] = useState(false);
  const [pollOptions, setPollOptions] = useState(['', '']);
  const [schedule, setSchedule] = useState<ScheduleSelection | null>(null);
  const [showSchedulePicker, setShowSchedulePicker] = useState(false);
  const [location, setLocation] = useState<string>('');
  const [showLocationPicker, setShowLocationPicker] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false); // Guard against double submission

  const [replyPermission, setReplyPermission] = useState<ReplyPermission>('everyone');
  const [showReplySettings, setShowReplySettings] = useState(false);
  const [threadPosts, setThreadPosts] = useState<Array<{ id: string; content: string; images: string[]; videos: string[] }>>([]);
  const [focusedPostIndex, setFocusedPostIndex] = useState<number>(0);
  
  const characterLimit = 280;
  const remainingChars = characterLimit - content.length;
  const isOverLimit = remainingChars < 0;
  const isNearLimit = remainingChars <= 20 && remainingChars >= 0;

  const handleSubmit = () => {
    // Guard against double submission
    if (isSubmitting) {
      console.warn('⚠️ Submission already in progress, ignoring duplicate submit');
      return;
    }

    // Don't submit while media is still uploading — the URLs aren't ready yet.
    if (media.uploading > 0) {
      toast({ title: 'Please wait', description: 'Media is still uploading.' });
      return;
    }

    if ((content.trim() || media.hasAny) && !isOverLimit) {
      setIsSubmitting(true);

      try {
        const postData = {
          content,
          images: media.images,
          videos: media.videos,
          poll: showPoll ? pollOptions.filter(opt => opt.trim()) : null,
          // Epoch millis UTC the post should go live (null = post now).
          scheduledAt: schedule?.epochMs ?? null,
          // Human label ("24 Jul, 9:30 PM IST") for the confirmation toast.
          scheduledAtLabel: schedule ? formatScheduleLabel(schedule.epochMs, schedule.timeZone) : null,
          codeSnippets: media.codeSnippets.length > 0 ? media.codeSnippets : undefined,
          threadPosts: threadPosts.length > 0 ? threadPosts : null,
          replySettings: {
            permission: replyPermission,
            canChange: true
          }
        };
        
        console.log('📤 Submitting post:', {
          isThread: threadPosts.length > 0,
          threadPostsCount: threadPosts.length,
          mainContent: content.substring(0, 20)
        });
        
        onSubmit(postData);
        // Reset composer after successful submission (skip confirmation)
        handleReset(true);
      } finally {
        // Reset submission guard after a short delay
        setTimeout(() => setIsSubmitting(false), 500);
      }
    }
  };
  
  const handleReset = (skipConfirmation: boolean = false) => {
    // Show confirmation if there's content or thread posts (unless skipping)
    if (!skipConfirmation && (content.trim() || threadPosts.length > 0) && threadPosts.length > 0) {
      const confirmed = window.confirm('Discard thread? Your posts won\'t be saved.');
      if (!confirmed) return;
    }
    
    console.log('🧹 Clearing composer after post submission');
    
    // Clear all content
    setContent('');
    media.reset();
    setShowPoll(false);
    setPollOptions(['', '']);
    setSchedule(null);
    setLocation('');
    setIsSubmitting(false);

    // Clear thread posts
    setThreadPosts([]);
    setFocusedPostIndex(0);
    
    // Reset any text area heights
    setTimeout(() => {
      const textAreas = document.querySelectorAll('.thread-post-textarea');
      textAreas.forEach((ta: Element) => {
        if (ta instanceof HTMLTextAreaElement) {
          ta.value = '';
          ta.style.height = 'auto';
        }
      });
    }, 0);
    
    // Don't call onCancel to keep the interface expanded
  };
  
  const handleContentChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    const newContent = e.target.value;
    setContent(newContent);

  };
  
  const handleEmojiSelect = (emoji: string) => {
    setContent(prev => prev + emoji);
  };

  const handleAddThreadPost = () => {
    // Only add if current content or last thread post has content
    if (threadPosts.length === 0 && !content.trim()) {
      return; // Don't add if first post is empty
    }
    
    if (threadPosts.length > 0) {
      const lastPost = threadPosts[threadPosts.length - 1];
      if (!lastPost.content.trim()) {
        return; // Don't add if last thread post is empty
      }
    }
    
    // Max 10 posts total (1 main + 9 thread posts)
    if (threadPosts.length >= 9) {
      return;
    }
    
    const newPost = {
      id: Date.now().toString(),
      content: '',
      images: [] as string[],
      videos: [] as string[]
    };
    
    setThreadPosts([...threadPosts, newPost]);
    setFocusedPostIndex(threadPosts.length + 1);
  };
  
  const handleRemoveThreadPost = (index: number) => {
    setThreadPosts(threadPosts.filter((_, i) => i !== index));
    setFocusedPostIndex(Math.max(0, index - 1));
  };
  
  const handleThreadPostContentChange = (index: number, newContent: string) => {
    const updatedPosts = [...threadPosts];
    updatedPosts[index].content = newContent;
    setThreadPosts(updatedPosts);
  };

  const addPollOption = () => {
    if (pollOptions.length < 4) {
      setPollOptions([...pollOptions, '']);
    }
  };

  const removePollOption = (index: number) => {
    if (pollOptions.length > 2) {
      setPollOptions(pollOptions.filter((_, i) => i !== index));
    }
  };

  const updatePollOption = (index: number, value: string) => {
    const newOptions = [...pollOptions];
    newOptions[index] = value;
    setPollOptions(newOptions);
  };

  return (
    <div className="border-b border-border p-4">
      <div className="flex gap-3">
        <Avatar className="w-12 h-12">
          <AvatarImage src={user?.avatar} />
          <AvatarFallback>{user?.name?.[0] || 'U'}</AvatarFallback>
        </Avatar>
        
        <div className="flex-1">
          {/* Top Row: Textarea + Buttons */}
          <div className="flex items-start gap-3">
            {/* Text Input */}
            <div className="flex-1" style={{ position: 'relative' }}>
              <MentionInput
                value={content}
                onChange={(val) => setContent(val)}
                placeholder={t('feed.what_is_happening', "What's Going on?")}
                className="w-full resize-none border-none outline-none bg-transparent text-xl placeholder:text-muted-foreground/60"
                style={{ fontSize: '20px', lineHeight: '1.5' }}
                minHeight={120}
                onFocus={onExpand}
              />
            </div>
            
            {/* Cancel and Post Buttons (Top Right) */}
            <div className="flex items-center gap-2 flex-shrink-0">
              {onCancel && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => handleReset(false)}
                  className="rounded-full"
                >
                  {t('common.cancel', 'Cancel')}
                </Button>
              )}
              <Button
                onClick={handleSubmit}
                disabled={(!content.trim() && !media.hasAny) || isOverLimit || media.uploading > 0}
                className="rounded-full px-6 font-semibold"
              >
                {media.uploading > 0 && <Loader2 className="w-4 h-4 animate-spin mr-1" />}
                {schedule ? t('feed.schedule', 'Schedule') : threadPosts.length > 0 ? t('feed.post_all', 'Post All') : t('feed.post', 'Post')}
              </Button>
            </div>
          </div>

          {/* Attachment previews — shared with the reply composer */}
          <ComposerAttachments media={media} />

          {showPoll && (
            <div className="mt-3 space-y-2">
              <div className="text-sm font-medium text-foreground mb-2">Poll Options:</div>
              {pollOptions.map((option, index) => (
                <div key={index} className="flex items-center gap-2">
                  <input
                    type="text"
                    placeholder={`Option ${index + 1}`}
                    value={option}
                    onChange={(e) => updatePollOption(index, e.target.value)}
                    className="flex-1 p-2 border border-border rounded-lg bg-background"
                  />
                  {pollOptions.length > 2 && (
                    <button
                      onClick={() => removePollOption(index)}
                      className="p-2 text-muted-foreground hover:text-destructive"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  )}
                </div>
              ))}
              {pollOptions.length < 4 && (
                <button
                  onClick={addPollOption}
                  className="text-primary hover:text-primary/80 text-sm"
                >
                  + Add option
                </button>
              )}
            </div>
          )}

          {/* Metadata Labels */}
          {(schedule || location) && (
            <div className="mt-3 space-y-1">
              {schedule && (
                <div className="composer-meta-label">
                  <Calendar className="w-3.5 h-3.5" />
                  <span>
                    Scheduled: {formatScheduleLabel(schedule.epochMs, schedule.timeZone)}
                  </span>
                  <button
                    onClick={() => setSchedule(null)}
                    className="remove-btn"
                    aria-label="Remove schedule"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}
              
              {location && (
                <div className="composer-meta-label">
                  <MapPin className="w-3.5 h-3.5" />
                  <span>{location}</span>
                  <button
                    onClick={() => setLocation('')}
                    className="remove-btn"
                    aria-label="Remove location"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
      
      {/* Thread Posts */}
      {threadPosts.map((post, index) => (
        <div key={post.id}>
          {/* Thread Connector Line */}
          <div className="thread-connector" />
          
          {/* Thread Post Item */}
          <div className="flex gap-3">
            <Avatar className="w-12 h-12">
              <AvatarImage src={user?.avatar} alt={user?.name} />
              <AvatarFallback>{user?.name?.[0] || 'U'}</AvatarFallback>
            </Avatar>
            
            <div className="flex-1">
              <textarea
                placeholder={`Post ${index + 2} of thread...`}
                value={post.content}
                onChange={(e) => handleThreadPostContentChange(index, e.target.value)}
                onFocus={() => setFocusedPostIndex(index + 1)}
                className="w-full resize-none border-none outline-none bg-transparent text-xl placeholder:text-muted-foreground/60 min-h-[80px]"
                style={{ fontSize: '20px', lineHeight: '1.5' }}
                autoFocus={index === threadPosts.length - 1}
              />
            </div>
            
            {/* Remove Button */}
            <button
              onClick={() => handleRemoveThreadPost(index)}
              className="thread-remove-post"
              aria-label="Remove post"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      ))}
      
      {/* Actions Bar - Toolbar */}
      <div className="mt-4 pt-3 border-t border-border">
        <div className="flex items-center justify-between gap-3">
          {/* Media / emoji / code / thread come from the shared toolbar; the
              post-only controls (poll, schedule, location, reply permission)
              are passed through as children. */}
          <ComposerToolbar
            media={media}
            onEmoji={handleEmojiSelect}
            onAddToThread={handleAddThreadPost}
            addToThreadDisabled={threadPosts.length >= 9}
            addToThreadTitle={threadPosts.length >= 9 ? 'Maximum 10 posts per thread' : 'Add to thread'}
          >
            {/* Poll */}
            <button
              type="button"
              onClick={() => setShowPoll(!showPoll)}
              className={`p-2 hover:bg-primary/10 rounded-full transition-colors ${
                showPoll ? 'text-primary bg-primary/10' : 'text-primary'
              }`}
              title="Add a poll"
              aria-label="Add poll"
            >
              <BarChart3 className="w-5 h-5" />
            </button>

            {/* Schedule */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setShowSchedulePicker(!showSchedulePicker)}
                className={`p-2 hover:bg-primary/10 rounded-full transition-colors ${
                  schedule ? 'text-primary bg-primary/10' : 'text-primary'
                }`}
                title="Schedule post"
                aria-label="Schedule post"
              >
                <Calendar className="w-5 h-5" />
              </button>

              {showSchedulePicker && (
                <div
                  className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/50 p-4"
                  onClick={() => setShowSchedulePicker(false)}
                >
                  <div onClick={(e) => e.stopPropagation()}>
                    <SchedulePostPicker
                      initial={schedule}
                      onSchedule={(selection) => {
                        setSchedule(selection);
                        setShowSchedulePicker(false);
                      }}
                      onClose={() => setShowSchedulePicker(false)}
                    />
                  </div>
                </div>
              )}
            </div>

            {/* Location */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setShowLocationPicker(!showLocationPicker)}
                className={`p-2 hover:bg-primary/10 rounded-full transition-colors ${
                  location ? 'text-primary bg-primary/10' : 'text-primary'
                }`}
                title="Add location"
                aria-label="Add location"
              >
                <MapPin className="w-5 h-5" />
              </button>

              {showLocationPicker && (
                <div className="absolute bottom-full mb-2 left-0 z-50">
                  <LocationPicker
                    onSelectLocation={(loc) => {
                      setLocation(loc);
                      setShowLocationPicker(false);
                    }}
                    onClose={() => setShowLocationPicker(false)}
                  />
                </div>
              )}
            </div>

            {/* Reply Permission */}
            <ReplyPermissionIndicator
              permission={replyPermission}
              onClick={() => setShowReplySettings(true)}
              showText={false}
              size="sm"
              className="p-2 hover:bg-primary/10 rounded-full transition-colors"
            />
          </ComposerToolbar>

          {/* Character Count */}
          <div className="flex items-center gap-3 ml-auto">
            {content.length > 0 && (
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
                      strokeDasharray={`${(content.length / characterLimit) * 62.83} 62.83`}
                      className={isOverLimit ? 'text-destructive' : isNearLimit ? 'text-yellow-500' : 'text-primary'}
                    />
                  </svg>
                </div>
                {isNearLimit && (
                  <span className={`text-xs ${isOverLimit ? 'text-destructive' : 'text-yellow-500'}`}>
                    {remainingChars}
                  </span>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
      
      {/* Reply Settings Modal */}
      <ReplySettingsModal
        isOpen={showReplySettings}
        onClose={() => setShowReplySettings(false)}
        currentSettings={{
          permission: replyPermission,
          canChange: true
        }}
        onSave={(newSettings) => {
          setReplyPermission(newSettings.permission);
          setShowReplySettings(false);
        }}
        isCreating={true}
      />
      

    </div>
  );
}