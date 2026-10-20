import React, { useState, useRef, useEffect } from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import { CodeEditorModal, CodeSnippetPreview, CodeSnippetData } from './CodeSnippet';
import { MentionInput } from './MentionInput';
import { motion } from 'framer-motion';
import { X, Image, FileImage, BarChart3, Smile, Calendar, MapPin, Globe, Users, UserPlus, ChevronDown } from 'lucide-react';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/hooks/useAuth';
import { usePostDistribution } from '@/contexts/PostDistributionContext';

interface PostCreationModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export function PostCreationModal({ isOpen, onClose }: PostCreationModalProps) {
  const { t } = useLanguage();
  const { user } = useAuth();
  const { addPost } = usePostDistribution();
  const [content, setContent] = useState('');
  const [selectedImage, setSelectedImage] = useState<string | null>(null);
  const [mediaType, setMediaType] = useState<'image' | 'video' | null>(null);
  const [whoCanReply, setWhoCanReply] = useState<string>('everyone');
  const [codeSnippets, setCodeSnippets] = useState<CodeSnippetData[]>([]);
  const [showCodeEditor, setShowCodeEditor] = useState(false);
  
  const fileInputRef = useRef<HTMLInputElement>(null);
  
  const characterLimit = 280;
  const remainingChars = characterLimit - content.length;
  const isOverLimit = remainingChars < 0;
  const isNearLimit = remainingChars <= 20 && remainingChars >= 0;

  // Prevent body scroll when modal is open
  useEffect(() => {
    if (isOpen) {
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = 'unset';
    }
    
    return () => {
      document.body.style.overflow = 'unset';
    };
  }, [isOpen]);
  const handleImageUpload = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (file) {
      // Detect if it's a video or image
      const isVideo = file.type.startsWith('video/');
      setMediaType(isVideo ? 'video' : 'image');
      
      const reader = new FileReader();
      reader.onload = (e) => {
        setSelectedImage(e.target?.result as string);
      };
      reader.readAsDataURL(file);
    }
  };

  const handlePost = () => {
    if ((content.trim() || codeSnippets.length > 0) && !isOverLimit && user) {
      // Build the new post object
      const newPost = {
        id: `p-new-${Date.now()}`,
        userId: user.id,
        authorId: user.id,
        authorName: user.name,
        authorHandle: user.username,
        authorAvatar: user.avatar || null,
        content: content.trim(),
        images: selectedImage && mediaType === 'image' ? [selectedImage] : [],
        videos: selectedImage && mediaType === 'video' ? [selectedImage] : [],
        media: selectedImage ? [selectedImage] : null,
        mediaType: mediaType || undefined,
        codeSnippets: codeSnippets.length > 0 ? codeSnippets : undefined,
        likes: 0,
        reposts: 0,
        comments: 0,
        shares: 0,
        likedBy: [] as string[],
        repostedBy: [] as string[],
        timestamp: new Date().toISOString(),
        hashtags: content.match(/#\w+/g) || [] as string[],
        isLiked: false,
        isReposted: false,
        whoCanReply: whoCanReply,
        impressions: 0
      };

      console.log('📤 Submitting post via PostCreationModal:', newPost.id);

      // ✅ Use addPost from PostDistributionContext so the Social feed updates immediately
      addPost(newPost);

      // Dispatch event so Social feed and TrendingTopics re-render
      window.dispatchEvent(new CustomEvent('lokips-post-created'));
      window.dispatchEvent(new CustomEvent('lokips-posts-changed'));

      // Reset form and close
      setContent('');
      setSelectedImage(null);
      setMediaType(null);
      setWhoCanReply('everyone');
      setCodeSnippets([]);
      onClose();
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
      handlePost();
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-black/50 backdrop-blur-sm pt-4 lg:pt-12">
      <motion.div
        initial={{ opacity: 0, scale: 0.95 }}
        animate={{ opacity: 1, scale: 1 }}
        exit={{ opacity: 0, scale: 0.95 }}
        className="bg-background border border-border rounded-2xl w-full max-w-2xl mx-2 lg:mx-4 shadow-2xl max-h-[90vh] lg:max-h-none overflow-hidden"
      >
        {/* Header */}
        <div className="flex items-center justify-between p-4 border-b border-border">
          <button
            onClick={onClose}
            className="p-2 hover:bg-accent rounded-full transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
          <span className="text-sm text-muted-foreground">{t('compose.drafts', 'Drafts')}</span>
        </div>

        {/* Content */}
        <div className="p-4 lg:p-6 overflow-y-auto max-h-[calc(90vh-120px)] lg:max-h-none">
          <div className="flex gap-4">
            {/* User Avatar */}
            <div className="w-12 h-12 rounded-full bg-primary flex items-center justify-center text-primary-foreground font-bold text-lg flex-shrink-0">
              {user?.name?.charAt(0) || 'U'}
            </div>
            
            <div className="flex-1 space-y-4">
              {/* Text Area */}
              <div className="relative">
                <MentionInput
                  value={content}
                  onChange={setContent}
                  placeholder={t('compose.whats_going_on', "What's Going on?")}
                  className="min-h-[120px] border-none p-0 text-xl placeholder:text-muted-foreground focus-visible:ring-0 bg-transparent"
                  style={{ caretColor: '#3b82f6', outline: 'none', fontSize: '20px', lineHeight: '1.5' }}
                  minHeight={120}
                  autoFocus
                />
              </div>
              
              {/* Who Can Reply */}
              <div className="flex items-center gap-2 p-3 bg-muted/30 rounded-lg border border-border">
                <Globe className="w-4 h-4 text-primary" />
                <span className="text-sm font-medium">{t('compose.who_can_reply', 'Who can reply:')}</span>
                <Select value={whoCanReply} onValueChange={setWhoCanReply}>
                  <SelectTrigger className="w-auto border-none bg-transparent h-auto p-0 focus:ring-0 font-semibold text-primary">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="everyone">
                      <div className="flex items-center gap-2">
                        <Globe className="w-4 h-4" />
                        <span>{t('compose.everyone', 'Everyone')}</span>
                      </div>
                    </SelectItem>
                    <SelectItem value="followers">
                      <div className="flex items-center gap-2">
                        <Users className="w-4 h-4" />
                        <span>{t('compose.people_you_follow', 'People you follow')}</span>
                      </div>
                    </SelectItem>
                    <SelectItem value="mentioned">
                      <div className="flex items-center gap-2">
                        <UserPlus className="w-4 h-4" />
                        <span>{t('compose.only_mentioned', 'Only people you mention')}</span>
                      </div>
                    </SelectItem>
                  </SelectContent>
                </Select>
              </div>

              {/* Selected Image Preview */}
              {selectedImage && (
                <div className="relative rounded-xl overflow-hidden border border-border">
                  <img 
                    src={selectedImage} 
                    alt="Selected" 
                    // Contain: the composer must show what will actually be
                    // posted. Cropping the preview here while the post itself
                    // renders uncropped is how you ship a surprise.
                    className="w-full max-h-64 bg-black object-contain"
                  />
                  <button
                    onClick={() => { setSelectedImage(null); setMediaType(null); }}
                    className="absolute top-2 right-2 p-1 bg-black/50 rounded-full text-white hover:bg-black/70 transition-colors"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              )}

              {/* Bottom Section */}
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pt-4 border-t border-border">
                {/* Media Options */}
                <div className="flex items-center gap-1 overflow-x-auto scrollbar-hide">
                  {/* Photo Upload */}
                  <button
                    onClick={() => fileInputRef.current?.click()}
                    className="p-2 hover:bg-primary/10 rounded-full transition-colors text-primary flex-shrink-0"
                    title={t('compose.photo', 'Photo')}
                  >
                    <Image className="w-5 h-5" />
                  </button>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*,video/*"
                    onChange={handleImageUpload}
                    className="hidden"
                  />

                  {/* GIF */}
                  <button
                    className="p-2 hover:bg-primary/10 rounded-full transition-colors text-primary flex-shrink-0"
                    title={t('compose.gif', 'GIF')}
                  >
                    <FileImage className="w-5 h-5" />
                  </button>

                  {/* Poll */}
                  <button
                    className="p-2 hover:bg-primary/10 rounded-full transition-colors text-primary flex-shrink-0"
                    title={t('compose.poll', 'Poll')}
                  >
                    <BarChart3 className="w-5 h-5" />
                  </button>

                  {/* Emoji */}
                  <button
                    className="p-2 hover:bg-primary/10 rounded-full transition-colors text-primary flex-shrink-0"
                    title={t('compose.emoji', 'Emoji')}
                  >
                    <Smile className="w-5 h-5" />
                  </button>

                  {/* Schedule */}
                  <button
                    className="p-2 hover:bg-primary/10 rounded-full transition-colors text-primary flex-shrink-0"
                    title={t('compose.schedule', 'Schedule')}
                  >
                    <Calendar className="w-5 h-5" />
                  </button>

                  {/* Location */}
                  <button
                    className="p-2 hover:bg-primary/10 rounded-full transition-colors text-primary flex-shrink-0"
                    title={t('compose.location', 'Location')}
                  >
                    <MapPin className="w-5 h-5" />
                  </button>

                  {/* Code snippet */}
                  <button
                    onClick={() => setShowCodeEditor(true)}
                    className="p-2 hover:bg-primary/10 rounded-full transition-colors text-primary flex-shrink-0"
                    title={t('compose.code_snippet', 'Add code snippet')}
                    style={{ fontSize: 13, fontFamily: 'monospace', fontWeight: 700 }}
                  >
                    &lt;/&gt;
                  </button>
                </div>

                {/* Character Count and Post Button */}
                <div className="flex items-center gap-2 sm:gap-4 flex-shrink-0">
                  <div className="flex flex-col items-end">
                    <span className={`text-sm font-medium ${
                      isOverLimit ? 'text-red-500' : 
                      isNearLimit ? 'text-yellow-500' : 
                      'text-muted-foreground'
                    }`}>
                      {remainingChars}
                    </span>
                    {isOverLimit && (
                      <span className="text-xs text-red-500 mt-1 whitespace-nowrap">
                        Limit exceeded
                      </span>
                    )}
                  </div>
                  
                  <Button
                    onClick={handlePost}
                    disabled={(!content.trim() && codeSnippets.length === 0) || isOverLimit}
                    className="px-4 sm:px-6 rounded-full font-bold text-sm sm:text-base"
                  >
                    Post
                  </Button>
                </div>
              </div>

              {/* Code snippet previews */}
              {codeSnippets.length > 0 && (
                <div style={{ marginTop: 8 }}>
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
        </div>
      </motion.div>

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