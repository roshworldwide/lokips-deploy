import React, { useRef, useState } from 'react';
import { Image as ImageIcon, Smile, X, Loader2, Plus } from 'lucide-react';
import { CodeEditorModal, CodeSnippetPreview } from '@/components/CodeSnippet';
import { EmojiPicker } from '@/components/EmojiPicker';
import { VideoPlayer } from '@/components/VideoPlayer';
import type { ComposerMediaState } from './useComposerMedia';

export function ComposerAttachments({ media }: { media: ComposerMediaState }) {
  return (
    <>
      {media.images.length > 0 && (
        <div className="mt-3 grid grid-cols-2 gap-2">
          {media.images.map((image, index) => (
            <div key={`${image}-${index}`} className="relative">
              <img
                src={image}
                alt={`Attachment ${index + 1}`}
                className="w-full h-32 object-cover rounded-lg border border-border"
              />
              <button
                type="button"
                onClick={() => media.removeImage(index)}
                aria-label="Remove image"
                className="absolute top-2 right-2 w-6 h-6 bg-black/60 rounded-full flex items-center justify-center text-white hover:bg-black/80"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          ))}
        </div>
      )}

      {media.videos.length > 0 && (
        <div className="mt-3 space-y-2">
          {media.videos.map((video, index) => (
            <div key={`${video}-${index}`} className="relative">
              <VideoPlayer src={video} className="w-full h-64" autoPlay={false} />
              <button
                type="button"
                onClick={() => media.removeVideo(index)}
                aria-label="Remove video"
                className="absolute top-2 right-2 w-6 h-6 bg-black/60 rounded-full flex items-center justify-center text-white hover:bg-black/80 z-10"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          ))}
        </div>
      )}

      {media.uploading > 0 && (
        <div className="mt-3 flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="w-4 h-4 animate-spin" />
          <span>
            Uploading {media.uploading} {media.uploading === 1 ? 'file' : 'files'}…
          </span>
        </div>
      )}

      {media.codeSnippets.length > 0 && (
        <div style={{ marginTop: 10, marginBottom: 4 }}>
          {media.codeSnippets.map((snippet, i) => (
            <CodeSnippetPreview
              key={snippet.id}
              snippet={snippet}
              onRemove={() => media.removeCodeSnippet(i)}
            />
          ))}
        </div>
      )}
    </>
  );
}

interface ComposerToolbarProps {
  media: ComposerMediaState;
  onEmoji: (emoji: string) => void;
  onAddToThread?: () => void;
  addToThreadDisabled?: boolean;
  addToThreadTitle?: string;
  children?: React.ReactNode;
  className?: string;
}

export function ComposerToolbar({
  media,
  onEmoji,
  onAddToThread,
  addToThreadDisabled = false,
  addToThreadTitle,
  children,
  className = '',
}: ComposerToolbarProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [showCodeEditor, setShowCodeEditor] = useState(false);

  return (
    <div className={`flex items-center gap-2 overflow-x-auto mobile-action-icons ${className}`}>
      <button
        type="button"
        onClick={() => fileInputRef.current?.click()}
        className="p-2 hover:bg-primary/10 rounded-full transition-colors text-primary"
        title="Add photos or videos"
        aria-label="Add photos or videos"
      >
        <ImageIcon className="w-5 h-5" />
      </button>
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*,video/*"
        multiple
        onChange={(e) => {
          void media.handleFiles(e.target.files);
          e.target.value = '';
        }}
        className="hidden"
      />

      <button
        type="button"
        onClick={() => setShowEmojiPicker(true)}
        className="p-2 hover:bg-primary/10 rounded-full transition-colors text-primary"
        title="Add emoji"
        aria-label="Add emoji"
      >
        <Smile className="w-5 h-5" />
      </button>

      <button
        type="button"
        onClick={() => setShowCodeEditor(true)}
        className="p-2 hover:bg-primary/10 rounded-full transition-colors text-primary"
        title="Add code snippet"
        aria-label="Add code snippet"
        style={{ fontSize: 14, fontFamily: 'monospace', fontWeight: 700 }}
      >
        &lt;/&gt;
      </button>

      {onAddToThread && (
        <button
          type="button"
          onClick={onAddToThread}
          disabled={addToThreadDisabled}
          className={`p-2 hover:bg-primary/10 rounded-full transition-colors ${
            addToThreadDisabled ? 'text-muted-foreground cursor-not-allowed opacity-50' : 'text-primary'
          }`}
          title={addToThreadTitle ?? 'Add to thread'}
          aria-label="Add to thread"
        >
          <Plus className="w-5 h-5" />
        </button>
      )}

      {children}

      {showCodeEditor && (
        <CodeEditorModal
          onSubmit={(snippet) => {
            media.addCodeSnippet(snippet);
            setShowCodeEditor(false);
          }}
          onClose={() => setShowCodeEditor(false)}
        />
      )}

      <EmojiPicker
        isOpen={showEmojiPicker}
        onClose={() => setShowEmojiPicker(false)}
        onEmojiSelect={onEmoji}
      />
    </div>
  );
}
