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

/** Private, loopback, link-local (incl. the 169.254.169.254 metadata service), CGNAT, multicast. */
export function isNonPublicAddress(ip: string): boolean {
  const v4 = ip.startsWith('::ffff:') ? ip.slice(7) : ip;
  if (isIP(v4) === 4) {
    const [a, b] = v4.split('.').map(Number);
    return (
      a === 0 || a === 10 || a === 127 || a >= 224 ||
      (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127)
    );
  }
  const x = ip.toLowerCase();
  return x === '::' || x === '::1' || x.startsWith('fc') || x.startsWith('fd') || /^fe[89ab]/.test(x) || x.startsWith('ff');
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
