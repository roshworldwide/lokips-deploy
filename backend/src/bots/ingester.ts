/**
 * Source ingester (spec §6.1). Every active bot_sources row is fetched every
 * 15 minutes — every 5 for cricket feeds on an India match day — parsed,
 * deduplicated on (source_id, external_id), and pruned after 7 days.
 */
import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';
import { getDb, withSessionLock } from '../db.js';
import { makeId } from '../lib/paginate.js';
import { parseJsonFeed, parseXmlFeed, type FeedItem } from './feeds.js';
import { DAY, MINUTE } from './time.js';

export const DEFAULT_INTERVAL_MS = 15 * MINUTE;
export const CRICKET_MATCH_DAY_INTERVAL_MS = 5 * MINUTE;
export const ITEM_RETENTION_MS = 7 * DAY;
const FETCH_TIMEOUT_MS = 15_000;
const MAX_FEED_BYTES = 3 * 1024 * 1024;
const INGEST_LOCK_KEY = 7_424_0925;

export type FeedFetcher = (url: string) => Promise<string>;

const MAX_REDIRECTS = 3;

function v4NonPublic(o: number[]): boolean {
  const [a, b] = o;
  return (
    a === 0 || a === 10 || a === 127 || a >= 224 ||
    (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) ||
    (a === 100 && b >= 64 && b <= 127) || (a === 192 && b === 0 && o[2] === 0) || (a === 198 && (b === 18 || b === 19))
  );
}

/** Eight 16-bit groups of an IPv6 address (handles "::" and a trailing dotted IPv4), or null. */
export function ipv6Groups(ip: string): number[] | null {
  let s = ip.toLowerCase().split('%')[0];
  let v4: number[] = [];
  const m = s.match(/^(.*:)(\d{1,3}(?:\.\d{1,3}){3})$/);
  if (m) {
    const o = m[2].split('.').map(Number);
    if (o.some((x) => x > 255)) return null;
    v4 = [(o[0] << 8) | o[1], (o[2] << 8) | o[3]];
    s = m[1].endsWith('::') ? m[1] : m[1].slice(0, -1);
  }
  const parts = s.split('::');
  if (parts.length > 2) return null;
  const nums = (x: string) => (x ? x.split(':').map((h) => (/^[0-9a-f]{1,4}$/.test(h) ? parseInt(h, 16) : NaN)) : []);
  const head = nums(parts[0]);
  const tail = parts.length === 2 ? nums(parts[1]) : [];
  const need = 8 - v4.length;
  let groups: number[];
  if (parts.length === 2) {
    const fill = need - head.length - tail.length;
    if (fill < 0) return null;
    groups = [...head, ...Array<number>(fill).fill(0), ...tail];
  } else {
    if (head.length !== need) return null;
    groups = head;
  }
  const all = [...groups, ...v4];
  return all.length === 8 && all.every((n) => Number.isInteger(n) && n >= 0 && n <= 0xffff) ? all : null;
}

const embeddedV4 = (hi: number, lo: number) => [hi >> 8, hi & 0xff, lo >> 8, lo & 0xff];

/**
 * Private, loopback, link-local (incl. the 169.254.169.254 metadata service),
 * CGNAT, multicast and reserved addresses — including IPv4 hidden inside IPv6
 * (mapped ::ffff:a.b.c.d in either notation, compatible ::a.b.c.d, NAT64
 * 64:ff9b::/96, 6to4 2002::/16) and Teredo, which can't be checked, so it is refused.
 */
export function isNonPublicAddress(ip: string): boolean {
  if (isIP(ip) === 4) return v4NonPublic(ip.split('.').map(Number));
  const g = ipv6Groups(ip);
  if (!g) return true; // unparseable → refuse
  const zero = (from: number, to: number) => g.slice(from, to).every((x) => x === 0);
  if (zero(0, 8)) return true; // ::
  if (zero(0, 7) && g[7] === 1) return true; // ::1
  if (zero(0, 5) && g[5] === 0xffff) return v4NonPublic(embeddedV4(g[6], g[7])); // mapped
  if (zero(0, 6)) return v4NonPublic(embeddedV4(g[6], g[7])); // compatible
  if (g[0] === 0x64 && g[1] === 0xff9b && zero(2, 6)) return v4NonPublic(embeddedV4(g[6], g[7])); // NAT64
  if (g[0] === 0x64 && g[1] === 0xff9b) return true; // local-use NAT64
  if (g[0] === 0x2002) return v4NonPublic(embeddedV4(g[1], g[2])); // 6to4
  if (g[0] === 0x2001 && g[1] === 0) return true; // Teredo
  if (g[0] === 0x2001 && g[1] === 0x0db8) return true; // documentation
  if (g[0] === 0x0100 && zero(1, 4)) return true; // discard-only 100::/64
  return (g[0] & 0xfe00) === 0xfc00 || (g[0] & 0xffc0) === 0xfe80 || (g[0] & 0xffc0) === 0xfec0 || (g[0] & 0xff00) === 0xff00;
}

/**
 * Feeds are entered by admins, but a feed (or anything it redirects to) must
 * never reach the server's own network: the backend runs on EC2, where
 * 169.254.169.254 hands out instance credentials. Every hop is checked.
 */
export async function assertPublicUrl(raw: string): Promise<URL> {
  const u = new URL(raw);
  if (u.protocol !== 'https:' && u.protocol !== 'http:') throw new Error(`blocked scheme ${u.protocol}`);
  const host = u.hostname.replace(/^\[|\]$/g, '');
  const addrs = isIP(host) ? [{ address: host }] : await lookup(host, { all: true });
  for (const a of addrs) if (isNonPublicAddress(a.address)) throw new Error(`blocked non-public address for ${host}`);
  return u;
}

/** HTTPS GET with a timeout, a streamed size cap and checked redirects. */
export const httpFetcher: FeedFetcher = async (url) => {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), FETCH_TIMEOUT_MS);
  try {
    let current = (await assertPublicUrl(url)).toString();
    for (let hop = 0; ; hop++) {
      const res = await fetch(current, {
        signal: ctl.signal,
        redirect: 'manual',
        headers: {
          'user-agent': 'LokipsBot/1.0 (+https://www.lokips.com)',
          accept: 'application/rss+xml, application/atom+xml, application/feed+json, application/xml;q=0.9, */*;q=0.5',
        },
      });
      if (res.status >= 300 && res.status < 400 && res.headers.get('location')) {
        if (hop >= MAX_REDIRECTS) throw new Error('too many redirects');
        current = (await assertPublicUrl(new URL(res.headers.get('location')!, current).toString())).toString();
        continue;
      }
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      if (Number(res.headers.get('content-length') ?? 0) > MAX_FEED_BYTES) throw new Error('feed too large');
      // Count bytes as they arrive: a missing or lying Content-Length can't make us buffer more.
      const reader = res.body?.getReader();
      if (!reader) return '';
      const chunks: Uint8Array[] = [];
      let total = 0;
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        total += value.byteLength;
        if (total > MAX_FEED_BYTES) {
          await reader.cancel();
          throw new Error('feed too large');
        }
        chunks.push(value);
      }
      return Buffer.concat(chunks).toString('utf8');
    }
  } finally {
    clearTimeout(timer);
  }
};

export interface IngestSummary {
  checked: number;
  fetched: number;
  inserted: number;
  pruned: number;
  errors: { sourceId: string; url: string; error: string }[];
  skipped?: 'locked';
}

interface SourceRow {
  id: string;
  kind: 'rss' | 'api';
  url: string;
  last_fetched_at: number | null;
  persona_kind: string;
}

export async function ingestSources(opts: {
  now?: number;
  fetcher?: FeedFetcher;
  /** Fetch every source regardless of its interval. */
  force?: boolean;
  /** Today's India-match-day answer (drives the 5-minute cricket cadence). */
  indiaMatchDay?: boolean;
} = {}): Promise<IngestSummary> {
  const now = opts.now ?? Date.now();
  const fetcher = opts.fetcher ?? httpFetcher;
  const summary: IngestSummary = { checked: 0, fetched: 0, inserted: 0, pruned: 0, errors: [] };

  const res = await withSessionLock(INGEST_LOCK_KEY, async () => {
    const db = getDb();
    const sources = await db
      .prepare(
        `SELECT s.id, s.kind, s.url, s.last_fetched_at, p.persona_kind
           FROM bot_sources s JOIN bot_personas p ON p.id = s.persona_id
          WHERE s.is_active = 1`,
      )
      .all<SourceRow>();
    const insert = db.prepare(
      `INSERT INTO bot_source_items (id, source_id, external_id, title, summary, url, published_at, fetched_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT (source_id, external_id) DO NOTHING`,
    );
    for (const s of sources) {
      summary.checked++;
      const interval =
        s.persona_kind === 'cricket' && opts.indiaMatchDay ? CRICKET_MATCH_DAY_INTERVAL_MS : DEFAULT_INTERVAL_MS;
      // 30 s of slack so a 15-minute source isn't skipped by timer jitter.
      if (!opts.force && s.last_fetched_at && now - s.last_fetched_at < interval - 30_000) continue;
      try {
        const body = await fetcher(s.url);
        const items: FeedItem[] = s.kind === 'api' ? parseJsonFeed(body) : parseXmlFeed(body);
        summary.fetched++;
        for (const it of items) {
          if (it.publishedAt && now - it.publishedAt > ITEM_RETENTION_MS) continue;
          const r = await insert.run(makeId('bsi'), s.id, it.externalId, it.title, it.summary, it.url, it.publishedAt, now);
          summary.inserted += r.changes;
        }
        await db.prepare('UPDATE bot_sources SET last_fetched_at = ?, last_error = NULL WHERE id = ?').run(now, s.id);
      } catch (err) {
        const error = (err as Error).message ?? String(err);
        summary.errors.push({ sourceId: s.id, url: s.url, error });
        // Still stamp the attempt, so a dead feed isn't hammered every tick.
        await db.prepare('UPDATE bot_sources SET last_fetched_at = ?, last_error = ? WHERE id = ?').run(now, error.slice(0, 500), s.id);
      }
    }
    const pr = await db.prepare('DELETE FROM bot_source_items WHERE fetched_at < ?').run(now - ITEM_RETENTION_MS);
    summary.pruned = pr.changes;
  });
  return res.ran ? summary : { ...summary, skipped: 'locked' };
}
