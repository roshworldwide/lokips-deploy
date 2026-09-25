import { describe, expect, it } from 'vitest';
import { parseJsonFeed, parseXmlFeed, SUMMARY_MAX_CHARS } from '../src/bots/feeds.js';
import { httpFetcher, isNonPublicAddress } from '../src/bots/ingester.js';

const RSS = `<?xml version="1.0"?><rss version="2.0" xmlns:content="http://purl.org/rss/1.0/modules/content/"><channel>
<item>
  <title><![CDATA[India win toss, opt to bat vs West Indies]]></title>
  <link>https://example.com/cricket/toss-1</link>
  <guid isPermaLink="false">story-1</guid>
  <description>&lt;p&gt;Rohit Sharma &amp;amp; co. bat first at &lt;b&gt;Ahmedabad&lt;/b&gt;.&lt;/p&gt;</description>
  <content:encoded><![CDATA[<p>FULL ARTICLE TEXT THAT MUST NEVER BE STORED</p>]]></content:encoded>
  <pubDate>Thu, 24 Sep 2026 13:30:00 GMT</pubDate>
</item>
<item><title>Second &amp; last</title><link>https://example.com/2</link><description>${'word '.repeat(300)}</description></item>
</channel></rss>`;

const ATOM = `<feed xmlns="http://www.w3.org/2005/Atom">
<entry><title>PIB: Cabinet approves scheme</title><id>tag:pib,2026:1</id>
<link rel="self" href="https://pib.example/self"/><link rel="alternate" href="https://pib.example/release/1"/>
<summary type="html">&lt;b&gt;Scheme&lt;/b&gt; approved</summary><published>2026-09-24T10:00:00Z</published></entry>
</feed>`;

describe('feed parsing (§6.1: title, short summary and URL only)', () => {
  it('parses RSS 2.0 with CDATA, entities and HTML', () => {
    const [a, b] = parseXmlFeed(RSS);
    expect(a.title).toBe('India win toss, opt to bat vs West Indies');
    expect(a.externalId).toBe('story-1');
    expect(a.url).toBe('https://example.com/cricket/toss-1');
    expect(a.summary).toBe('Rohit Sharma & co. bat first at Ahmedabad.');
    expect(a.publishedAt).toBe(Date.parse('2026-09-24T13:30:00Z'));
    expect(b.title).toBe('Second & last');
    expect(b.externalId).toBe('https://example.com/2'); // no guid → URL
  });

  it('never keeps full article text', () => {
    const items = parseXmlFeed(RSS);
    expect(JSON.stringify(items)).not.toContain('FULL ARTICLE TEXT');
    expect(items[1].summary!.length).toBeLessThanOrEqual(SUMMARY_MAX_CHARS + 1);
  });

  it('parses Atom, preferring the alternate link', () => {
    const [e] = parseXmlFeed(ATOM);
    expect(e.url).toBe('https://pib.example/release/1');
    expect(e.summary).toBe('Scheme approved');
    expect(e.externalId).toBe('tag:pib,2026:1');
  });

  it('parses JSON Feed for api sources and ignores garbage', () => {
    const items = parseJsonFeed(JSON.stringify({ items: [{ id: 'x1', url: 'https://a.example/x1', title: 'Match result', summary: 'India won', date_published: '2026-09-24T18:00:00Z' }] }));
    expect(items).toEqual([{ externalId: 'x1', title: 'Match result', summary: 'India won', url: 'https://a.example/x1', publishedAt: Date.parse('2026-09-24T18:00:00Z') }]);
    expect(parseJsonFeed('not json')).toEqual([]);
  });
});

// Found by adversarial review: hostile feeds must not stall the API or reach internal addresses.
describe('ingester hardening', () => {
  it('parses pathological markup in linear time', () => {
    const lt = `<rss><channel><item><title>x</title><description>${'<'.repeat(300_000)}</description></item></channel></rss>`;
    const unclosed = `${'<item><title>t'.repeat(40_000)}`;
    const t0 = Date.now();
    parseXmlFeed(lt);
    parseXmlFeed(unclosed);
    parseXmlFeed(`<feed>${'<entry><link '.repeat(40_000)}</feed>`);
    expect(Date.now() - t0).toBeLessThan(1500);
  });

  it.each(['127.0.0.1', '10.1.2.3', '172.20.0.5', '192.168.1.1', '169.254.169.254', '100.64.0.1', '::1', 'fd00::1', 'fe80::1', '::ffff:127.0.0.1'])(
    'treats %s as non-public',
    (ip) => expect(isNonPublicAddress(ip)).toBe(true),
  );
  it('treats public addresses as public', () => {
    for (const ip of ['93.184.216.34', '8.8.8.8', '2606:4700::1111']) expect(isNonPublicAddress(ip)).toBe(false);
  });

  it('refuses to fetch internal or metadata addresses, or odd schemes', async () => {
    await expect(httpFetcher('http://169.254.169.254/latest/meta-data/')).rejects.toThrow(/non-public/);
    await expect(httpFetcher('http://localhost:4000/health')).rejects.toThrow(/non-public/);
    await expect(httpFetcher('file:///etc/passwd')).rejects.toThrow(/scheme/);
  });
});

// Found by the recheck audit (2026-09-25): IPv4 hidden inside IPv6 literals.
describe('SSRF guard — IPv6 embeddings', () => {
  it.each([
    '::ffff:a9fe:a9fe', '::ffff:127.0.0.1', '::ffff:7f00:1', '::a9fe:a9fe', '::127.0.0.1', '64:ff9b::a9fe:a9fe',
    '64:ff9b::10.0.0.1', '2002:a9fe:a9fe::1', '2001:0:4136:e378::1', 'fec0::1', 'ff02::1', '::', '198.18.0.1', '0.0.0.0',
  ])('treats %s as non-public', (ip) => expect(isNonPublicAddress(ip)).toBe(true));
  it('keeps public IPv6 and public embedded IPv4 reachable', () => {
    for (const ip of ['2a00:1450:4001:80b::200e', '::ffff:8.8.8.8', '64:ff9b::808:808']) expect(isNonPublicAddress(ip)).toBe(false);
  });
  it.each(['http://[::ffff:169.254.169.254]/latest/', 'http://[::ffff:127.0.0.1]:4000/', 'http://2852039166/', 'http://0xa9fea9fe/'])(
    'refuses %s',
    async (u) => {
      await expect(httpFetcher(u)).rejects.toThrow(/non-public/);
    },
  );
});
