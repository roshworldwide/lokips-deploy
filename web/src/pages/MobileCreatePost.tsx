import { useState, useRef, useEffect } from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import { CodeEditorModal, CodeSnippetPreview, CodeSnippetData } from '@/components/CodeSnippet';
import { MentionInput } from '@/components/MentionInput';
import { useNavigate } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { UserAvatar } from '@/components/UserAvatar';
import { useAuth } from '@/hooks/useAuth';
import { useToast } from '@/hooks/use-toast';
import { uploadFile } from '@/lib/api/users';
import { Image, BarChart3, MapPin, Calendar, Globe, Plus, X, Loader2 } from 'lucide-react';
import { ROUTE_PATHS } from '@/lib/index';
import { ReplyPermission } from '@/hooks/useReplySystem';
import { SchedulePostPicker } from '@/components/SchedulePostPicker';
import { LocationPicker } from '@/components/LocationPicker';
import { formatScheduleLabel, type ScheduleSelection } from '@/lib/timezone';

// Reject oversized media client-side; media is uploaded to /uploads and only
// the hosted URL is attached to the post (never base64 in the JSON body).
const MAX_MEDIA_BYTES = 50 * 1024 * 1024; // 50MB

/**
 * Mobile-only full-page post creation interface
 * Matches X.com mobile posting experience
 */
export default function MobileCreatePost() {
  const { t } = useLanguage();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { toast } = useToast();
  const [content, setContent] = useState('');
  const [isPosting, setIsPosting] = useState(false);
  const [selectedImages, setSelectedImages] = useState<string[]>([]);
  const [selectedVideos, setSelectedVideos] = useState<string[]>([]);
  const [uploadingMedia, setUploadingMedia] = useState(0);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Upload each picked image/video to /uploads; store only the hosted URL.
  const handleMediaFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    for (const file of Array.from(files)) {
      const isImage = file.type.startsWith('image/');
      const isVideo = file.type.startsWith('video/');
      if (!isImage && !isVideo) continue;

      if (file.size > MAX_MEDIA_BYTES) {
        toast({
          title: 'File too large',
          description: `"${file.name}" is ${(file.size / 1024 / 1024).toFixed(0)}MB. The maximum is 50MB.`,
          variant: 'destructive',
        });
        continue;
      }

      setUploadingMedia((n) => n + 1);
      try {
        const url = await uploadFile(file);
        if (isVideo) setSelectedVideos((prev) => [...prev, url]);
        else setSelectedImages((prev) => [...prev, url]);
      } catch (err) {
        toast({
          title: 'Upload failed',
          description: err instanceof Error ? err.message : `Could not upload "${file.name}".`,
          variant: 'destructive',
        });
      } finally {
        setUploadingMedia((n) => n - 1);
      }
    }
  };

  // Thread posts state — mirrors InlinePostCreator logic
  const [threadPosts, setThreadPosts] = useState<Array<{ id: string; content: string }>>([]);

  // State for all post creation features
  const [showPoll, setShowPoll] = useState(false);
  const [showSchedulePicker, setShowSchedulePicker] = useState(false);
  const [showLocationPicker, setShowLocationPicker] = useState(false);
  const [showReplyDropdown, setShowReplyDropdown] = useState(false);
  const [schedule, setSchedule] = useState<ScheduleSelection | null>(null);
  const [location, setLocation] = useState<string | null>(null);
  const [replyPermission, setReplyPermission] = useState<ReplyPermission>('everyone');
  const [codeSnippets, setCodeSnippets] = useState<CodeSnippetData[]>([]);
  const [showCodeEditor, setShowCodeEditor] = useState(false);

  const handlePost = async () => {
    if ((!content.trim() && codeSnippets.length === 0) || isPosting) return;
    if (uploadingMedia > 0) {
      toast({ title: 'Please wait', description: 'Media is still uploading.' });
      return;
    }

    setIsPosting(true);

    try {
      const hasVideos = selectedVideos.length > 0;
      const hasImages = selectedImages.length > 0;
      const mediaType = hasVideos ? 'video' : hasImages ? 'image' : undefined;
      const media = hasVideos ? selectedVideos : hasImages ? selectedImages : null;

      // Create new post
      const newPost = {
        id: `post-${Date.now()}`,
        userId: user?.id || 'current_user',
        content: content.trim(),
        timestamp: new Date().toISOString(),
        likes: 0,
        comments: 0,
        reposts: 0,
        shares: 0,
        bookmarks: 0,
        impressions: 0,
        isNew: true,
        images: selectedImages,
        videos: selectedVideos,
        media,
        mediaType,
        ...(codeSnippets.length > 0 ? { codeSnippets } : {}),
        ...(threadPosts.length > 0 ? { threadPosts } : {}),
        ...(schedule ? { scheduledAt: schedule.epochMs } : {}),
      };

      // Save to localStorage
      const existingPosts = JSON.parse(localStorage.getItem('lokips_all_posts') || '[]');
      const updatedPosts = [newPost, ...existingPosts];
      localStorage.setItem('lokips_all_posts', JSON.stringify(updatedPosts));

      // Dispatch event to notify other components
      window.dispatchEvent(new CustomEvent('lokips-posts-loaded'));
      window.dispatchEvent(new CustomEvent('lokips-post-created', { detail: { post: newPost } }));

      // Navigate back to Social feed
      navigate(ROUTE_PATHS.HOME);
    } catch (error) {
      console.error('❌ Failed to create post:', error);
    } finally {
      setIsPosting(false);
    }
  };

  const handleCancel = () => {
    navigate(-1);
  };

  // Thread: add a new thread post (same logic as InlinePostCreator)
  const handleAddThreadPost = () => {
    if (threadPosts.length === 0 && !content.trim()) return;
    if (threadPosts.length > 0 && !threadPosts[threadPosts.length - 1].content.trim()) return;
    if (threadPosts.length >= 9) return;

    setThreadPosts(prev => [...prev, { id: Date.now().toString(), content: '' }]);
  };

  const handleRemoveThreadPost = (index: number) => {
    setThreadPosts(prev => prev.filter((_, i) => i !== index));
  };

  const handleThreadContentChange = (index: number, value: string) => {
    setThreadPosts(prev => {
      const updated = [...prev];
      updated[index] = { ...updated[index], content: value };
      return updated;
    });
  };

  // Auto-focus textarea
  useEffect(() => {
    setTimeout(() => {
      textareaRef.current?.focus();
    }, 100);
  }, []);

  // Auto-resize textarea as content grows
  useEffect(() => {
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
      textareaRef.current.style.height = textareaRef.current.scrollHeight + 'px';
    }
  }, [content]);

  const postButtonLabel = isPosting ? 'Posting...' : threadPosts.length > 0 ? 'Post All' : 'Post';

  return (
    <div className="fixed inset-0 bg-background z-[9999] flex flex-col">

      {/* ─── Top bar: only X (close) icon ─── */}
      <div className="flex items-center px-4 py-3 border-b border-border flex-shrink-0">
        <button
          onClick={handleCancel}
          className="p-1 rounded-full hover:bg-accent transition-colors"
          aria-label={t('common.close', 'Close')}
        >
          <X className="w-5 h-5" />
        </button>
        {/* spacer so X stays left-aligned */}
        <div className="flex-1" />
      </div>

      {/* ─── Scrollable content area ─── */}
      <div className="flex-1 overflow-y-auto">
        <div className="p-4">

          {/* ── Main post row: avatar + textarea + Cancel/Post ── */}
          <div className="flex gap-3">
            {/* Avatar */}
            <div className="flex-shrink-0 pt-1">
              <UserAvatar
                name={user?.name || 'User'}
                imageUrl={user?.avatar}
                size="md"
              />
            </div>

            {/* Text + buttons (mirrors desktop InlinePostCreator layout) */}
            <div className="flex-1">
              <div className="flex items-start gap-2">
                {/* Textarea */}
                <div className="flex-1" style={{ position: 'relative' }}>
                  <MentionInput
                    textareaRef={textareaRef}
                    value={content}
                    onChange={setContent}
                    placeholder={t('compose.whats_going_on', "What's Going on?")}
                    className="min-h-[120px] border-none shadow-none text-lg p-0 focus-visible:ring-0 focus-visible:ring-offset-0 placeholder:text-muted-foreground"
                    style={{ fontSize: '18px', lineHeight: '26px' }}
                    minHeight={120}
                  />
                </div>

                {/* Cancel + Post buttons — right side of textarea, just like desktop */}
                <div className="flex flex-col items-end gap-2 flex-shrink-0 pt-1">
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={handleCancel}
                    className="rounded-full text-sm font-semibold px-3 py-1.5 h-auto"
                  >
                    Cancel
                  </Button>
                  <Button
                    onClick={handlePost}
                    disabled={!content.trim() || isPosting || uploadingMedia > 0}
                    size="sm"
                    className="rounded-full text-sm font-semibold px-4 py-1.5 h-auto"
                  >
                    {uploadingMedia > 0 && <Loader2 className="w-4 h-4 animate-spin mr-1" />}
                    {postButtonLabel}
                  </Button>
                </div>
              </div>
            </div>
          </div>

          {/* ── Media previews + upload progress ── */}
          {uploadingMedia > 0 && (
            <div className="mt-3 flex items-center gap-2 text-sm text-muted-foreground">
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>Uploading {uploadingMedia} {uploadingMedia === 1 ? 'file' : 'files'}…</span>
            </div>
          )}
          {selectedImages.length > 0 && (
            <div className="mt-3 grid grid-cols-2 gap-2">
              {selectedImages.map((image, index) => (
                <div key={index} className="relative">
                  <img src={image} alt={`Upload ${index + 1}`} className="w-full h-32 object-cover rounded-lg border border-border" />
                  <button
                    onClick={() => setSelectedImages(selectedImages.filter((_, i) => i !== index))}
                    className="absolute top-2 right-2 w-6 h-6 bg-black/60 rounded-full flex items-center justify-center text-white hover:bg-black/80"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          )}
          {selectedVideos.length > 0 && (
            <div className="mt-3 space-y-2">
              {selectedVideos.map((video, index) => (
                <div key={index} className="relative">
                  <video src={video} controls className="w-full rounded-lg border border-border" />
                  <button
                    onClick={() => setSelectedVideos(selectedVideos.filter((_, i) => i !== index))}
                    className="absolute top-2 right-2 w-6 h-6 bg-black/60 rounded-full flex items-center justify-center text-white hover:bg-black/80 z-10"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          )}

          {/* ── Thread posts ── */}
          {threadPosts.map((post, index) => (
            <div key={post.id} className="flex gap-3 mt-4 pt-4 border-t border-border/50">
              <div className="flex-shrink-0 pt-1">
                <UserAvatar
                  name={user?.name || 'User'}
                  imageUrl={user?.avatar}
                  size="md"
                />
              </div>
              <div className="flex-1">
                <MentionInput
                  value={post.content}
                  onChange={(val) => handleThreadContentChange(index, val)}
                  placeholder={`Post ${index + 2} of thread...`}
                  autoFocus
                  className="min-h-[80px] border-none shadow-none text-lg p-0 focus-visible:ring-0 focus-visible:ring-offset-0 placeholder:text-muted-foreground"
                  style={{ fontSize: '18px', lineHeight: '26px' }}
                  minHeight={80}
                />
              </div>
              <button
                onClick={() => handleRemoveThreadPost(index)}
                className="p-1 text-muted-foreground hover:text-foreground flex-shrink-0 mt-1"
                aria-label={t('compose.remove_thread_post', 'Remove thread post')}
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          ))}

          {/* ── Reply Permission ── */}
          <div className="mt-4 pt-3 border-t border-border relative">
            <button
              onClick={() => setShowReplyDropdown(!showReplyDropdown)}
              className="flex items-center gap-2 text-primary hover:bg-primary/10 px-3 py-2 rounded-full transition-colors"
            >
              <Globe className="w-4 h-4" />
              <span className="text-sm font-medium">
                {replyPermission === 'everyone' && 'Everyone can reply'}
                {replyPermission === 'following' && 'People you follow'}
                {replyPermission === 'mentioned' && 'Only people you mention'}
                {replyPermission === 'verified' && 'Verified accounts only'}
              </span>
            </button>

            {showReplyDropdown && (
              <div className="absolute top-full left-0 mt-2 bg-card border border-border rounded-xl shadow-lg z-50 min-w-[250px]">
                {[
                  { value: 'everyone' as const, label: 'Everyone', desc: 'Anyone can reply' },
                  { value: 'following' as const, label: 'People you follow', desc: 'Only people you follow' },
                  { value: 'mentioned' as const, label: 'Only people you mention', desc: 'Only mentioned users' },
                  { value: 'verified' as const, label: 'Verified accounts only', desc: 'Only verified users' },
                ].map((opt, idx, arr) => (
                  <button
                    key={opt.value}
                    onClick={() => { setReplyPermission(opt.value); setShowReplyDropdown(false); }}
                    className={`w-full text-left px-4 py-3 hover:bg-accent transition-colors flex items-center gap-3 ${idx < arr.length - 1 ? 'border-b border-border' : 'rounded-b-xl'} ${idx === 0 ? 'rounded-t-xl' : ''}`}
                  >
                    <Globe className="w-5 h-5 text-primary" />
                    <div>
                      <div className="font-medium">{opt.label}</div>
                      <div className="text-xs text-muted-foreground">{opt.desc}</div>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* ── Media Toolbar ── */}
          <div className="mt-4 pt-3 border-t border-border">
            <div className="flex items-center gap-1 overflow-x-auto">
              {/* Image/Video */}
              <button
                onClick={() => fileInputRef.current?.click()}
                className="p-2 text-primary hover:bg-primary/10 rounded-full transition-colors flex-shrink-0"
                title={t('compose.add_photo_video', 'Add photo or video')}
              >
                <Image className="w-5 h-5" />
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*,video/*"
                multiple
                className="hidden"
                onChange={(e) => {
                  void handleMediaFiles(e.target.files);
                  e.target.value = '';
                }}
              />

              {/* Poll */}
              <button
                onClick={() => setShowPoll(!showPoll)}
                className={`p-2 rounded-full transition-colors flex-shrink-0 ${showPoll ? 'text-primary bg-primary/10' : 'text-primary hover:bg-primary/10'}`}
                title={t('compose.add_poll', 'Add poll')}
              >
                <BarChart3 className="w-5 h-5" />
              </button>

              {/* Thread / Add another post */}
              <button
                onClick={handleAddThreadPost}
                disabled={threadPosts.length >= 9}
                className={`p-2 rounded-full transition-colors flex-shrink-0 ${threadPosts.length >= 9 ? 'text-muted-foreground opacity-50 cursor-not-allowed' : 'text-primary hover:bg-primary/10'}`}
                title={threadPosts.length >= 9 ? 'Maximum 10 posts per thread' : 'Add to thread'}
              >
                <Plus className="w-5 h-5" />
              </button>

              {/* Code snippet */}
              <button
                onClick={() => setShowCodeEditor(true)}
                className="p-2 rounded-full transition-colors flex-shrink-0 text-primary hover:bg-primary/10"
                title={t('compose.code_snippet', 'Add code snippet')}
                style={{ fontSize: 13, fontFamily: 'monospace', fontWeight: 700 }}
              >
                &lt;/&gt;
              </button>

              {/* Schedule */}
              <div className="relative flex-shrink-0">
                <button
                  onClick={() => setShowSchedulePicker(!showSchedulePicker)}
                  className={`p-2 rounded-full transition-colors ${schedule ? 'text-primary bg-primary/10' : 'text-primary hover:bg-primary/10'}`}
                  title={t('compose.schedule_post', 'Schedule post')}
                >
                  <Calendar className="w-5 h-5" />
                </button>
                {showSchedulePicker && (
                  <div className="fixed inset-0 bg-black/50 z-[9999] flex items-center justify-center p-4">
                    <div className="bg-card rounded-xl shadow-xl max-w-sm w-full">
                      <SchedulePostPicker
                        initial={schedule}
                        onSchedule={(selection) => { setSchedule(selection); setShowSchedulePicker(false); }}
                        onClose={() => setShowSchedulePicker(false)}
                      />
                    </div>
                  </div>
                )}
              </div>

              {/* Location */}
              <div className="relative flex-shrink-0">
                <button
                  onClick={() => setShowLocationPicker(!showLocationPicker)}
                  className={`p-2 rounded-full transition-colors ${location ? 'text-primary bg-primary/10' : 'text-primary hover:bg-primary/10'}`}
                  title={t('compose.add_location', 'Add location')}
                >
                  <MapPin className="w-5 h-5" />
                </button>
                {showLocationPicker && (
                  <div className="fixed inset-0 bg-black/50 z-[9999] flex items-center justify-center p-4">
                    <div className="bg-card rounded-xl shadow-xl max-w-sm w-full">
                      <LocationPicker
                        onSelectLocation={(loc) => { setLocation(loc); setShowLocationPicker(false); }}
                        onClose={() => setShowLocationPicker(false)}
                      />
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Scheduled / Location labels */}
            {(schedule || location) && (
              <div className="mt-3 space-y-1">
                {schedule && (
                  <div className="flex items-center gap-2 text-sm text-primary">
                    <Calendar className="w-3.5 h-3.5" />
                    <span>Scheduled: {formatScheduleLabel(schedule.epochMs, schedule.timeZone)}</span>
                    <button onClick={() => setSchedule(null)} className="ml-auto" aria-label={t('compose.remove_schedule', 'Remove schedule')}><X className="w-3.5 h-3.5" /></button>
                  </div>
                )}
                {location && (
                  <div className="flex items-center gap-2 text-sm text-primary">
                    <MapPin className="w-3.5 h-3.5" />
                    <span>{location}</span>
                    <button onClick={() => setLocation(null)} className="ml-auto"><X className="w-3.5 h-3.5" /></button>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Code snippet previews */}
          {codeSnippets.length > 0 && (
            <div style={{ marginTop: 10 }}>
              {codeSnippets.map((snippet, i) => (
                <CodeSnippetPreview
                  key={snippet.id}
                  snippet={snippet}
                  onRemove={() => setCodeSnippets(codeSnippets.filter((_, idx) => idx !== i))}
                />
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Code Editor Modal */}
      {showCodeEditor && (
        <CodeEditorModal
          onSubmit={(snippet) => {
            setCodeSnippets(prev => [...prev, snippet]);
            setShowCodeEditor(false);
          }}
          onClose={() => setShowCodeEditor(false)}
        />
      )}
    </div>
  );
}