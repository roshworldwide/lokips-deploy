import { useCallback, useState } from 'react';
import { useToast } from '@/hooks/use-toast';
import { uploadFile } from '@/lib/api/users';
import type { CodeSnippetData } from '@/components/CodeSnippet';

/**
 * The media/code-snippet half of a composer, shared by the post composer
 * (InlinePostCreator) and every reply composer so the two can't drift.
 *
 * Files are uploaded to the multipart `/uploads` endpoint the moment they're
 * picked and only the returned hosted URL is kept — base64 data URLs are never
 * put in a JSON body (that's what blew past the request-size limit before).
 */

/** Rejected client-side before we even attempt an upload. */
export const MAX_MEDIA_BYTES = 50 * 1024 * 1024; // 50MB

export interface ComposerMediaState {
  images: string[];
  videos: string[];
  codeSnippets: CodeSnippetData[];
  /** Number of /uploads requests in flight — submit must be blocked while > 0. */
  uploading: number;
  hasAny: boolean;

  handleFiles: (files: FileList | File[] | null) => Promise<void>;
  removeImage: (index: number) => void;
  removeVideo: (index: number) => void;
  addCodeSnippet: (snippet: CodeSnippetData) => void;
  removeCodeSnippet: (index: number) => void;
  reset: () => void;
}

export function useComposerMedia(): ComposerMediaState {
  const { toast } = useToast();
  const [images, setImages] = useState<string[]>([]);
  const [videos, setVideos] = useState<string[]>([]);
  const [codeSnippets, setCodeSnippets] = useState<CodeSnippetData[]>([]);
  const [uploading, setUploading] = useState(0);

  const handleFiles = useCallback(
    async (files: FileList | File[] | null) => {
      if (!files) return;
      const list = Array.from(files as ArrayLike<File>);
      if (list.length === 0) return;

      for (const file of list) {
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

        setUploading((n) => n + 1);
        try {
          const url = await uploadFile(file);
          if (isVideo) setVideos((prev) => [...prev, url]);
          else setImages((prev) => [...prev, url]);
        } catch (err) {
          toast({
            title: 'Upload failed',
            description: err instanceof Error ? err.message : `Could not upload "${file.name}".`,
            variant: 'destructive',
          });
        } finally {
          setUploading((n) => n - 1);
        }
      }
    },
    [toast],
  );

  const removeImage = useCallback((index: number) => {
    setImages((prev) => prev.filter((_, i) => i !== index));
  }, []);

  const removeVideo = useCallback((index: number) => {
    setVideos((prev) => prev.filter((_, i) => i !== index));
  }, []);

  const addCodeSnippet = useCallback((snippet: CodeSnippetData) => {
    setCodeSnippets((prev) => [...prev, snippet]);
  }, []);

  const removeCodeSnippet = useCallback((index: number) => {
    setCodeSnippets((prev) => prev.filter((_, i) => i !== index));
  }, []);

  const reset = useCallback(() => {
    setImages([]);
    setVideos([]);
    setCodeSnippets([]);
    setUploading(0);
  }, []);

  return {
    images,
    videos,
    codeSnippets,
    uploading,
    hasAny: images.length > 0 || videos.length > 0 || codeSnippets.length > 0,
    handleFiles,
    removeImage,
    removeVideo,
    addCodeSnippet,
    removeCodeSnippet,
    reset,
  };
}
