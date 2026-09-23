import React, { useState, useRef, useEffect } from 'react';
import { X, Image as ImageIcon, Video, BarChart3, Smile, MapPin } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';

interface ClubPostComposerProps {
  clubId: string;
  clubName: string;
  onClose: () => void;
  onPost: (postData: {
    content: string;
    images: string[];
    videos: string[];
    poll: string[] | null;
    location: string | null;
  }) => void;
}

export function ClubPostComposer({ clubId, clubName, onClose, onPost }: ClubPostComposerProps) {
  const { user } = useAuth();
  const [content, setContent] = useState('');
  const [selectedImages, setSelectedImages] = useState<string[]>([]);
  const [selectedVideos, setSelectedVideos] = useState<string[]>([]);
  const [showPoll, setShowPoll] = useState(false);
  const [pollOptions, setPollOptions] = useState(['', '']);
  const [location, setLocation] = useState<string>('');
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [showLocationPicker, setShowLocationPicker] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const videoInputRef = useRef<HTMLInputElement>(null);
  
  const characterLimit = 280;
  const remainingChars = characterLimit - content.length;
  const isOverLimit = remainingChars < 0;
  const isNearLimit = remainingChars <= 20 && remainingChars >= 0;

  // ✅ FIX 2B: Add Escape key handler to close composer
  useEffect(() => {
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        handleClose();
      }
    };

    document.addEventListener('keydown', handleEscape);
    return () => document.removeEventListener('keydown', handleEscape);
  }, [content]); // Include content in deps for confirmation check
  const handleImageUpload = (event: React.ChangeEvent<HTMLInputElement>) => {
    const files = event.target.files;
    if (files) {
      const newImages: string[] = [];
      Array.from(files).forEach(file => {
        const reader = new FileReader();
        reader.onloadend = () => {
          newImages.push(reader.result as string);
          if (newImages.length === files.length) {
            setSelectedImages(prev => [...prev, ...newImages].slice(0, 4));
          }
        };
        reader.readAsDataURL(file);
      });
    }
  };

  const handleVideoUpload = (event: React.ChangeEvent<HTMLInputElement>) => {
    const files = event.target.files;
    if (files && files[0]) {
      const reader = new FileReader();
      reader.onloadend = () => {
        setSelectedVideos([reader.result as string]);
      };
      reader.readAsDataURL(files[0]);
    }
  };

  const handleSubmit = () => {
    if (content.trim() && !isOverLimit) {
      onPost({
        content,
        images: selectedImages,
        videos: selectedVideos,
        poll: showPoll ? pollOptions.filter(opt => opt.trim()) : null,
        location: location || null
      });
      handleClose();
    }
  };

  const handleClose = () => {
    if (content.trim()) {
      if (confirm('Discard post?')) {
        onClose();
      }
    } else {
      onClose();
    }
  };

  const removeImage = (index: number) => {
    setSelectedImages(prev => prev.filter((_, i) => i !== index));
  };

  const removeVideo = () => {
    setSelectedVideos([]);
  };

  return (
    <>
      {/* Overlay - Click to close */}
      <div 
        className="fixed inset-0 bg-black/60 z-[3000] flex items-center justify-center p-4"
        onClick={(e) => {
          // ✅ FIX 2B: Only close if clicking the overlay itself, not the modal content
          if (e.target === e.currentTarget) {
            handleClose();
          }
        }}
      >
        {/* Modal */}
        <div 
          className="bg-card rounded-2xl w-full max-w-[560px] max-h-[80vh] overflow-y-auto shadow-2xl border border-border"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Header */}
          <div className="flex items-center justify-between p-4 border-b border-border sticky top-0 bg-card z-10">
            {/* ✅ FIX 2B: Close button with proper event handling */}
            <button
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                handleClose();
              }}
              className="p-2 hover:bg-accent rounded-full transition-colors"
              type="button"
            >
              <X className="h-5 w-5" />
            </button>
            
            <h2 className="text-base font-semibold">
              Post in {clubName}
            </h2>
            
            <button
              onClick={handleSubmit}
              disabled={!content.trim() || isOverLimit}
              className="px-5 py-2 bg-primary text-primary-foreground rounded-full text-sm font-bold hover:opacity-90 transition-opacity disabled:opacity-50 disabled:cursor-not-allowed"
            >
              Post
            </button>
          </div>

          {/* Body */}
          <div className="p-4">
            <div className="flex gap-3">
              {/* Avatar */}
              <div className="flex-shrink-0">
                <img
                  src={user?.avatar || 'https://api.dicebear.com/7.x/avataaars/svg?seed=default'}
                  alt={user?.name || 'User'}
                  className="w-10 h-10 rounded-full object-cover"
                />
              </div>

              {/* Content */}
              <div className="flex-1">
                <textarea
                  value={content}
                  onChange={(e) => setContent(e.target.value)}
                  placeholder="What's on your mind?"
                  className="w-full bg-transparent border-none outline-none text-foreground text-base resize-none min-h-[120px] placeholder:text-muted-foreground"
                  autoFocus
                />

                {/* Image Previews */}
                {selectedImages.length > 0 && (
                  <div className="mt-3 grid grid-cols-2 gap-2">
                    {selectedImages.map((img, index) => (
                      <div key={index} className="relative group">
                        <img
                          src={img}
                          alt={`Upload ${index + 1}`}
                          className="w-full h-32 object-cover rounded-lg"
                        />
                        <button
                          onClick={() => removeImage(index)}
                          className="absolute top-2 right-2 p-1 bg-black/70 rounded-full opacity-0 group-hover:opacity-100 transition-opacity"
                        >
                          <X className="h-4 w-4 text-white" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                {/* Video Preview */}
                {selectedVideos.length > 0 && (
                  <div className="mt-3 relative group">
                    <video
                      src={selectedVideos[0]}
                      className="w-full h-48 object-cover rounded-lg"
                      controls
                    />
                    <button
                      onClick={removeVideo}
                      className="absolute top-2 right-2 p-1 bg-black/70 rounded-full opacity-0 group-hover:opacity-100 transition-opacity"
                    >
                      <X className="h-4 w-4 text-white" />
                    </button>
                  </div>
                )}

                {/* Poll */}
                {showPoll && (
                  <div className="mt-3 space-y-2">
                    {pollOptions.map((option, index) => (
                      <input
                        key={index}
                        type="text"
                        value={option}
                        onChange={(e) => {
                          const newOptions = [...pollOptions];
                          newOptions[index] = e.target.value;
                          setPollOptions(newOptions);
                        }}
                        placeholder={`Option ${index + 1}`}
                        className="w-full px-3 py-2 bg-muted rounded-lg border border-border outline-none focus:border-primary"
                      />
                    ))}
                    {pollOptions.length < 4 && (
                      <button
                        onClick={() => setPollOptions([...pollOptions, ''])}
                        className="text-sm text-primary hover:underline"
                      >
                        + Add option
                      </button>
                    )}
                  </div>
                )}

                {/* Location */}
                {location && (
                  <div className="mt-3 flex items-center gap-2 text-sm text-muted-foreground">
                    <MapPin className="h-4 w-4" />
                    <span>{location}</span>
                    <button
                      onClick={() => setLocation('')}
                      className="ml-auto text-destructive hover:underline"
                    >
                      Remove
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Toolbar */}
          <div className="flex items-center gap-2 px-4 py-3 border-t border-border">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              multiple
              onChange={handleImageUpload}
              className="hidden"
            />
            <button
              onClick={() => fileInputRef.current?.click()}
              disabled={selectedVideos.length > 0}
              className="p-2 text-primary hover:bg-primary/10 rounded-full transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
              title="Add images"
            >
              <ImageIcon className="h-5 w-5" />
            </button>

            <input
              ref={videoInputRef}
              type="file"
              accept="video/*"
              onChange={handleVideoUpload}
              className="hidden"
            />
            <button
              onClick={() => videoInputRef.current?.click()}
              disabled={selectedImages.length > 0 || selectedVideos.length > 0}
              className="p-2 text-primary hover:bg-primary/10 rounded-full transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
              title="Add video"
            >
              <Video className="h-5 w-5" />
            </button>

            <button
              onClick={() => setShowPoll(!showPoll)}
              disabled={selectedImages.length > 0 || selectedVideos.length > 0}
              className="p-2 text-primary hover:bg-primary/10 rounded-full transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
              title="Create poll"
            >
              <BarChart3 className="h-5 w-5" />
            </button>

            <button
              onClick={() => setShowEmojiPicker(!showEmojiPicker)}
              className="p-2 text-primary hover:bg-primary/10 rounded-full transition-colors"
              title="Add emoji"
            >
              <Smile className="h-5 w-5" />
            </button>

            <button
              onClick={() => {
                const loc = prompt('Enter location:');
                if (loc) setLocation(loc);
              }}
              className="p-2 text-primary hover:bg-primary/10 rounded-full transition-colors"
              title="Add location"
            >
              <MapPin className="h-5 w-5" />
            </button>

            <div className="ml-auto">
              <span className={`text-sm ${isOverLimit ? 'text-destructive' : isNearLimit ? 'text-yellow-500' : 'text-muted-foreground'}`}>
                {remainingChars}
              </span>
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
