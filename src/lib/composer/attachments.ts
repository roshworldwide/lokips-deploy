import type { CodeSnippetData } from '@/components/CodeSnippet';

const MEDIA_EXTENSIONS = /\.(png|jpe?g|gif|webp|avif|bmp|svg|mp4|webm|ogg|mov|m4v)(\?[^\s]*)?$/i;
const VIDEO_EXTENSIONS = /\.(mp4|webm|ogg|mov|m4v)(\?[^\s]*)?$/i;

export interface ComposerAttachmentInput {
  images?: string[];
  videos?: string[];
  codeSnippets?: CodeSnippetData[];
}

export interface ParsedReplyContent {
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

export function buildReplyContent(text: string, attachments: ComposerAttachmentInput = {}): string {
  const parts: string[] = [];
  const prose = text.trim();
  if (prose) parts.push(prose);

  for (const snippet of attachments.codeSnippets ?? []) {
    const lang = (snippet.language || '').trim();
    const code = (snippet.code ?? '').replace(/\n+$/, '');
    const longest = Math.max(0, ...[...code.matchAll(/`{3,}/g)].map((m) => m[0].length));
    const fence = '`'.repeat(Math.max(3, longest + 1));
    parts.push(`${fence}${lang}\n${code}\n${fence}`);
  }

  const media = [...(attachments.images ?? []), ...(attachments.videos ?? [])].filter(Boolean);
  for (const url of media) parts.push(url);

  return parts.join('\n\n');
}

export function parseReplyContent(content: string): ParsedReplyContent {
  const images: string[] = [];
  const videos: string[] = [];
  const codeSnippets: Array<{ language: string; code: string }> = [];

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

export function hasAttachments(parsed: ParsedReplyContent): boolean {
  return parsed.images.length > 0 || parsed.videos.length > 0 || parsed.codeSnippets.length > 0;
}
