import React, { useState, useRef, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { X, Globe, BarChart3, Calendar, MapPin, Loader2, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Avatar, AvatarImage, AvatarFallback } from '@/components/ui/avatar';
import { useAuth } from '@/hooks/useAuth';
import { Post } from '@/lib/index';
import { getRelativeTime } from '@/lib/index';
import { cn } from '@/lib/utils';
import { useComposerMedia } from '@/components/composer/useComposerMedia';
import { ComposerAttachments, ComposerToolbar } from '@/components/composer/ComposerMedia';
import { buildReplyContent } from '@/lib/composer/attachments';

interface PollData {
  options: string[];
  duration: number;
}

export interface ReplyThreadPart {
  content: string;
}

interface XReplyModalProps {
  isOpen: boolean;
  onClose: () => void;
  post: Post;
  onReplySubmit: (
    content: string,
    media?: File[],
    gif?: string,
    poll?: PollData,
    scheduledFor?: Date,
    location?: string,
    threadParts?: ReplyThreadPart[],
  ) => void;
}

export function XReplyModal({ isOpen, onClose, post, onReplySubmit }: XReplyModalProps) {
  const { user } = useAuth();
  const [replyContent, setReplyContent] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const media = useComposerMedia();

  const [threadParts, setThreadParts] = useState<Array<{ id: string; content: string }>>([]);

  const [showPoll, setShowPoll] = useState(false);
  const [pollOptions, setPollOptions] = useState(['', '']);
  const [pollDuration, setPollDuration] = useState(1);

  const [showSchedule, setShowSchedule] = useState(false);
  const [scheduledDate, setScheduledDate] = useState<Date | null>(null);
  const [scheduledTime, setScheduledTime] = useState('');

  const [showLocation, setShowLocation] = useState(false);
  const [selectedLocation, setSelectedLocation] = useState('');
  const [locationQuery, setLocationQuery] = useState('');
  const [locationSuggestions, setLocationSuggestions] = useState<string[]>([]);

  const [replyPermission, setReplyPermission] = useState<'everyone' | 'following' | 'mentioned'>('everyone');
  const [showPermissionMenu, setShowPermissionMenu] = useState(false);

  const postAny = post as any;
  const authorName = post.authorName || postAny.author?.name || postAny.displayName ||
                     postAny.userName || postAny.user?.name || postAny.name || 'Unknown';
  const authorHandle = post.authorHandle || postAny.author?.handle || postAny.author?.username ||
                       postAny.username || postAny.handle || postAny.user?.username ||
                       postAny.user?.handle || 'unknown';
  const authorAvatar = post.authorAvatar || postAny.author?.avatar || postAny.author?.profileImage ||
                       postAny.avatar || postAny.user?.avatar || null;

  const author = {
    id: post.userId,
    name: authorName,
    username: authorHandle,
    avatar: authorAvatar
  };
  const characterLimit = 280;
  const remainingChars = characterLimit - replyContent.length;
  const isOverLimit = remainingChars < 0;
  const charPercentage = (replyContent.length / characterLimit) * 100;

  useEffect(() => {
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
      textareaRef.current.style.height = textareaRef.current.scrollHeight + 'px';
    }
  }, [replyContent]);

  useEffect(() => {
    if (isOpen && textareaRef.current) {
      setTimeout(() => textareaRef.current?.focus(), 100);
    }
  }, [isOpen]);

  const handleEmojiSelect = (emoji: string) => {
    const textarea = textareaRef.current;
    if (!textarea) {
      setReplyContent((prev) => prev + emoji);
      return;
    }
    const start = textarea.selectionStart;
    const end = textarea.selectionEnd;
    setReplyContent((prev) => prev.substring(0, start) + emoji + prev.substring(end));
    setTimeout(() => {
      textarea.selectionStart = textarea.selectionEnd = start + emoji.length;
      textarea.focus();
    }, 0);
  };

  const addThreadPart = () => {
    if (threadParts.length === 0 && !replyContent.trim()) return;
    if (threadParts.length > 0 && !threadParts[threadParts.length - 1].content.trim()) return;
    if (threadParts.length >= 9) return;
    setThreadParts((prev) => [...prev, { id: `${Date.now()}-${prev.length}`, content: '' }]);
  };

  const updateThreadPart = (index: number, value: string) => {
    setThreadParts((prev) => prev.map((p, i) => (i === index ? { ...p, content: value } : p)));
  };

  const removeThreadPart = (index: number) => {
    setThreadParts((prev) => prev.filter((_, i) => i !== index));
  };

  const addPollOption = () => {
    if (pollOptions.length < 4) {
      setPollOptions([...pollOptions, '']);
    }
  };

  const updatePollOption = (index: number, value: string) => {
    const newOptions = [...pollOptions];
    newOptions[index] = value;
    setPollOptions(newOptions);
  };

  const removePollOption = (index: number) => {
    if (pollOptions.length > 2) {
      setPollOptions(pollOptions.filter((_, i) => i !== index));
    }
  };

  const togglePoll = () => setShowPoll((v) => !v);

  const searchLocations = (query: string) => {
    setLocationQuery(query);
    const mockLocations = [
      'New York, NY, USA',
      'Los Angeles, CA, USA',
      'Chicago, IL, USA',
      'Mumbai, Maharashtra, India',
      'Delhi, India',
    ].filter(loc => loc.toLowerCase().includes(query.toLowerCase()));
    setLocationSuggestions(mockLocations);
  };

  const selectLocation = (location: string) => {
    setSelectedLocation(location);
    setShowLocation(false);
    setLocationQuery('');
  };

  const resetAll = () => {
    setReplyContent('');
    setThreadParts([]);
    media.reset();
    setShowPoll(false);
    setPollOptions(['', '']);
    setScheduledDate(null);
    setScheduledTime('');
    setSelectedLocation('');
  };

  const handleSubmit = async () => {
    if (!canSubmit) return;

    setIsSubmitting(true);
    try {
      const pollData = showPoll && pollOptions.some(opt => opt.trim())
        ? { options: pollOptions.filter(opt => opt.trim()), duration: pollDuration }
        : undefined;

      const content = buildReplyContent(replyContent, {
        images: media.images,
        videos: media.videos,
        codeSnippets: media.codeSnippets,
      });

      const parts = threadParts
        .map((p) => ({ content: p.content.trim() }))
        .filter((p) => p.content.length > 0);

      await onReplySubmit(
        content,
        undefined,
        undefined,
        pollData,
        scheduledDate || undefined,
        selectedLocation || undefined,
        parts.length > 0 ? parts : undefined,
      );

      resetAll();
      onClose();
    } catch (error) {
      console.error('Error submitting reply:', error);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      onClose();
    }
    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
      handleSubmit();
    }
  };

  if (!isOpen) return null;

  const canSubmit =
    (replyContent.trim().length > 0 || media.hasAny) &&
    !isOverLimit &&
    !isSubmitting &&
    media.uploading === 0;

  return (
    <AnimatePresence>
        <div className="fixed inset-0 z-50 flex items-start md:items-center justify-center md:p-4">
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2 }}
          className="absolute inset-0 bg-black/60 backdrop-blur-sm"
          onClick={onClose}
        />

        <motion.div
          initial={{ opacity: 0, y: 50 }}
          animate={{
            opacity: 1,
            y: 0,
            transition: {
              type: "spring",
              damping: 25,
              stiffness: 300,
              duration: 0.3
            }
          }}
          exit={{
            opacity: 0,
            y: 50,
            transition: {
              duration: 0.2
            }
          }}
          className="relative w-full md:max-w-xl bg-background md:rounded-2xl shadow-2xl overflow-hidden max-h-screen md:max-h-[90vh] flex flex-col mt-0 md:mt-0"
          onKeyDown={handleKeyDown}
        >
          <div className="flex items-center px-4 py-3 border-b border-border flex-shrink-0">
            <Button
              variant="ghost"
              size="sm"
              onClick={onClose}
              className="h-8 w-8 p-0 hover:bg-muted rounded-full"
              aria-label="Close"
            >
              <X className="w-5 h-5" />
            </Button>
          </div>

          <div className="overflow-y-auto flex-1">
            <div className="px-4 pt-4">
              <div className="flex gap-3">
                <div className="flex flex-col items-center">
                  <Avatar className="w-10 h-10 flex-shrink-0">
                    {author?.avatar ? (
                      <AvatarImage src={author.avatar} />
                    ) : null}
                    <AvatarFallback className="bg-primary text-primary-foreground">
                      {author?.name?.[0]?.toUpperCase() || 'U'}
                    </AvatarFallback>
                  </Avatar>
                  <div className="w-0.5 bg-border flex-1 my-1" style={{ minHeight: '20px' }} />
                </div>

                <div className="flex-1 min-w-0 pb-3">
                  <div className="flex items-center gap-1.5 mb-1">
                    <span className="font-semibold text-sm">{author?.name || 'User'}</span>
                    <span className="text-xs text-muted-foreground">@{author?.username || 'user'}</span>
                    <span className="text-xs text-muted-foreground">·</span>
                    <span className="text-xs text-muted-foreground">
                      {getRelativeTime(post.timestamp)}
                    </span>
                  </div>

                  <p className="text-[15px] leading-normal mb-2">{post.content}</p>

                  {post.media && (
                    <img
                      src={Array.isArray(post.media) ? post.media[0] : post.media}
                      alt="Post media"
                      className="rounded-2xl max-w-full h-auto mb-2 border border-border"
                    />
                  )}

                  <div className="text-[13px] text-muted-foreground">
                    Replying to <span className="text-primary hover:underline cursor-pointer">@{author?.username || 'user'}</span>
                  </div>
                </div>
              </div>
            </div>

            <div className="px-4 pb-4">
              <div className="flex gap-3">
                <Avatar className="w-10 h-10 flex-shrink-0">
                  {user?.avatar ? (
                    <AvatarImage src={user.avatar} />
                  ) : null}
                  <AvatarFallback className="bg-primary text-primary-foreground">
                    {user?.name?.[0]?.toUpperCase() || 'U'}
                  </AvatarFallback>
                </Avatar>

                <div className="flex-1 min-w-0">
                  <textarea
                    ref={textareaRef}
                    value={replyContent}
                    onChange={(e) => setReplyContent(e.target.value)}
                    placeholder="Post your reply"
                    className="w-full text-[15px] bg-transparent border-none outline-none resize-none placeholder:text-muted-foreground/60 min-h-[60px] max-h-[300px]"
                    style={{ fieldSizing: 'content' } as any}
                  />

                  <ComposerAttachments media={media} />

                  {showPoll && (
                    <div className="mt-3 p-3 border border-border rounded-xl space-y-2">
                      {pollOptions.map((option, index) => (
                        <div key={index} className="flex items-center gap-2">
                          <input
                            type="text"
                            value={option}
                            onChange={(e) => updatePollOption(index, e.target.value)}
                            placeholder={`Option ${index + 1}`}
                            className="flex-1 px-3 py-2 bg-muted rounded-lg text-sm outline-none focus:ring-2 focus:ring-primary/20"
                          />
                          {pollOptions.length > 2 && (
                            <button
                              onClick={() => removePollOption(index)}
                              className="p-2 hover:bg-muted rounded-full"
                            >
                              <X className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      ))}
                      {pollOptions.length < 4 && (
                        <button
                          onClick={addPollOption}
                          className="text-sm text-primary hover:underline"
                        >
                          + Add option
                        </button>
                      )}
                      <div className="flex items-center justify-between pt-2">
                        <select
                          value={pollDuration}
                          onChange={(e) => setPollDuration(Number(e.target.value))}
                          className="px-3 py-1.5 bg-muted rounded-lg text-sm"
                        >
                          <option value={1}>1 day</option>
                          <option value={3}>3 days</option>
                          <option value={5}>5 days</option>
                          <option value={7}>7 days</option>
                        </select>
                        <button
                          onClick={() => setShowPoll(false)}
                          className="text-sm text-destructive hover:underline"
                        >
                          Remove poll
                        </button>
                      </div>
                    </div>
                  )}

                  {scheduledDate && (
                    <div className="mt-3 px-3 py-2 bg-muted rounded-lg flex items-center justify-between">
                      <span className="text-sm">
                        Scheduled for {scheduledDate.toLocaleDateString()} at {scheduledTime}
                      </span>
                      <button
                        onClick={() => {
                          setScheduledDate(null);
                          setScheduledTime('');
                        }}
                        className="p-1 hover:bg-background rounded"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  )}

                  {selectedLocation && (
                    <div className="mt-3 px-3 py-2 bg-muted rounded-lg flex items-center justify-between">
                      <span className="text-sm flex items-center gap-1.5">
                        <MapPin className="w-4 h-4" />
                        {selectedLocation}
                      </span>
                      <button
                        onClick={() => setSelectedLocation('')}
                        className="p-1 hover:bg-background rounded"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  )}
                </div>
              </div>
            </div>

            {threadParts.map((part, index) => (
              <div key={part.id} className="px-4 pb-4">
                <div className="flex gap-3">
                  <Avatar className="w-10 h-10 flex-shrink-0">
                    {user?.avatar ? <AvatarImage src={user.avatar} /> : null}
                    <AvatarFallback className="bg-primary text-primary-foreground">
                      {user?.name?.[0]?.toUpperCase() || 'U'}
                    </AvatarFallback>
                  </Avatar>
                  <div className="flex-1 min-w-0">
                    <textarea
                      value={part.content}
                      onChange={(e) => updateThreadPart(index, e.target.value)}
                      placeholder={`Reply ${index + 2} of thread…`}
                      className="w-full text-[15px] bg-transparent border-none outline-none resize-none placeholder:text-muted-foreground/60 min-h-[48px]"
                      autoFocus={index === threadParts.length - 1}
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => removeThreadPart(index)}
                    className="p-2 h-9 text-muted-foreground hover:text-destructive"
                    aria-label="Remove reply from thread"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>

          <div className="px-4 py-3 border-t border-border flex-shrink-0">
            <div className="relative mb-3">
              <button
                onClick={() => setShowPermissionMenu(!showPermissionMenu)}
                className="flex items-center gap-1.5 text-sm text-primary hover:underline"
              >
                <Globe className="w-4 h-4" />
                <span>
                  {replyPermission === 'everyone' && 'Everyone can reply'}
                  {replyPermission === 'following' && 'People you follow can reply'}
                  {replyPermission === 'mentioned' && 'Only people you mention can reply'}
                </span>
              </button>

              {showPermissionMenu && (
                <div className="absolute bottom-full left-0 mb-2 bg-background border border-border rounded-xl shadow-lg overflow-hidden min-w-[250px]">
                  {[
                    { value: 'everyone' as const, label: 'Everyone', icon: Globe },
                    { value: 'following' as const, label: 'People you follow', icon: Globe },
                    { value: 'mentioned' as const, label: 'Only people you mention', icon: Globe },
                  ].map((option) => (
                    <button
                      key={option.value}
                      onClick={() => {
                        setReplyPermission(option.value);
                        setShowPermissionMenu(false);
                      }}
                      className="w-full px-4 py-3 hover:bg-muted flex items-center gap-3 text-left"
                    >
                      <option.icon className="w-5 h-5" />
                      <span className="text-sm">{option.label}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="flex items-center justify-between">
              <ComposerToolbar
                media={media}
                onEmoji={handleEmojiSelect}
                onAddToThread={addThreadPart}
                addToThreadDisabled={threadParts.length >= 9}
                addToThreadTitle={
                  threadParts.length >= 9 ? 'Maximum 10 replies per thread' : 'Add another reply to this thread'
                }
              >
                <button
                  onClick={togglePoll}
                  className={cn(
                    'p-2 rounded-full hover:bg-primary/10 transition-colors',
                    showPoll && 'bg-primary/10',
                  )}
                  title="Add a poll"
                  aria-label="Add poll"
                >
                  <BarChart3 className="w-5 h-5 text-primary" />
                </button>

                <button
                  onClick={() => setShowSchedule(!showSchedule)}
                  className="p-2 rounded-full hover:bg-primary/10 transition-colors"
                  title="Schedule"
                  aria-label="Schedule reply"
                >
                  <Calendar className="w-5 h-5 text-primary" />
                </button>

                <button
                  onClick={() => setShowLocation(!showLocation)}
                  className="p-2 rounded-full hover:bg-primary/10 transition-colors"
                  title="Add location"
                  aria-label="Add location"
                >
                  <MapPin className="w-5 h-5 text-primary" />
                </button>
              </ComposerToolbar>

              <div className="flex items-center gap-3">
                {replyContent.length > 0 && (
                  <div className="relative w-8 h-8">
                    <svg className="w-8 h-8 transform -rotate-90" viewBox="0 0 36 36">
                      <circle
                        cx="18"
                        cy="18"
                        r="16"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="3"
                        className="text-muted-foreground/20"
                      />
                      <circle
                        cx="18"
                        cy="18"
                        r="16"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="3"
                        strokeDasharray={`${2 * Math.PI * 16}`}
                        strokeDashoffset={`${2 * Math.PI * 16 * (1 - Math.min(charPercentage / 100, 1))}`}
                        className={cn(
                          charPercentage >= 100 ? "text-destructive" :
                          charPercentage >= 80 ? "text-yellow-500" :
                          "text-primary"
                        )}
                      />
                    </svg>
                    {charPercentage >= 80 && (
                      <span className={cn(
                        "absolute inset-0 flex items-center justify-center text-[10px] font-semibold",
                        isOverLimit ? "text-destructive" : "text-yellow-600"
                      )}>
                        {remainingChars}
                      </span>
                    )}
                  </div>
                )}

                <Button
                  onClick={handleSubmit}
                  disabled={!canSubmit}
                  className="rounded-full px-5 font-semibold"
                >
                  {isSubmitting ? (
                    <>
                      <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                      Replying...
                    </>
                  ) : media.uploading > 0 ? (
                    <>
                      <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                      Uploading…
                    </>
                  ) : scheduledDate ? (
                    'Schedule'
                  ) : threadParts.length > 0 ? (
                    'Reply All'
                  ) : (
                    'Reply'
                  )}
                </Button>
              </div>
            </div>
          </div>

          {showLocation && (
            <div className="absolute bottom-16 left-4 right-4 bg-background border border-border rounded-xl shadow-2xl p-4">
              <div className="flex items-center justify-between mb-3">
                <h3 className="font-semibold">Add location</h3>
                <button onClick={() => setShowLocation(false)}>
                  <X className="w-5 h-5" />
                </button>
              </div>
              <input
                type="text"
                placeholder="Search locations..."
                value={locationQuery}
                onChange={(e) => searchLocations(e.target.value)}
                className="w-full px-3 py-2 bg-muted rounded-lg mb-3 outline-none"
              />
              <div className="space-y-1">
                {locationSuggestions.map((location, index) => (
                  <button
                    key={index}
                    onClick={() => selectLocation(location)}
                    className="w-full px-3 py-2 hover:bg-muted rounded-lg text-left text-sm"
                  >
                    {location}
                  </button>
                ))}
              </div>
            </div>
          )}

          {showSchedule && (
            <div className="absolute bottom-16 left-4 right-4 bg-background border border-border rounded-xl shadow-2xl p-4">
              <div className="flex items-center justify-between mb-3">
                <h3 className="font-semibold">Schedule reply</h3>
                <button onClick={() => setShowSchedule(false)}>
                  <X className="w-5 h-5" />
                </button>
              </div>
              <div className="space-y-3">
                <div>
                  <label className="text-sm text-muted-foreground mb-1 block">Date</label>
                  <input
                    type="date"
                    min={new Date().toISOString().split('T')[0]}
                    onChange={(e) => setScheduledDate(new Date(e.target.value))}
                    className="w-full px-3 py-2 bg-muted rounded-lg outline-none"
                  />
                </div>
                <div>
                  <label className="text-sm text-muted-foreground mb-1 block">Time</label>
                  <input
                    type="time"
                    value={scheduledTime}
                    onChange={(e) => setScheduledTime(e.target.value)}
                    className="w-full px-3 py-2 bg-muted rounded-lg outline-none"
                  />
                </div>
                <Button
                  onClick={() => setShowSchedule(false)}
                  className="w-full"
                  disabled={!scheduledDate || !scheduledTime}
                >
                  Confirm
                </Button>
              </div>
            </div>
          )}
        </motion.div>
      </div>
    </AnimatePresence>
  );
}
