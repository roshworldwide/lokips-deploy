/**
 * The readable copy of each page's content, for crawlers and for the moment
 * before React mounts.
 *
 * Spec: `Lokips_SEO_Implementation.md` section 6.
 *
 * Rules that apply to every template here:
 *  - Short and semantic: `<main>`, `<h1>`, `<article>`, `<time>`.
 *  - Real `<a href>` links. Google only follows those, never an onClick.
 *  - `<img>` with `alt`, `width` and `height`, so there is no layout shift.
 *  - Every count shown must match the count in the structured data.
 *  - User text through `linkify`; profile websites through `safeHttpUrl`.
 *  - Only `/` repeats the homepage landing copy. Every other page replaces it,
 *    or every URL would look like a near-duplicate of the homepage again.
 */

import { escapeHtml, linkify, safeHttpUrl, truncate } from '../../src/seo/escape';
import { SEO_BODY_STYLE } from '../../src/seo/meta';

const SITE = 'https://lokips.com';

/** `1234` → `1,234`, in the Indian grouping the app uses. */
const num = (n) => (typeof n === 'number' ? n.toLocaleString('en-IN') : '0');

const profileHref = (handle) => `/profile/${encodeURIComponent(handle)}`;

/**
 * An ISO timestamp as `<time>`, with a readable IST date.
 *
 * `datetime` keeps the machine-readable value; the visible text is what a
 * human (and a crawler reading text) sees.
 */
function timeTag(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const shown = d.toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'Asia/Kolkata',
  });
  return `<time datetime="${escapeHtml(iso)}">${escapeHtml(shown)}</time>`;
}

/** A post's first image or a clip's poster frame. */
function mediaTag(media, authorName) {
  if (!media?.length) return '';
  const m = media.find((x) => x.type === 'image') ?? media[0];
  const url = safeHttpUrl(m.thumbnailUrl || m.url);
  if (!url) return '';
  const alt = m.alt?.trim() || `Photo posted by ${authorName}`;
  // Coerced to a finite integer rather than interpolated as-is. These are the
  // only values in the renderer that reached a quoted attribute without going
  // through escapeHtml; they are numbers today only because an upstream schema
  // happens to coerce them, and "happens to" is not a guarantee worth relying
  // on for attribute injection.
  const w = Number.isFinite(Number(m.width)) ? Math.trunc(Number(m.width)) : 0;
  const h = Number.isFinite(Number(m.height)) ? Math.trunc(Number(m.height)) : 0;
  const dims = w > 0 && h > 0 ? ` width="${w}" height="${h}"` : '';
  // fetchpriority high: on a post page this is the largest element, so it is
  // what Largest Contentful Paint measures.
  return `<img src="${escapeHtml(url)}" alt="${escapeHtml(alt)}"${dims} fetchpriority="high">`;
}

/** One post as an `<article>`. Used for the post page and for profile lists. */
function postArticle(p, { heading = false } = {}) {
  const author = p.author ?? {};
  const name = author.name?.trim() || `@${author.handle ?? ''}`;
  const h = heading ? 'h1' : 'h2';
  const text = p.text ? linkify(p.text) : '';
  return `<article>
      <${h}><a href="${escapeHtml(profileHref(author.handle ?? ''))}">${escapeHtml(name)}</a>
        <span>@${escapeHtml(author.handle ?? '')}</span></${h}>
      ${text ? `<p>${text}</p>` : ''}
      ${mediaTag(p.media, name)}
      <p><a href="/post/${encodeURIComponent(p.id)}">${timeTag(p.createdAt)}</a>${
        p.editedAt ? ' · edited' : ''
      }</p>
      <p>${num(p.replyCount)} replies · ${num(p.repostCount)} reposts · ${num(p.likeCount)} likes</p>
    </article>`;
}

function homeBody(r, HOME_BODY) {
  const d = r?.data ?? {};
  const tags = Array.isArray(d.hashtags) ? d.hashtags.slice(0, 10) : [];
  const cats = Array.isArray(d.categories) ? d.categories : [];
  // The landing copy, then links onward to the hub pages so a crawler can
  // actually reach them from the homepage (spec section 6.1).
  const hubs =
    tags.length || cats.length
      ? `${SEO_BODY_STYLE}<nav class="lk-seo">
      ${
        tags.length
          ? `<h2>Trending on Lokips</h2><ul>${tags
              .map((t) => {
                const tag = String(t.tag ?? t);
                return `<li><a href="/hashtag/${encodeURIComponent(
                  tag.normalize('NFC').toLowerCase(),
                )}">#${escapeHtml(tag)}</a></li>`;
              })
              .join('')}</ul>`
          : ''
      }
      ${
        cats.length
          ? `<h2>Web Network categories</h2><ul>${cats
              .map((c) => `<li>${escapeHtml(String(c.name ?? c))}</li>`)
              .join('')}</ul>`
          : ''
      }
    </nav>`
      : '';
  return HOME_BODY + hubs;
}

function profileBody(r) {
  const d = r.data;
  const name = d.name?.trim() || `@${d.handle}`;
  const avatar = safeHttpUrl(d.avatarUrl ?? '');
  const site = d.website ? safeHttpUrl(d.website) : null;

  if (d.isPrivate) {
    // A private profile shows only what the API returns for one: handle, name,
    // avatar. No counts, no posts, nothing that implies content.
    return `${SEO_BODY_STYLE}<main class="lk-seo">
      <h1>${escapeHtml(name)} <span>@${escapeHtml(d.handle)}</span></h1>
      <p>This account is private.</p>
      <p><a href="/">Lokips</a></p>
    </main>`;
  }

  const posts = Array.isArray(d.posts) ? d.posts : [];
  return `${SEO_BODY_STYLE}<main class="lk-seo">
    ${
      avatar
        ? `<img src="${escapeHtml(avatar)}" alt="${escapeHtml(name)}" width="96" height="96">`
        : ''
    }
    <h1>${escapeHtml(name)} <span>@${escapeHtml(d.handle)}</span></h1>
    ${d.bio ? `<p>${linkify(d.bio)}</p>` : ''}
    ${site ? `<p><a href="${escapeHtml(site)}" rel="nofollow ugc noopener">${escapeHtml(site)}</a></p>` : ''}
    <p>${num(d.followersCount)} followers · ${num(d.followingCount)} following · ${num(
      d.postsCount,
    )} posts</p>
    ${posts.length ? `<h2>Posts</h2>${posts.map((p) => postArticle(p)).join('\n')}` : ''}
  </main>`;
}

function postBody(r) {
  const d = r.data;
  const author = d.author ?? {};
  const name = author.name?.trim() || `@${author.handle ?? ''}`;
  const replies = Array.isArray(d.replies) ? d.replies : [];
  const more = Array.isArray(d.moreFromAuthor) ? d.moreFromAuthor : [];

  return `${SEO_BODY_STYLE}<main class="lk-seo">
    ${d.parent?.embedState === 'full' ? `<h2>Replying to</h2>${postArticle(d.parent)}` : ''}
    ${
      d.parent?.embedState === 'link' && d.parent.path
        ? `<p><a href="${escapeHtml(d.parent.path)}">In reply to an earlier post</a></p>`
        : ''
    }
    ${postArticle({ ...d, author }, { heading: true })}
    ${
      d.quoted?.embedState === 'full'
        ? `<h2>Quoting</h2>${postArticle(d.quoted)}`
        : d.quoted?.embedState === 'link' && d.quoted.path
          ? `<p><a href="${escapeHtml(d.quoted.path)}">Quoted post</a></p>`
          : ''
    }
    ${
      replies.length
        ? `<h2>${num(d.replyCount)} replies</h2>${replies
            .map((rep) =>
              rep.embedState === 'link' && rep.path
                ? `<p><a href="${escapeHtml(rep.path)}">A reply</a></p>`
                : postArticle(rep),
            )
            .join('\n')}`
        : ''
    }
    ${
      more.length
        ? `<h2>More from ${escapeHtml(name)}</h2><ul>${more
            .map(
              (p) =>
                `<li><a href="/post/${encodeURIComponent(p.id)}">${escapeHtml(
                  truncate(p.text || 'A post', 80),
                )}</a></li>`,
            )
            .join('')}</ul>`
        : ''
    }
    <p><a href="${escapeHtml(profileHref(author.handle ?? ''))}">More from @${escapeHtml(
      author.handle ?? '',
    )}</a></p>
  </main>`;
}

function toolBody(r) {
  const d = r.data;
  const img = safeHttpUrl(d.imageUrl ?? '');
  return `${SEO_BODY_STYLE}<main class="lk-seo">
    ${img ? `<img src="${escapeHtml(img)}" alt="${escapeHtml(d.name)}" width="96" height="96">` : ''}
    <h1>${escapeHtml(d.name)}</h1>
    ${d.tagline ? `<p>${escapeHtml(d.tagline)}</p>` : ''}
    ${d.description ? `<p>${linkify(d.description)}</p>` : ''}
    ${d.category ? `<p>Category: ${escapeHtml(d.category)}</p>` : ''}
    ${d.price ? `<p>Price: ${escapeHtml(d.price)}</p>` : ''}
    ${
      d.publisher
        ? `<p>Published by <a href="${escapeHtml(
            profileHref(d.publisher.handle),
          )}">${escapeHtml(d.publisher.name)}</a></p>`
        : ''
    }
    <p><a href="/ai-network">More AI tools on Lokips Web Network</a></p>
  </main>`;
}

/**
 * `/trending` — a plain ordered list of links.
 *
 * `<ol>` rather than `<div>`s because the rank is real information, and a
 * crawler reading the text gets the ordering for free.
 */
function trendingBody(r) {
  const tags = Array.isArray(r.data?.tags) ? r.data.tags : [];
  return `${SEO_BODY_STYLE}<main class="lk-seo">
    <h1>Trending on Lokips</h1>
    ${tags.length ? '' : '<p>Nothing is trending right now.</p>'}
    <ol>
      ${tags
        .map((t) => {
          const tag = String(t.tag ?? '').normalize('NFC').toLowerCase();
          return `<li><a href="/hashtag/${encodeURIComponent(tag)}">#${escapeHtml(tag)}</a>
        — ${num(t.postCount)} post${t.postCount === 1 ? '' : 's'}</li>`;
        })
        .join('')}
    </ol>
    <p><a href="/social">Go to the Lokips feed</a></p>
  </main>`;
}

/**
 * A hashtag hub.
 *
 * Deliberately a list of real links: this page exists so a crawler can walk
 * from a tag to every post carrying it. `postArticle` already renders each
 * post's permalink and author as `<a href>`.
 */
function hashtagBody(r) {
  const d = r.data;
  const list = Array.isArray(d.posts) ? d.posts : [];
  return `${SEO_BODY_STYLE}<main class="lk-seo">
    <h1>#${escapeHtml(d.tag ?? '')}</h1>
    <p>${num(d.postCount)} post${d.postCount === 1 ? '' : 's'} on Lokips.</p>
    ${list.map((p) => postArticle(p)).join('')}
    <p><a href="/social">See more on the Lokips feed</a></p>
  </main>`;
}

/**
 * An Opinions topic.
 *
 * Every opinion renders as "Anonymous" with a date only — never the anonymous
 * ID, never the topic creator (decision 2.4). The pseudonym is only worth
 * something while the mapping back to an account stays server-side, and an
 * indexed page is permanent: one leak would retroactively attribute every
 * opinion that account has written.
 */
function opinionsBody(r) {
  const d = r.data;
  const label = d.name?.startsWith('L.') ? d.name : `L.${d.name ?? ''}`;
  const list = Array.isArray(d.opinions) ? d.opinions : [];
  return `${SEO_BODY_STYLE}<main class="lk-seo">
    <h1>${escapeHtml(label)}</h1>
    ${d.description ? `<p>${escapeHtml(d.description)}</p>` : ''}
    ${list
      .map(
        (o) => `<article>
      <p>${linkify(o.text ?? '')}</p>
      <p>Anonymous · ${escapeHtml(String(o.date ?? ''))} · ${num(o.upvotes)} up · ${num(
        o.downvotes,
      )} down</p>
    </article>`,
      )
      .join('\n')}
    <p><a href="/opinions">More Opinions on Lokips</a></p>
  </main>`;
}

/**
 * Build the body HTML for a route kind.
 *
 * An unknown kind returns an empty body on purpose: the app still boots and
 * renders the page, and an empty body is far better than accidentally
 * repeating the homepage copy on a URL that is not the homepage.
 */
export function renderBody(kind, r, { HOME_BODY = '' } = {}) {
  try {
    switch (kind) {
      case 'home':
      case 'social':
        return homeBody(r, HOME_BODY);
      case 'profile':
        return profileBody(r);
      case 'post':
        return postBody(r);
      case 'tool':
        return toolBody(r);
      case 'hashtag':
        return hashtagBody(r);
      case 'trending':
        return trendingBody(r);
      case 'opinionsTopic':
        return opinionsBody(r);
      default:
        return '';
    }
  } catch (err) {
    // A malformed payload must not take the page down; the head is already
    // correct and the app will render the real thing.
    console.warn('seo_body_error', JSON.stringify({ kind, err: String(err) }));
    return '';
  }
}
