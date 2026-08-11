import { describe, it, expect } from 'vitest';
import { buildReplyContent, parseReplyContent } from '@/lib/composer/attachments';
import type { CodeSnippetData } from '@/components/CodeSnippet';

const snippet = (code: string, language = 'TypeScript'): CodeSnippetData => ({
  id: 's1',
  code,
  language,
  fileName: null,
  lineCount: code.split('\n').length,
});

describe('reply attachments', () => {
  it('leaves a plain-text reply untouched in both directions', () => {
    const content = buildReplyContent('just some words');
    expect(content).toBe('just some words');
    const parsed = parseReplyContent(content);
    expect(parsed.text).toBe('just some words');
    expect(parsed.images).toEqual([]);
    expect(parsed.videos).toEqual([]);
    expect(parsed.codeSnippets).toEqual([]);
  });

  it('round-trips images and video as hosted URLs (never base64)', () => {
    const content = buildReplyContent('look at this', {
      images: ['https://cdn.lokips.com/u/a.png'],
      videos: ['https://cdn.lokips.com/u/b.mp4'],
    });
    expect(content).not.toContain('data:');

    const parsed = parseReplyContent(content);
    expect(parsed.text).toBe('look at this');
    expect(parsed.images).toEqual(['https://cdn.lokips.com/u/a.png']);
    expect(parsed.videos).toEqual(['https://cdn.lokips.com/u/b.mp4']);
  });

  it('round-trips a code snippet', () => {
    const code = 'const a = 1;\nconsole.log(a);';
    const parsed = parseReplyContent(buildReplyContent('try this', { codeSnippets: [snippet(code)] }));
    expect(parsed.text).toBe('try this');
    expect(parsed.codeSnippets).toHaveLength(1);
    expect(parsed.codeSnippets[0].code).toBe(code);
    expect(parsed.codeSnippets[0].language).toBe('TypeScript');
  });

  it('does not mistake a URL inside a code block for media', () => {
    const code = 'fetch("https://cdn.lokips.com/u/a.png");';
    const parsed = parseReplyContent(buildReplyContent('', { codeSnippets: [snippet(code)] }));
    expect(parsed.images).toEqual([]);
    expect(parsed.codeSnippets[0].code).toBe(code);
  });

  it('widens the fence when the snippet itself contains one', () => {
    const code = '```\nnested\n```';
    const parsed = parseReplyContent(buildReplyContent('md', { codeSnippets: [snippet(code, 'Markdown')] }));
    expect(parsed.codeSnippets).toHaveLength(1);
    expect(parsed.codeSnippets[0].code).toBe(code);
  });

  it('handles an attachment-only reply (no prose)', () => {
    const parsed = parseReplyContent(
      buildReplyContent('', { images: ['https://cdn.lokips.com/u/only.jpg'] }),
    );
    expect(parsed.text).toBe('');
    expect(parsed.images).toEqual(['https://cdn.lokips.com/u/only.jpg']);
  });
});
