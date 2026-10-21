import { describe, it, expect } from 'vitest';
import {
  genericMeta,
  headHtml,
  homeMeta,
  isIndexable,
  opinionsMeta,
  postMeta,
  profileMeta,
  toolMeta,
  TITLE_MAX,
  DESCRIPTION_MAX,
  type SeoOk,
} from './meta';
import { graphemes } from './escape';
import { HOME_TITLE } from './home';

const ok = <T>(data: T, canonicalPath: string, robots = 'index, follow'): SeoOk<T> => ({
  status: 200,
  robots,
  canonicalPath,
  data,
});

describe('isIndexable', () => {
  it('is false for noindex and for no robots value at all', () => {
    expect(isIndexable('index, follow')).toBe(true);
    expect(isIndexable('noindex, follow')).toBe(false);
    expect(isIndexable('NOINDEX')).toBe(false);
    expect(isIndexable(null)).toBe(false);
  });
});

describe('genericMeta', () => {
  it('has no canonical, no og:url and no structured data', () => {
    // A generic canonical would be the original bug: a claim we cannot support.
    const m = genericMeta('noindex, follow');
    expect(m.canonical).toBeNull();
    expect(m.og['og:url']).toBeUndefined();
    expect(m.jsonLd).toEqual([]);
  });
});

describe('homeMeta', () => {
  it('uses the shared constants so the template cannot drift', () => {
    expect(homeMeta(ok({}, '/')).title).toBe(HOME_TITLE);
  });

  it('emits WebSite and Organization when indexable', () => {
    const types = homeMeta(ok({}, '/')).jsonLd.map((o) => (o as { '@type': string })['@type']);
    expect(types).toEqual(['WebSite', 'Organization']);
  });

  it('does not emit SearchAction (Google retired the sitelinks search box)', () => {
    expect(JSON.stringify(homeMeta(ok({}, '/')).jsonLd)).not.toContain('SearchAction');
  });

  it('drops canonical and structured data when the API is down', () => {
    const m = homeMeta(null);
    expect(m.canonical).toBeNull();
    expect(m.jsonLd).toEqual([]);
    // The title and description still stand, so the page is not blank.
    expect(m.title).toBe(HOME_TITLE);
  });
});

describe('profileMeta', () => {
  const base = { handle: 'bapu', name: 'Bapu Singh', bio: 'Building Lokips.' };

  it('titles as "Name (@handle) · Lokips"', () => {
    expect(profileMeta(ok(base, '/profile/bapu')).title).toBe('Bapu Singh (@bapu) · Lokips');
  });

  it('drops the duplicate when the name is just the handle', () => {
    const m = profileMeta(ok({ ...base, name: 'bapu' }, '/profile/bapu'));
    expect(m.title).toBe('@bapu · Lokips');
  });

  it('uses the bio as the description', () => {
    expect(profileMeta(ok(base, '/profile/bapu')).description).toBe('Building Lokips.');
  });

  it('falls back to generated copy with no bio', () => {
    const m = profileMeta(ok({ ...base, bio: null }, '/profile/bapu'));
    expect(m.description).toBe('See posts from Bapu Singh (@bapu) on Lokips.');
  });

  it('keeps canonical and og:url identical', () => {
    const m = profileMeta(ok(base, '/profile/bapu'));
    expect(m.canonical).toBe('https://lokips.com/profile/bapu');
    expect(m.og['og:url']).toBe(m.canonical);
  });

  it('stays inside the title and description budgets', () => {
    const m = profileMeta(
      ok({ handle: 'bapu', name: 'न'.repeat(80), bio: 'क'.repeat(400) }, '/profile/bapu'),
    );
    expect(graphemes(m.title).length).toBeLessThanOrEqual(TITLE_MAX);
    expect(graphemes(m.description).length).toBeLessThanOrEqual(DESCRIPTION_MAX);
  });

  it('emits no structured data when noindex', () => {
    expect(profileMeta(ok(base, '/profile/bapu', 'noindex, follow')).jsonLd).toEqual([]);
  });

  it('rejects a non-http website rather than putting it in sameAs', () => {
    const m = profileMeta(ok({ ...base, website: 'javascript:alert(1)' }, '/profile/bapu'));
    expect(JSON.stringify(m.jsonLd)).not.toContain('javascript');
  });

  it('falls back to the logo for a non-https avatar', () => {
    const m = profileMeta(ok({ ...base, avatarUrl: 'http://x/a.jpg' }, '/profile/bapu'));
    // An http image makes the preview fail on every https client.
    expect(m.og['og:image']).toBe('https://lokips.com/lokips-logo.jpg');
  });
});

describe('postMeta', () => {
  const author = { handle: 'bapu', name: 'Bapu Singh' };
  const post = { id: 'p1', text: 'Hello Lokips', createdAt: '2026-10-17T21:04:00+05:30', author };

  it('quotes the post text in the title', () => {
    expect(postMeta(ok(post, '/post/p1')).title).toContain('Hello Lokips');
  });

  it('describes a text-free post without an empty quote', () => {
    const m = postMeta(ok({ ...post, text: null }, '/post/p1'));
    expect(m.description).toBe('A post by Bapu Singh (@bapu) on Lokips.');
    expect(m.title).not.toContain('""');
  });

  it('uses SocialMediaPosting, not Article', () => {
    const t = (postMeta(ok(post, '/post/p1')).jsonLd[0] as { '@type': string })['@type'];
    expect(t).toBe('SocialMediaPosting');
  });

  it('switches to VideoObject and video.other for a clip', () => {
    const m = postMeta(
      ok(
        {
          ...post,
          media: [
            {
              type: 'video' as const,
              url: 'https://cdn.lokips.com/v.mp4',
              thumbnailUrl: 'https://cdn.lokips.com/v.jpg',
              durationSec: 42,
            },
          ],
        },
        '/post/p1',
      ),
    );
    expect(m.og['og:type']).toBe('video.other');
    const ld = m.jsonLd[0] as Record<string, unknown>;
    expect(ld['@type']).toBe('VideoObject');
    // ISO 8601 duration is what Google expects.
    expect(ld.duration).toBe('PT42S');
  });

  it('reports counts that match what the body shows', () => {
    const m = postMeta(ok({ ...post, likeCount: 7, replyCount: 3 }, '/post/p1'));
    const stats = (m.jsonLd[0] as { interactionStatistic: { userInteractionCount: number }[] })
      .interactionStatistic;
    expect(stats.map((s) => s.userInteractionCount)).toEqual([7, 3]);
  });
});

describe('opinionsMeta', () => {
  const topic = { topicId: 't1', name: 'cricket', slug: 'cricket', description: 'Talk cricket.' };

  it('prefixes the topic with L.', () => {
    expect(opinionsMeta(ok(topic, '/opinions/cricket')).title).toContain('L.cricket');
  });

  it('emits no structured data at all', () => {
    // Every schema.org discussion type wants an author, and an opinion must
    // never be tied to an identity (decision 2.4). There is no safe subset.
    expect(opinionsMeta(ok(topic, '/opinions/cricket')).jsonLd).toEqual([]);
  });
});

describe('toolMeta', () => {
  it('uses SoftwareApplication and never invents a rating', () => {
    const m = toolMeta(ok({ id: 't', name: 'SummarAI', tagline: 'Summarise anything' }, '/tool/t'));
    const ld = m.jsonLd[0] as Record<string, unknown>;
    expect(ld['@type']).toBe('SoftwareApplication');
    // A fabricated aggregateRating is a manual-action risk.
    expect(ld.aggregateRating).toBeUndefined();
  });
});

describe('headHtml', () => {
  it('escapes a quote in the title so it cannot break the tag', () => {
    const html = headHtml(
      profileMeta(ok({ handle: 'bapu', name: 'He said "hi"', bio: 'x' }, '/profile/bapu')),
    );
    expect(html).toContain('&quot;hi&quot;');
    expect(html).not.toMatch(/content="[^"]*"hi"/);
  });

  it('escapes a script tag in a bio inside structured data', () => {
    const html = headHtml(
      profileMeta(
        ok({ handle: 'bapu', name: 'Bapu', bio: '</script><script>alert(1)</script>' }, '/profile/bapu'),
      ),
    );
    // Only the ld+json opener may appear; no injected element.
    expect(html).not.toContain('<script>alert');
    expect(html).not.toContain('</script><script');
  });

  it('omits canonical and robots when they are null', () => {
    const html = headHtml(genericMeta(null));
    expect(html).not.toContain('rel="canonical"');
    expect(html).not.toContain('name="robots"');
  });

  it('uses property= for Open Graph and name= for Twitter', () => {
    const html = headHtml(homeMeta(ok({}, '/')));
    expect(html).toContain('<meta property="og:title"');
    expect(html).toContain('<meta name="twitter:card"');
  });

  it('omits twitter:site rather than guessing a handle', () => {
    expect(headHtml(homeMeta(ok({}, '/')))).not.toContain('twitter:site');
  });
});
