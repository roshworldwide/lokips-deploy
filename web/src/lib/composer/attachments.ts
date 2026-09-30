import type { CodeSnippetData } from '@/components/CodeSnippet';

/**
 * Replies carry the same kinds of attachment a post does (images, video, code
 * snippets) but the reply endpoint only accepts `{ content, parentReplyId,
 * mentionedUsers }` — its zod schema is `.strict()`, so any extra field is a
 * 400 (backend/src/routes/replies.routes.ts).
 *
 * So attachments travel inside `content`, in a form that is both machine-
 * parseable here and readable as plain text on any client that doesn't know
 * about it (the mobile apps, notification previews, search results):
 *
 *   - code snippets  → markdown fenced blocks  ```lang\n…\n```
 *   - images/videos  → the hosted URL on a line of its own
 *
 * Media is always a hosted URL returned by POST /uploads — never a base64 data
 * URL, which is what blew past the request-size limit for posts.
 */

const MEDIA_EXTENSIONS = /\.(png|jpe?g|gif|webp|avif|bmp|svg|mp4|webm|ogg|mov|m4v)(\?[^\s]*)?$/i;
const VIDEO_EXTENSIONS = /\.(mp4|webm|ogg|mov|m4v)(\?[^\s]*)?$/i;

export interface ComposerAttachmentInput {
  images?: string[];
  videos?: string[];
  codeSnippets?: CodeSnippetData[];
}

export interface ParsedReplyContent {
  /** The human-written prose, with attachment markup removed. */
  text: string;
  images: string[];
  videos: string[];
  codeSnippets: Array<{ language: string; code: string }>;
}

export function isVideoUrl(url: string): boolean {
  return VIDEO_EXTENSIONS.test(url) || url.startsWith('data:video/') || /\/video\//i.test(url);
}

function isMediaUrl(candidate: string): boolean {
  if (!/^(https?:\/\/|\/)/i.test(candidate)) return false;
  if (/\s/.test(candidate)) return false;
  return MEDIA_EXTENSIONS.test(candidate);
}

/**
 * Builds the `content` string sent to POST /posts/:id/replies.
 * Returns the text unchanged when there is nothing to attach.
 */
export function buildReplyContent(text: string, attachments: ComposerAttachmentInput = {}): string {
  const parts: string[] = [];
  const prose = text.trim();
  if (prose) parts.push(prose);

  for (const snippet of attachments.codeSnippets ?? []) {
    const lang = (snippet.language || '').trim();
    const code = (snippet.code ?? '').replace(/\n+$/, '');
    // If the code itself contains a fence, widen ours so it still closes in the
    // right place (standard markdown behaviour).
    const longest = Math.max(0, ...[...code.matchAll(/`{3,}/g)].map((m) => m[0].length));
    const fence = '`'.repeat(Math.max(3, longest + 1));
    parts.push(`${fence}${lang}\n${code}\n${fence}`);
  }

  const media = [...(attachments.images ?? []), ...(attachments.videos ?? [])].filter(Boolean);
  for (const url of media) parts.push(url);

  return parts.join('\n\n');
}

/** Inverse of `buildReplyContent` — used when rendering a reply. */
export function parseReplyContent(content: string): ParsedReplyContent {
  const images: string[] = [];
  const videos: string[] = [];
  const codeSnippets: Array<{ language: string; code: string }> = [];

  // Pull fenced code blocks out first so URLs inside them aren't treated as
  // media. Blank runs left behind are collapsed at the end.
  const withoutCode = content.replace(
    /(`{3,})([\w+#.-]*)\n?([\s\S]*?)\1/g,
    (_m, _fence: string, lang: string, code: string) => {
      codeSnippets.push({ language: (lang || 'text').trim(), code: code.replace(/\n$/, '') });
      return '\n';
    },
  );

  const keptLines: string[] = [];
  for (const line of withoutCode.split('\n')) {
    const trimmed = line.trim();
    if (isMediaUrl(trimmed)) {
      if (isVideoUrl(trimmed)) videos.push(trimmed);
      else images.push(trimmed);
      continue;
    }
    keptLines.push(line);
  }

  const text = keptLines.join('\n').replace(/\n{3,}/g, '\n\n').trim();

  return { text, images, videos, codeSnippets };
}

/** True when a reply carries anything beyond plain prose. */
export function hasAttachments(parsed: ParsedReplyContent): boolean {
  return parsed.images.length > 0 || parsed.videos.length > 0 || parsed.codeSnippets.length > 0;
}
