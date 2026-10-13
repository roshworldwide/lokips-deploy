import type { OgEntity } from './api.js';

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * The document a link-preview crawler actually sees for a shareable Lokips
 * URL — real per-entity title/description/og:image instead of the SPA's
 * generic static tags. Built and returned entirely by middleware.ts before
 * the request ever reaches the React app; a human opening the same URL never
 * receives this (see lib/og/bots.ts).
 */
/**
 * schema.org data for the page. People must sign in to see a profile, post or
 * tool on Lokips, so the body is marked as registration-walled
 * (`isAccessibleForFree: false` on `.lk-gated`) — Google's documented way to
 * show crawlers gated content without it counting as cloaking.
 */
function jsonLd(entity: OgEntity, url: string, image: string): string {
  const gated = { isAccessibleForFree: false, hasPart: { '@type': 'WebPageElement', isAccessibleForFree: false, cssSelector: '.lk-gated' } };
  const data =
    entity.kind === 'profile'
      ? { '@type': 'ProfilePage', url, ...gated, mainEntity: { '@type': 'Person', name: entity.title, description: entity.description, image, alternateName: entity.badge } }
      : entity.kind === 'post'
        ? { '@type': 'SocialMediaPosting', url, headline: entity.title, text: entity.description, image, ...gated }
        : { '@type': 'SoftwareApplication', url, name: entity.title, description: entity.description, image, applicationCategory: 'WebApplication', ...gated };
  // `<` escaped so user text can never close the <script> early.
  return JSON.stringify({ '@context': 'https://schema.org', ...data }).replace(/</g, '\\u003c');
}

/** `notFound`: the entity didn't resolve — still a preview card, but never indexed (no soft 404s). */
export function renderMetaHtml(entity: OgEntity, canonicalUrl: string, imageUrl: string, notFound = false): string {
  const title = escapeHtml(`${entity.title} | Lokips`);
  const heading = escapeHtml(entity.title);
  const description = escapeHtml(entity.description);
  const url = escapeHtml(canonicalUrl);
  const image = escapeHtml(imageUrl);
  const ogType = entity.kind === 'post' ? 'article' : entity.kind === 'profile' ? 'profile' : 'website';

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<title>${title}</title>
<meta name="description" content="${description}" />
<meta name="robots" content="${notFound ? 'noindex, follow' : 'index, follow, max-image-preview:large'}" />
<link rel="canonical" href="${url}" />
<script type="application/ld+json">${jsonLd(entity, canonicalUrl, imageUrl)}</script>

<meta property="og:title" content="${title}" />
<meta property="og:description" content="${description}" />
<meta property="og:image" content="${image}" />
<meta property="og:image:width" content="1200" />
<meta property="og:image:height" content="630" />
<meta property="og:url" content="${url}" />
<meta property="og:type" content="${ogType}" />
<meta property="og:site_name" content="Lokips" />

<meta name="twitter:card" content="summary_large_image" />
<meta name="twitter:title" content="${title}" />
<meta name="twitter:description" content="${description}" />
<meta name="twitter:image" content="${image}" />
</head>
<body>
<h1>${heading}</h1>
<div class="lk-gated"><p>${description}</p></div>
<p><a href="${url}">Open on Lokips</a> · <a href="https://lokips.com/">Lokips — microblogging, clips and AI tools</a></p>
</body>
</html>
`;
}
