import React, { useMemo } from 'react';
import { CodeSnippetBlock } from '@/components/CodeSnippet';
import { parseReplyContent } from '@/lib/composer/attachments';
import { cn } from '@/lib/utils';

/**
 * Renders a reply's stored `content`, splitting out the attachments that
 * `buildReplyContent` folded in (see lib/composer/attachments.ts): fenced code
 * blocks become real snippet blocks and bare media URLs become images/videos.
 *
 * Plain-text replies (the overwhelming majority, and everything written before
 * this existed) fall through unchanged.
 */
export function ReplyBody({ content, className }: { content: string; className?: string }) {
  const parsed = useMemo(() => parseReplyContent(content), [content]);

  return (
    <div className={cn('space-y-2', className)}>
      {parsed.text && <div className="whitespace-pre-wrap break-words">{parsed.text}</div>}

      {parsed.codeSnippets.map((snippet, i) => (
        <CodeSnippetBlock
          key={`code-${i}`}
          snippet={{
            id: `reply-code-${i}`,
            code: snippet.code,
            language: snippet.language,
            fileName: null,
            lineCount: snippet.code.split('\n').length,
          }}
        />
      ))}

      {parsed.images.length > 0 && (
        <div className={cn('grid gap-2 rounded-xl overflow-hidden', parsed.images.length > 1 && 'grid-cols-2')}>
          {parsed.images.map((src, i) => (
            <img
              key={`img-${i}`}
              src={src}
              alt=""
              // Contain, per the media spec — reply media is not cropped to
              // the height cap.
              className="w-full max-h-[320px] object-contain rounded-xl border border-border/50"
              loading="lazy"
            />
          ))}
        </div>
      )}

      {parsed.videos.map((src, i) => (
        <video
          key={`vid-${i}`}
          src={src}
          controls
          preload="metadata"
          playsInline
          className="w-full rounded-xl border border-border/50 max-h-[360px] bg-black"
        />
      ))}
    </div>
  );
}
