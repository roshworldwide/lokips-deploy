export type PostTextRun = { text: string } | { code: string; lang: string };

/**
 * Splits post text into plain runs and ```lang fenced code blocks, in order.
 * An unclosed fence (e.g. a post cut at "Show more") stays plain text.
 */
export function splitFences(content: string): PostTextRun[] {
  const fence = /```([\w+#.-]*)[^\S\n]*\n?([\s\S]*?)```/g;
  const out: PostTextRun[] = [];
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = fence.exec(content))) {
    if (m.index > last) out.push({ text: content.slice(last, m.index) });
    out.push({ code: m[2].replace(/\n$/, ''), lang: m[1] });
    last = fence.lastIndex;
  }
  if (last < content.length) out.push({ text: content.slice(last) });
  return out;
}
