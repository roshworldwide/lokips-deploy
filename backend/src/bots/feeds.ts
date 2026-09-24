/**
 * Feed parsing for the source ingester (spec §6.1). RSS 2.0 and Atom for
 * `kind = 'rss'`; JSON Feed 1.x for `kind = 'api'` (the mapping §6.8 leaves
 * open — a licensed scores or market API can be fronted as a JSON Feed).
 *
 * Keeps title, a short summary and the URL only. Full article text
 * (`content:encoded`, Atom `<content>`) is deliberately never read.
 */
export interface FeedItem {
  externalId: string;
  title: string;
  summary: string | null;
  url: string | null;
  publishedAt: number | null;
}

/** Summaries are a teaser, not the article — spec §6.1. */
export const SUMMARY_MAX_CHARS = 400;

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };

/** Bounded entity names keep this linear on hostile input. */
export function decodeEntities(s: string): string {
  return s.replace(/&(#x[0-9a-f]{1,6}|#\d{1,7}|[a-z]{1,10});/gi, (m, e: string) => {
    if (e[0] === '#') {
      const code = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(code) && code > 0 && code < 0x110000 ? String.fromCodePoint(code) : m;
    }
    return ENTITIES[e.toLowerCase()] ?? m;
  });
}

/** Any single field is cut to this before any processing (feeds are hostile input). */
const FIELD_MAX = 20_000;

function unwrapCdata(s: string): string {
  let out = '';
  let i = 0;
  for (;;) {
    const start = s.indexOf('<![CDATA[', i);
    if (start < 0) return out + s.slice(i);
    const end = s.indexOf(']]>', start + 9);
    if (end < 0) return out + s.slice(i, start) + s.slice(start + 9);
    out += s.slice(i, start) + s.slice(start + 9, end);
    i = end + 3;
  }
}

/**
 * Remove <tags> in one linear pass. Once no '>' remains, the rest is text:
 * a run of unclosed '<' can't make this quadratic (a regex like /<[^>]*>/g
 * rescans to the end for every one of them).
 */
function stripTags(s: string): string {
  let out = '';
  let i = 0;
  for (;;) {
    const lt = s.indexOf('<', i);
    if (lt < 0) return out + s.slice(i);
    const gt = s.indexOf('>', lt + 1);
    if (gt < 0) return out + s.slice(i);
    out += `${s.slice(i, lt)} `;
    i = gt + 1;
  }
}

/** Visible text: CDATA unwrapped, tags stripped, entities decoded, whitespace collapsed. */
export function toPlainText(raw: string): string {
  const noCdata = unwrapCdata(raw.slice(0, FIELD_MAX));
  // Decode first so entity-escaped markup (&lt;p&gt;) is stripped too.
  return decodeEntities(stripTags(decodeEntities(noCdata)))
    .replace(/\s+/g, ' ')
    .replace(/\s+([.,;:!?])/g, '$1') // "Ahmedabad </b>." → "Ahmedabad."
    .trim();
}

function truncate(s: string, max: number): string {
  if (s.length <= max) return s;
  const cut = s.slice(0, max);
  const lastSpace = cut.lastIndexOf(' ');
  return `${(lastSpace > max * 0.6 ? cut.slice(0, lastSpace) : cut).trim()}…`;
}

/** Linear scan for <name …>…</name> blocks (case-insensitive), in order. */
function blocks(xml: string, lower: string, name: string, from = 0, until = xml.length, max = Infinity): string[] {
  const out: string[] = [];
  const open = `<${name}`;
  const close = `</${name}>`;
  let i = from;
  while (out.length < max) {
    const start = lower.indexOf(open, i);
    if (start < 0 || start >= until) break;
    const after = lower[start + open.length];
    if (after !== '>' && after !== ' ' && after !== '\t' && after !== '\n' && after !== '\r' && after !== '/') {
      i = start + open.length;
      continue;
    }
    const gt = lower.indexOf('>', start + open.length);
    if (gt < 0 || gt >= until) break;
    if (lower[gt - 1] === '/') {
      out.push(''); // self-closing
      i = gt + 1;
      continue;
    }
    const end = lower.indexOf(close, gt + 1);
    if (end < 0 || end > until) break;
    out.push(xml.slice(gt + 1, end));
    i = end + close.length;
  }
  return out;
}

function tag(block: string, name: string): string | null {
  const b = blocks(block, block.toLowerCase(), name.toLowerCase(), 0, block.length, 1);
  return b.length ? b[0].slice(0, FIELD_MAX) : null;
}

function parseDate(s: string | null): number | null {
  if (!s) return null;
  const t = Date.parse(toPlainText(s));
  return Number.isFinite(t) ? t : null;
}

function atomLink(block: string): string | null {
  const links = [...block.matchAll(/<link\b([^>]{0,500})\/?>/gi)].map((m) => m[1]);
  const attr = (a: string, n: string) => a.match(new RegExp(`${n}\\s*=\\s*["']([^"']+)["']`, 'i'))?.[1] ?? null;
  const alt = links.find((a) => (attr(a, 'rel') ?? 'alternate') === 'alternate') ?? links[0];
  return alt ? decodeEntities(attr(alt, 'href') ?? '') || null : null;
}

function finish(item: { id: string | null; title: string | null; summary: string | null; url: string | null; date: number | null }): FeedItem | null {
  const title = item.title ? toPlainText(item.title) : '';
  if (!title) return null;
  const url = item.url ? toPlainText(item.url) || null : null;
  const externalId = (item.id ? toPlainText(item.id) : '') || url || title;
  const summaryText = item.summary ? toPlainText(item.summary) : '';
  return {
    externalId: externalId.slice(0, 500),
    title: truncate(title, 300),
    summary: summaryText ? truncate(summaryText, SUMMARY_MAX_CHARS) : null,
    url,
    publishedAt: item.date,
  };
}

/** RSS 2.0 `<item>` or Atom `<entry>` documents. Linear in the document size. */
export function parseXmlFeed(xml: string): FeedItem[] {
  const lower = xml.toLowerCase();
  const out: FeedItem[] = [];
  for (const b of blocks(xml, lower, 'item')) {
    const f = finish({
      id: tag(b, 'guid'),
      title: tag(b, 'title'),
      summary: tag(b, 'description'),
      url: tag(b, 'link'),
      date: parseDate(tag(b, 'pubDate') ?? tag(b, 'dc:date')),
    });
    if (f) out.push(f);
  }
  if (out.length) return out;
  for (const b of blocks(xml, lower, 'entry')) {
    const f = finish({
      id: tag(b, 'id'),
      title: tag(b, 'title'),
      summary: tag(b, 'summary'),
      url: atomLink(b),
      date: parseDate(tag(b, 'published') ?? tag(b, 'updated')),
    });
    if (f) out.push(f);
  }
  return out;
}

/** JSON Feed 1.x (https://jsonfeed.org/version/1.1). */
export function parseJsonFeed(body: string): FeedItem[] {
  let doc: unknown;
  try {
    doc = JSON.parse(body);
  } catch {
    return [];
  }
  const items = (doc as { items?: unknown }).items;
  if (!Array.isArray(items)) return [];
  const out: FeedItem[] = [];
  for (const raw of items) {
    const it = raw as Record<string, unknown>;
    const str = (k: string) => (typeof it[k] === 'string' ? (it[k] as string) : null);
    const f = finish({
      id: str('id'),
      title: str('title'),
      summary: str('summary') ?? str('content_text'),
      url: str('url') ?? str('external_url'),
      date: parseDate(str('date_published') ?? str('date_modified')),
    });
    if (f) out.push(f);
  }
  return out;
}
