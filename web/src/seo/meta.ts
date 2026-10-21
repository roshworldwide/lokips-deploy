/**
 * Page meta: one builder per page type, plus the `<head>` serialiser.
 *
 * Spec: `Lokips_SEO_Implementation.md` sections 6 and 7.1.
 *
 * Imported by the renderer (to build the server HTML) and by the app's
 * `usePageMeta` hook (to update the head on in-app navigation), so both
 * produce identical values and an in-app navigation can never disagree with
 * what the server said.
 *
 * Every builder takes the SEO API envelope and returns a `PageMeta`. Nothing
 * here touches the DOM or the network.
 */

import { escapeHtml, linkify, safeHttpUrl, safeJson, truncate } from './escape';
import {
  HOME_DESCRIPTION,
  HOME_TITLE,
  OG_IMAGE,
  OG_LOCALE,
  ORG_LEGAL_NAME,
  ORG_SAME_AS,
  SITE,
  TWITTER_SITE,
} from './home';

/** Title and description budgets (spec section 6). Graphemes, not UTF-16 units. */
export const TITLE_MAX = 60;
export const DESCRIPTION_MAX = 155;

export type PageMeta = {
  title: string;
  description: string;
  /** Absolute canonical URL. Null only for `genericMeta`. */
  canonical: string | null;
  /** Robots value, or null for no robots tag at all (the default is index). */
  robots: string | null;
  og: Record<string, string>;
  twitter: Record<string, string>;
  /** Structured data. Empty unless the page is indexable (spec section 6). */
  jsonLd: object[];
};

/** The SEO API's 200 envelope (spec section 10.3). */
export type SeoOk<T = unknown> = {
  status: 200;
  robots: string;
  canonicalPath: string;
  data: T;
};

export type SeoProfile = {
  handle: string;
  name: string;
  bio?: string | null;
  avatarUrl?: string | null;
  website?: string | null;
  isPrivate?: boolean;
  isVerified?: boolean;
  /** ISO 8601, or null — `iso()` returns null for a missing timestamp. */
  createdAt?: string | null;
  /** Last profile edit. Sent by the API and read by the sitemap's lastmod. */
  profileUpdatedAt?: string | null;
  followersCount?: number;
  followingCount?: number;
  postsCount?: number;
  /** The owner's own posts, which `render-body.mjs` renders. */
  posts?: SeoPost[];
};

export type SeoPostMedia = {
  type: 'image' | 'video';
  url: string;
  width?: number;
  height?: number;
  alt?: string | null;
  thumbnailUrl?: string | null;
  durationSec?: number;
};

export type SeoPost = {
  id: string;
  kind?: string;
  text?: string | null;
  createdAt: string;
  editedAt?: string | null;
  media?: SeoPostMedia[];
  likeCount?: number;
  replyCount?: number;
  repostCount?: number;
  author: { handle: string; name: string; avatarUrl?: string | null };
};

export type SeoTool = {
  id: string;
  name: string;
  tagline?: string | null;
  description?: string | null;
  imageUrl?: string | null;
  category?: string | null;
  price?: string | null;
  publisher?: { handle: string; name: string } | null;
};

export type SeoHashtag = {
  tag: string;
  postCount: number;
  posts?: SeoPost[];
};

export type SeoTrending = {
  tags: { rank: number; tag: string; postCount: number }[];
};

export type SeoOpinionsTopic = {
  topicId: string;
  name: string;
  slug: string;
  description?: string | null;
  /** Deliberately author-free: text, counts and a bare date only (decision 2.4). */
  opinions?: { text: string; upvotes: number; downvotes: number; date: string }[];
};

/** True when `robots` permits indexing, which gates structured data. */
export function isIndexable(robots: string | null): boolean {
  return !!robots && !/noindex/i.test(robots);
}

const abs = (path: string): string => `${SITE}${path}`;

/**
 * Shared Open Graph tags.
 *
 * `og:url` always equals the canonical (spec section 6) — a mismatch is how
 * link previews and Google end up disagreeing about which URL is the real one.
 */
function baseOg(opts: {
  type: string;
  title: string;
  description: string;
  canonical: string | null;
  image: string;
}): Record<string, string> {
  const og: Record<string, string> = {
    'og:type': opts.type,
    'og:site_name': 'Lokips',
    'og:locale': OG_LOCALE,
    'og:title': opts.title,
    'og:description': opts.description,
    'og:image': opts.image,
  };
  if (opts.canonical) og['og:url'] = opts.canonical;
  return og;
}

function baseTwitter(opts: {
  card: 'summary' | 'summary_large_image' | 'player';
  title: string;
  description: string;
  image: string;
}): Record<string, string> {
  const tw: Record<string, string> = {
    'twitter:card': opts.card,
    'twitter:title': opts.title,
    'twitter:description': opts.description,
    'twitter:image': opts.image,
  };
  // Omitted rather than guessed: a wrong handle credits every shared Lokips
  // link to someone else's account (spec section 6).
  if (TWITTER_SITE) tw['twitter:site'] = TWITTER_SITE;
  return tw;
}

/**
 * Pick an absolute https image, falling back to the Lokips logo.
 *
 * A relative or expiring URL is worse than the logo: the preview would break
 * permanently once a presigned URL lapsed (spec section 6).
 */
function ogImage(url: string | null | undefined): string {
  if (!url) return OG_IMAGE;
  const safe = safeHttpUrl(url);
  return safe && safe.startsWith('https://') ? safe : OG_IMAGE;
}

/**
 * Head for a page with no data behind it — app-only routes, 404s, 503s.
 *
 * No canonical, no `og:url` and no structured data, on purpose (spec section
 * 5.2): a generic canonical would be a claim we cannot support, and that is
 * exactly the bug this whole project started from.
 */
export function genericMeta(robots: string | null): PageMeta {
  const title = 'Lokips';
  const description = HOME_DESCRIPTION;
  return {
    title,
    description,
    canonical: null,
    robots,
    og: baseOg({ type: 'website', title, description, canonical: null, image: OG_IMAGE }),
    twitter: baseTwitter({ card: 'summary_large_image', title, description, image: OG_IMAGE }),
    jsonLd: [],
  };
}

/** Home. `r` is null when the SEO API is down (spec section 6.1). */
export function homeMeta(r: SeoOk | null): PageMeta {
  const canonical = r ? abs(r.canonicalPath) : null;
  const robots = r ? r.robots : null;
  const meta: PageMeta = {
    title: HOME_TITLE,
    description: HOME_DESCRIPTION,
    canonical,
    robots,
    og: baseOg({
      type: 'website',
      title: HOME_TITLE,
      description: HOME_DESCRIPTION,
      canonical,
      image: OG_IMAGE,
    }),
    twitter: baseTwitter({
      card: 'summary_large_image',
      title: HOME_TITLE,
      description: HOME_DESCRIPTION,
      image: OG_IMAGE,
    }),
    jsonLd: [],
  };
  // No SearchAction: Google retired the sitelinks search box in 2024, so it
  // does nothing and is one more thing to keep correct (spec section 6.1).
  if (isIndexable(robots)) {
    meta.jsonLd = [
      {
        '@context': 'https://schema.org',
        '@type': 'WebSite',
        name: 'Lokips',
        alternateName: ['lokips.com'],
        url: `${SITE}/`,
      },
      {
        '@context': 'https://schema.org',
        '@type': 'Organization',
        name: 'Lokips',
        legalName: ORG_LEGAL_NAME,
        url: `${SITE}/`,
        logo: OG_IMAGE,
        sameAs: [...ORG_SAME_AS],
      },
    ];
  }
  return meta;
}

/** Profile (spec section 6.2). */
export function profileMeta(r: SeoOk<SeoProfile>): PageMeta {
  const d = r.data;
  const canonical = abs(r.canonicalPath);
  const handle = d.handle;
  const name = (d.name || '').trim();
  // "@handle · Lokips" when the display name adds nothing.
  const title = truncate(
    !name || name.toLowerCase() === handle.toLowerCase()
      ? `@${handle} · Lokips`
      : `${name} (@${handle}) · Lokips`,
    TITLE_MAX,
  );
  const description = d.bio?.trim()
    ? truncate(d.bio, DESCRIPTION_MAX)
    : truncate(`See posts from ${name || `@${handle}`} (@${handle}) on Lokips.`, DESCRIPTION_MAX);
  const image = ogImage(d.avatarUrl);

  const meta: PageMeta = {
    title,
    description,
    canonical,
    robots: r.robots,
    og: baseOg({ type: 'profile', title, description, canonical, image }),
    twitter: baseTwitter({ card: 'summary', title, description, image }),
    jsonLd: [],
  };
  meta.og['profile:username'] = handle;

  if (isIndexable(r.robots)) {
    const website = d.website ? safeHttpUrl(d.website) : null;
    meta.jsonLd = [
      {
        '@context': 'https://schema.org',
        '@type': 'ProfilePage',
        url: canonical,
        mainEntity: {
          '@type': 'Person',
          name: name || `@${handle}`,
          alternateName: `@${handle}`,
          identifier: handle,
          url: canonical,
          ...(d.bio ? { description: truncate(d.bio, 300) } : {}),
          ...(image !== OG_IMAGE ? { image } : {}),
          // Only a URL the user actually set, and only http(s).
          ...(website ? { sameAs: [website] } : {}),
        },
      },
    ];
  }
  return meta;
}

/** Post or reply (spec section 6.3); also serves a clip. */
export function postMeta(r: SeoOk<SeoPost>): PageMeta {
  const d = r.data;
  const canonical = abs(r.canonicalPath);
  const author = d.author;
  const authorLabel = author.name?.trim() || `@${author.handle}`;
  const video = d.media?.find((m) => m.type === 'video');
  const image = d.media?.find((m) => m.type === 'image');

  const text = (d.text || '').trim();
  const title = truncate(
    text ? `${authorLabel} on Lokips: "${text}"` : `${authorLabel} on Lokips`,
    TITLE_MAX,
  );
  const description = text
    ? truncate(text, DESCRIPTION_MAX)
    : truncate(`A post by ${authorLabel} (@${author.handle}) on Lokips.`, DESCRIPTION_MAX);

  // A clip's poster frame, else the first photo, else the author's avatar.
  const picked = video?.thumbnailUrl || image?.url || author.avatarUrl;
  const img = ogImage(picked);

  const meta: PageMeta = {
    title,
    description,
    canonical,
    robots: r.robots,
    og: baseOg({
      type: video ? 'video.other' : 'article',
      title,
      description,
      canonical,
      image: img,
    }),
    twitter: baseTwitter({
      card: 'summary_large_image',
      title,
      description,
      image: img,
    }),
    jsonLd: [],
  };

  if (video) {
    const v = safeHttpUrl(video.url);
    if (v) meta.og['og:video'] = v;
    if (video.width) meta.og['og:video:width'] = String(video.width);
    if (video.height) meta.og['og:video:height'] = String(video.height);
  } else if (image) {
    if (image.width) meta.og['og:image:width'] = String(image.width);
    if (image.height) meta.og['og:image:height'] = String(image.height);
    if (image.alt) meta.og['og:image:alt'] = image.alt;
  }

  if (isIndexable(r.robots)) {
    const authorUrl = abs(`/profile/${encodeURIComponent(author.handle)}`);
    // SocialMediaPosting, not Article: this is a short user post, and claiming
    // Article for it invites a structured-data penalty.
    /**
     * `VideoObject` only when there is a real poster image.
     *
     * Google requires `thumbnailUrl` on a VideoObject, and this schema has no
     * thumbnail column — the first draft papered over that by passing the
     * video's own `.mp4` URL, which produced an `<img src="…mp4">`, an
     * `og:image` pointing at a video, and invalid structured data. A clip with
     * no poster is described as an ordinary post instead: less rich, but valid,
     * and it still gets indexed.
     */
    const videoThumb = video?.thumbnailUrl ? safeHttpUrl(video.thumbnailUrl) : null;
    const asVideo = !!video && !!videoThumb;
    const posting: Record<string, unknown> = {
      '@context': 'https://schema.org',
      '@type': asVideo ? 'VideoObject' : 'SocialMediaPosting',
      url: canonical,
      datePublished: d.createdAt,
      ...(d.editedAt ? { dateModified: d.editedAt } : {}),
      author: {
        '@type': 'Person',
        name: authorLabel,
        alternateName: `@${author.handle}`,
        url: authorUrl,
      },
    };
    if (asVideo) {
      posting.name = title;
      posting.description = description;
      posting.uploadDate = d.createdAt;
      posting.thumbnailUrl = videoThumb;
      const v = safeHttpUrl(video!.url);
      if (v) posting.contentUrl = v;
      // ISO 8601 duration, which is what Google expects.
      if (video!.durationSec) posting.duration = `PT${Math.round(video!.durationSec)}S`;
    } else {
      if (text) posting.articleBody = text;
      posting.headline = title;
    }
    // Counts must match what the body shows (spec section 6).
    if (typeof d.likeCount === 'number' || typeof d.replyCount === 'number') {
      posting.interactionStatistic = [
        ...(typeof d.likeCount === 'number'
          ? [
              {
                '@type': 'InteractionCounter',
                interactionType: 'https://schema.org/LikeAction',
                userInteractionCount: d.likeCount,
              },
            ]
          : []),
        ...(typeof d.replyCount === 'number'
          ? [
              {
                '@type': 'InteractionCounter',
                interactionType: 'https://schema.org/CommentAction',
                userInteractionCount: d.replyCount,
              },
            ]
          : []),
      ];
    }
    meta.jsonLd = [posting];
  }
  return meta;
}

/**
 * `/trending`.
 *
 * No structured data, for the same reason as the hashtag page: an `ItemList`
 * of tags is markup Google does nothing with, and the links are the value.
 */
export function trendingMeta(r: SeoOk<SeoTrending>): PageMeta {
  const canonical = abs(r.canonicalPath);
  const top = (r.data.tags ?? []).slice(0, 5).map((t) => `#${t.tag}`);
  const title = truncate('Trending on Lokips — what India is talking about', TITLE_MAX);
  const description = truncate(
    top.length
      ? `Trending on Lokips right now: ${top.join(', ')}. See what people across India are posting about.`
      : 'The topics trending on Lokips right now, ranked by how many people are posting about them.',
    DESCRIPTION_MAX,
  );
  return {
    title,
    description,
    canonical,
    robots: r.robots,
    og: baseOg({ type: 'website', title, description, canonical, image: OG_IMAGE }),
    twitter: baseTwitter({ card: 'summary', title, description, image: OG_IMAGE }),
    jsonLd: [],
  };
}

/**
 * Hashtag hub page.
 *
 * No structured data: `CollectionPage` adds nothing Google acts on for a tag
 * feed, and `ItemList` of posts would duplicate each post's own
 * SocialMediaPosting. The value here is the links, not the markup.
 */
export function hashtagMeta(r: SeoOk<SeoHashtag>): PageMeta {
  const d = r.data;
  const canonical = abs(r.canonicalPath);
  const title = truncate(`#${d.tag} — posts on Lokips`, TITLE_MAX);
  const description = truncate(
    d.postCount > 0
      ? `${d.postCount} post${d.postCount === 1 ? '' : 's'} tagged #${d.tag} on Lokips. See what people in India are saying.`
      : `Posts tagged #${d.tag} on Lokips.`,
    DESCRIPTION_MAX,
  );
  return {
    title,
    description,
    canonical,
    robots: r.robots,
    og: baseOg({ type: 'website', title, description, canonical, image: OG_IMAGE }),
    twitter: baseTwitter({ card: 'summary', title, description, image: OG_IMAGE }),
    jsonLd: [],
  };
}

/** Web Network tool page. */
export function toolMeta(r: SeoOk<SeoTool>): PageMeta {
  const d = r.data;
  const canonical = abs(r.canonicalPath);
  const title = truncate(`${d.name} · Web Network on Lokips`, TITLE_MAX);
  const blurb = (d.tagline || d.description || '').trim();
  const description = blurb
    ? truncate(blurb, DESCRIPTION_MAX)
    : truncate(`${d.name} on Lokips Web Network, an AI tools marketplace.`, DESCRIPTION_MAX);
  const image = ogImage(d.imageUrl);

  const meta: PageMeta = {
    title,
    description,
    canonical,
    robots: r.robots,
    og: baseOg({ type: 'website', title, description, canonical, image }),
    twitter: baseTwitter({ card: 'summary_large_image', title, description, image }),
    jsonLd: [],
  };

  if (isIndexable(r.robots)) {
    // No aggregateRating: Google requires a real, visible rating, and
    // inventing one is a manual-action risk.
    meta.jsonLd = [
      {
        '@context': 'https://schema.org',
        '@type': 'SoftwareApplication',
        name: d.name,
        url: canonical,
        ...(blurb ? { description: truncate(blurb, 300) } : {}),
        applicationCategory: d.category || 'AI tool',
        ...(image !== OG_IMAGE ? { image } : {}),
        ...(d.publisher
          ? {
              author: {
                '@type': 'Person',
                name: d.publisher.name,
                url: abs(`/profile/${encodeURIComponent(d.publisher.handle)}`),
              },
            }
          : {}),
      },
    ];
  }
  return meta;
}

/**
 * Opinions topic (decision 2.4).
 *
 * **No structured data at all**, deliberately: every schema.org type for a
 * discussion wants an author, and an opinion must never be tied to an
 * identity. There is no safe subset, so there is none.
 */
export function opinionsMeta(r: SeoOk<SeoOpinionsTopic>): PageMeta {
  const d = r.data;
  const canonical = abs(r.canonicalPath);
  const label = d.name.startsWith('L.') ? d.name : `L.${d.name}`;
  const title = truncate(`${label} · Opinions on Lokips`, TITLE_MAX);
  const description = d.description?.trim()
    ? truncate(d.description, DESCRIPTION_MAX)
    : truncate(`Anonymous opinions on ${label}, on Lokips.`, DESCRIPTION_MAX);

  return {
    title,
    description,
    canonical,
    robots: r.robots,
    og: baseOg({ type: 'website', title, description, canonical, image: OG_IMAGE }),
    twitter: baseTwitter({ card: 'summary', title, description, image: OG_IMAGE }),
    jsonLd: [],
  };
}

/** One `<meta name>` tag. */
const metaName = (name: string, content: string) =>
  `<meta name="${escapeHtml(name)}" content="${escapeHtml(content)}">`;

/** One `<meta property>` tag (Open Graph uses `property`, not `name`). */
const metaProp = (prop: string, content: string) =>
  `<meta property="${escapeHtml(prop)}" content="${escapeHtml(content)}">`;

/**
 * Serialise a `PageMeta` into the HTML that replaces everything between the
 * `<!--seo-head:start-->` and `<!--seo-head:end-->` markers.
 *
 * Every value goes through `escapeHtml`, and structured data through
 * `safeJson` — a bio containing `</script>` would otherwise close the element
 * and the rest of the page would parse as HTML.
 */
export function headHtml(m: PageMeta): string {
  const parts: string[] = [`<title>${escapeHtml(m.title)}</title>`];
  parts.push(metaName('description', m.description));
  if (m.canonical) parts.push(`<link rel="canonical" href="${escapeHtml(m.canonical)}">`);
  if (m.robots) parts.push(metaName('robots', m.robots));
  for (const [k, v] of Object.entries(m.og)) parts.push(metaProp(k, v));
  for (const [k, v] of Object.entries(m.twitter)) parts.push(metaName(k, v));
  for (const obj of m.jsonLd) {
    parts.push(`<script type="application/ld+json">${safeJson(obj)}</script>`);
  }
  return parts.join('\n    ');
}

/**
 * A small inline stylesheet for the server HTML (spec section 6).
 *
 * React replaces `#root` the moment it mounts, so this only has to make the
 * brief pre-hydration moment look deliberate rather than unstyled — and it has
 * to work for a crawler that renders the page and judges its layout.
 */
export const SEO_BODY_STYLE = `<style>
  .lk-seo{max-width:600px;margin:0 auto;padding:24px;background:#fff;color:#0F1419;
    font:16px/1.5 Inter,-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif}
  .lk-seo a{color:#1565F0}
  .lk-seo img{max-width:100%;height:auto}
  .lk-seo h1{font-size:24px;margin:0 0 8px}
  .lk-seo article{border-top:1px solid #EFF3F4;padding:16px 0}
  .lk-seo time{color:#536471;font-size:14px}
</style>`;

/** Escape and linkify user text for the server-rendered body. */
export function bodyText(raw: string | null | undefined): string {
  return raw ? linkify(raw) : '';
}
