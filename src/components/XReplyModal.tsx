import React, { useState, useRef, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { X, Globe, Image as ImageIcon, Smile, BarChart3, Calendar, MapPin, Loader2, Plus, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Avatar, AvatarImage, AvatarFallback } from '@/components/ui/avatar';
import { useAuth } from '@/hooks/useAuth';
import { Post } from '@/lib/index';
import { getRelativeTime } from '@/lib/index';
import { demoUsers } from '@/data/index';
import EmojiPicker from 'emoji-picker-react';
import { cn } from '@/lib/utils';

interface XReplyModalProps {
  isOpen: boolean;
  onClose: () => void;
  post: Post;
  onReplySubmit: (content: string, media?: File[], gif?: string, poll?: PollData, scheduledFor?: Date, location?: string) => void;
}

interface PollData {
  options: string[];
  duration: number; // in days
}

interface ScheduleData {
  date: Date;
  time: string;
}

export function XReplyModal({ isOpen, onClose, post, onReplySubmit }: XReplyModalProps) {
  const { user } = useAuth();
  const [replyContent, setReplyContent] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  
  // Media state
  const [selectedMedia, setSelectedMedia] = useState<File[]>([]);
  const [mediaPreviews, setMediaPreviews] = useState<string[]>([]);
  const [selectedGif, setSelectedGif] = useState<string>('');
  
  // Emoji picker state
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const emojiPickerRef = useRef<HTMLDivElement>(null);
  
  // Poll state
  const [showPoll, setShowPoll] = useState(false);
  const [pollOptions, setPollOptions] = useState(['', '']);
  const [pollDuration, setPollDuration] = useState(1);
  
  // Schedule state
  const [showSchedule, setShowSchedule] = useState(false);
  const [scheduledDate, setScheduledDate] = useState<Date | null>(null);
  const [scheduledTime, setScheduledTime] = useState('');
  
  // Location state
  const [showLocation, setShowLocation] = useState(false);
  const [selectedLocation, setSelectedLocation] = useState('');
  const [locationQuery, setLocationQuery] = useState('');
  const [locationSuggestions, setLocationSuggestions] = useState<string[]>([]);
  
  // GIF picker state
  const [showGifPicker, setShowGifPicker] = useState(false);
  const [gifQuery, setGifQuery] = useState('');
  const [gifResults, setGifResults] = useState<any[]>([]);
  
  // Reply permission state
  const [replyPermission, setReplyPermission] = useState<'everyone' | 'following' | 'mentioned'>('everyone');
  const [showPermissionMenu, setShowPermissionMenu] = useState(false);

  // Get author info with fallback chain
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

  // Auto-resize textarea
  useEffect(() => {
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
      textareaRef.current.style.height = textareaRef.current.scrollHeight + 'px';
    }
  }, [replyContent]);

  // Focus textarea when modal opens
  useEffect(() => {
    if (isOpen && textareaRef.current) {
      setTimeout(() => textareaRef.current?.focus(), 100);
    }
  }, [isOpen]);

  // Close emoji picker when clicking outside
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (emojiPickerRef.current && !emojiPickerRef.current.contains(event.target as Node)) {
        setShowEmojiPicker(false);
      }
    };

    if (showEmojiPicker) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [showEmojiPicker]);

  // Handle media upload
  const handleMediaSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;

    // Limit to 4 images
    const validFiles = files.slice(0, 4);
    setSelectedMedia(validFiles);
    setSelectedGif(''); // Clear GIF if media is selected

    // Generate previews
    const previews = validFiles.map(file => URL.createObjectURL(file));
    setMediaPreviews(previews);
  };

  const removeMedia = (index: number) => {
    setSelectedMedia(prev => prev.filter((_, i) => i !== index));
    setMediaPreviews(prev => prev.filter((_, i) => i !== index));
  };

  // Handle emoji selection
  const handleEmojiClick = (emojiData: any) => {
    const emoji = emojiData.emoji;
    const textarea = textareaRef.current;
    if (!textarea) return;

    const start = textarea.selectionStart;
    const end = textarea.selectionEnd;
    const newContent = replyContent.substring(0, start) + emoji + replyContent.substring(end);
    
    setReplyContent(newContent);
    
    // Set cursor position after emoji
    setTimeout(() => {
      textarea.selectionStart = textarea.selectionEnd = start + emoji.length;
      textarea.focus();
    }, 0);
  };

  // Handle poll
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

  const togglePoll = () => {
    setShowPoll(!showPoll);
    if (!showPoll) {
      // Disable media/GIF when poll is enabled
      setSelectedMedia([]);
      setMediaPreviews([]);
      setSelectedGif('');
    }
  };

  // Handle GIF search (mock implementation - replace with Tenor/Giphy API)
  const searchGifs = async (query: string) => {
    // Mock GIF results
    const mockGifs = [
      'https://media.giphy.com/media/3o7abKhOpu0NwenH3O/giphy.gif',
      'https://media.giphy.com/media/l0HlBO7eyXzSZkJri/giphy.gif',
      'https://media.giphy.com/media/3o6Zt6KHxJTbXCnSvu/giphy.gif',
    ];
    setGifResults(mockGifs.map(url => ({ url })));
  };

  const selectGif = (gifUrl: string) => {
    setSelectedGif(gifUrl);
    setShowGifPicker(false);
    // Clear media when GIF is selected
    setSelectedMedia([]);
    setMediaPreviews([]);
  };

  // Handle location search (mock - replace with Google Places/Mapbox API)
  const searchLocations = (query: string) => {
    setLocationQuery(query);
    // Mock location suggestions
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

  const handleSubmit = async () => {
    if (!replyContent.trim() || isOverLimit || isSubmitting) return;

    setIsSubmitting(true);
    try {
      const pollData = showPoll && pollOptions.some(opt => opt.trim()) 
        ? { options: pollOptions.filter(opt => opt.trim()), duration: pollDuration }
        : undefined;

      await onReplySubmit(
        replyContent,
        selectedMedia.length > 0 ? selectedMedia : undefined,
        selectedGif || undefined,
        pollData,
        scheduledDate || undefined,
        selectedLocation || undefined
      );
      
      // Reset state
      setReplyContent('');
      setSelectedMedia([]);
      setMediaPreviews([]);
      setSelectedGif('');
      setShowPoll(false);
      setPollOptions(['', '']);
      setScheduledDate(null);
      setSelectedLocation('');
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

  const canSubmit = replyContent.trim().length > 0 && !isOverLimit && !isSubmitting;

  return (
    <AnimatePresence>
        <div className="fixed inset-0 z-50 flex items-start md:items-center justify-center md:p-4">
        {/* Backdrop */}
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2 }}
          className="absolute inset-0 bg-black/60 backdrop-blur-sm"
          onClick={onClose}
        />
        
        {/* Modal */}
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
          {/* Header */}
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

          {/* Scrollable Content */}
          <div className="overflow-y-auto flex-1">
            {/* Original Post with Thread Connector */}
            <div className="px-4 pt-4">
              <div className="flex gap-3">
                {/* Avatar with thread line */}
                <div className="flex flex-col items-center">
                  <Avatar className="w-10 h-10 flex-shrink-0">
                    {author?.avatar ? (
                      <AvatarImage src={author.avatar} />
                    ) : null}
                    <AvatarFallback className="bg-primary text-primary-foreground">
                      {author?.name?.[0]?.toUpperCase() || 'U'}
                    </AvatarFallback>
                  </Avatar>
                  {/* Thread connector line */}
                  <div className="w-0.5 bg-border flex-1 my-1" style={{ minHeight: '20px' }} />
                </div>

                {/* Post content */}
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

            {/* Reply Input */}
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

                  {/* Media Previews */}
                  {mediaPreviews.length > 0 && (
                    <div className={cn(
                      "grid gap-2 mt-3 rounded-2xl overflow-hidden border border-border",
                      mediaPreviews.length === 1 && "grid-cols-1",
                      mediaPreviews.length === 2 && "grid-cols-2",
                      mediaPreviews.length >= 3 && "grid-cols-2"
                    )}>
                      {mediaPreviews.map((preview, index) => (
                        <div key={index} className="relative group aspect-video">
                          <img 
                            src={preview} 
                            alt={`Preview ${index + 1}`}
                            className="w-full h-full object-cover"
                          />
                          <button
                            onClick={() => removeMedia(index)}
                            className="absolute top-2 right-2 w-8 h-8 bg-black/70 hover:bg-black/90 rounded-full flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity"
                          >
                            <X className="w-4 h-4 text-white" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* GIF Preview */}
                  {selectedGif && (
                    <div className="relative mt-3 rounded-2xl overflow-hidden border border-border inline-block">
                      <img src={selectedGif} alt="Selected GIF" className="max-w-full h-auto" />
                      <button
                        onClick={() => setSelectedGif('')}
                        className="absolute top-2 right-2 w-8 h-8 bg-black/70 hover:bg-black/90 rounded-full flex items-center justify-center"
                      >
                        <X className="w-4 h-4 text-white" />
                      </button>
                    </div>
                  )}

                  {/* Poll */}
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

                  {/* Scheduled Time */}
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

                  {/* Location */}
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
          </div>

          {/* Footer */}
          <div className="px-4 py-3 border-t border-border flex-shrink-0">
            {/* Reply Permission */}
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
              {/* Toolbar */}
              <div className="flex items-center gap-1">
                {/* Hidden file input */}
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*,video/*"
                  multiple
                  onChange={handleMediaSelect}
                  className="hidden"
                />

                {/* Media Upload */}
                <button
                  onClick={() => fileInputRef.current?.click()}
                  disabled={showPoll || !!selectedGif}
                  className={cn(
                    "p-2 rounded-full hover:bg-primary/10 transition-colors",
                    (showPoll || selectedGif) && "opacity-50 cursor-not-allowed"
                  )}
                  title="Add photos or videos"
                  aria-label="Add media"
                >
                  <ImageIcon className="w-5 h-5 text-primary" />
                </button>

                {/* GIF - Placeholder for now */}
                <button
                  onClick={() => setShowGifPicker(!showGifPicker)}
                  disabled={showPoll || selectedMedia.length > 0}
                  className={cn(
                    "p-2 rounded-full hover:bg-primary/10 transition-colors text-sm font-bold",
                    (showPoll || selectedMedia.length > 0) && "opacity-50 cursor-not-allowed"
                  )}
                  title="Add GIF"
                  aria-label="Add GIF"
                >
                  <span className="text-primary">GIF</span>
                </button>

                {/* Poll */}
                <button
                  onClick={togglePoll}
                  disabled={selectedMedia.length > 0 || !!selectedGif}
                  className={cn(
                    "p-2 rounded-full hover:bg-primary/10 transition-colors",
                    (selectedMedia.length > 0 || selectedGif) && "opacity-50 cursor-not-allowed",
                    showPoll && "bg-primary/10"
                  )}
                  title="Add a poll"
                  aria-label="Add poll"
                >
                  <BarChart3 className="w-5 h-5 text-primary" />
                </button>

                {/* Emoji */}
                <div className="relative" ref={emojiPickerRef}>
                  <button
                    onClick={() => setShowEmojiPicker(!showEmojiPicker)}
                    className={cn(
                      "p-2 rounded-full hover:bg-primary/10 transition-colors",
                      showEmojiPicker && "bg-primary/10"
                    )}
                    title="Add emoji"
                    aria-label="Add emoji"
                  >
                    <Smile className="w-5 h-5 text-primary" />
                  </button>

                  {showEmojiPicker && (
                    <div className="absolute bottom-full right-0 mb-2 z-50">
                      <EmojiPicker
                        onEmojiClick={handleEmojiClick}
                        width={350}
                        height={400}
                        searchPlaceHolder="Search emoji..."
                        previewConfig={{ showPreview: false }}
                      />
                    </div>
                  )}
                </div>

                {/* Schedule - Placeholder */}
                <button
                  onClick={() => setShowSchedule(!showSchedule)}
                  className="p-2 rounded-full hover:bg-primary/10 transition-colors"
                  title="Schedule"
                  aria-label="Schedule reply"
                >
                  <Calendar className="w-5 h-5 text-primary" />
                </button>

                {/* Location - Placeholder */}
                <button
                  onClick={() => setShowLocation(!showLocation)}
                  className="p-2 rounded-full hover:bg-primary/10 transition-colors"
                  title="Add location"
                  aria-label="Add location"
                >
                  <MapPin className="w-5 h-5 text-primary" />
                </button>
              </div>

              {/* Character Count and Reply Button */}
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
                  ) : scheduledDate ? (
                    'Schedule'
                  ) : (
                    'Reply'
                  )}
                </Button>
              </div>
            </div>
          </div>

          {/* GIF Picker Popup */}
          {showGifPicker && (
            <div className="absolute bottom-16 left-4 right-4 bg-background border border-border rounded-xl shadow-2xl p-4 max-h-[400px] overflow-y-auto">
              <div className="flex items-center justify-between mb-3">
                <h3 className="font-semibold">Choose a GIF</h3>
                <button onClick={() => setShowGifPicker(false)}>
                  <X className="w-5 h-5" />
                </button>
              </div>
              <input
                type="text"
                placeholder="Search GIFs..."
                value={gifQuery}
                onChange={(e) => {
                  setGifQuery(e.target.value);
                  searchGifs(e.target.value);
                }}
                className="w-full px-3 py-2 bg-muted rounded-lg mb-3 outline-none"
              />
              <div className="grid grid-cols-2 gap-2">
                {gifResults.map((gif, index) => (
                  <button
                    key={index}
                    onClick={() => selectGif(gif.url)}
                    className="aspect-video rounded-lg overflow-hidden hover:opacity-80 transition-opacity"
                  >
                    <img src={gif.url} alt="GIF" className="w-full h-full object-cover" />
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Location Picker Popup */}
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

          {/* Schedule Picker Popup */}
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
