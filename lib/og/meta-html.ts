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
export function renderMetaHtml(entity: OgEntity, canonicalUrl: string, imageUrl: string): string {
  const title = escapeHtml(`${entity.title} | Lokips`);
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
<link rel="canonical" href="${url}" />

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
<h1>${title}</h1>
<p>${description}</p>
<p><a href="${url}">Open on Lokips</a></p>
</body>
</html>
`;
}
