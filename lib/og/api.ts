/**
 * Public (unauthenticated) reads from the Lokips backend, normalized into
 * the flat shape both the crawler-facing meta HTML (meta-html.ts) and the
 * generated preview image (card.ts) render from. Shared by middleware.ts and
 * every /api/og/*.ts function so there's exactly one place that knows the
 * backend's response shapes.
 *
 * Every entity type routes through the same public GET-by-id endpoints the
 * app itself uses (GET /users/:username, /posts/:id, /tools/:id, /clubs/:id
 * — all `optionalUser`, i.e. no auth required), so this never needs its own
 * credentials. Private/blocked/locked entities already come back redacted by
 * the backend; fetchProfile/fetchClub additionally refuse to build a card
 * for them at all rather than render a near-empty one.
 */

export type OgStat = { label: string; value: string };

export type OgEntity = {
  kind: 'profile' | 'post' | 'tool' | 'club';
  /** Card headline. */
  title: string;
  /** Card body / meta description. Already trimmed to a preview-friendly length. */
  description: string;
  /** Avatar/thumbnail image URL, if any. */
  image: string | null;
  /** Small pill shown above the title, e.g. "@handle" or "Verified". */
  badge?: string;
  stats?: OgStat[];
};

function apiBase(): string {
  const raw = (process.env.VITE_API_URL || process.env.API_URL || '').trim();
  return (raw.length > 0 ? raw : 'https://api.lokips.com/api/v1').replace(/\/+$/, '');
}

async function safeGetJson(path: string): Promise<any | null> {
  try {
    const res = await fetch(`${apiBase()}${path}`, { headers: { accept: 'application/json' } });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

function truncate(text: string, max: number): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  return clean.length > max ? `${clean.slice(0, max - 1).trimEnd()}…` : clean;
}

function formatCount(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1).replace(/\.0$/, '')}K`;
  return String(n);
}

export async function fetchProfile(username: string): Promise<OgEntity | null> {
  const data = await safeGetJson(`/users/${encodeURIComponent(username)}`);
  const user = data?.user;
  if (!user) return null;
  // Blocked-viewer stub and private/locked profiles come back with almost
  // nothing populated by design (see backend/src/routes/users.routes.ts) —
  // don't build a preview card that would just look broken or, worse, leak
  // the "blocked you"/"private" wording as if it were the person's bio.
  if (user.hasBlockedYou || user.isLocked) return null;

  const bits: string[] = [];
  if (typeof user.followers === 'number') bits.push(`${formatCount(user.followers)} followers`);
  if (user.tagline) bits.push(user.tagline);
  else if (user.currentRole) bits.push(user.currentRole);

  return {
    kind: 'profile',
    title: user.name || `@${user.username}`,
    description: user.bio
      ? truncate(user.bio, 160)
      : bits.join(' · ') || 'Connect with builders, tools, and projects on Lokips.',
    image: user.avatar || null,
    badge: `@${user.username}`,
    stats: [
      { label: 'Followers', value: formatCount(user.followers ?? 0) },
      { label: 'Following', value: formatCount(user.following ?? 0) },
    ],
  };
}

export async function fetchPost(id: string): Promise<OgEntity | null> {
  const data = await safeGetJson(`/posts/${encodeURIComponent(id)}`);
  const post = data?.post;
  if (!post) return null;

  const media: string[] = Array.isArray(post.media) ? post.media : [];
  const image = post.mediaType !== 'video' && media.length > 0 ? media[0] : null;

  return {
    kind: 'post',
    title: post.authorName ? `${post.authorName} on Lokips` : 'Post on Lokips',
    description: post.content ? truncate(post.content, 200) : 'View this post on Lokips.',
    image,
    badge: post.authorHandle ? `@${post.authorHandle}` : undefined,
    stats: [
      { label: 'Likes', value: formatCount(post.likes ?? 0) },
      { label: 'Comments', value: formatCount(post.comments ?? 0) },
    ],
  };
}

export async function fetchTool(id: string): Promise<OgEntity | null> {
  const data = await safeGetJson(`/tools/${encodeURIComponent(id)}`);
  const tool = data?.tool;
  if (!tool) return null;

  return {
    kind: 'tool',
    title: tool.name || 'Tool on Lokips',
    description: tool.tagline || (tool.description ? truncate(tool.description, 160) : 'Discover this project on Lokips.'),
    image: tool.imageUrl || null,
    badge: tool.publisherHandle ? `by @${tool.publisherHandle}` : undefined,
    stats: [
      { label: 'Likes', value: formatCount(tool.likesCount ?? 0) },
      { label: 'Views', value: formatCount(tool.viewsCount ?? 0) },
    ],
  };
}

export async function fetchClub(id: string): Promise<OgEntity | null> {
  const data = await safeGetJson(`/clubs/${encodeURIComponent(id)}`);
  const club = data?.club;
  if (!club) return null;
  // Backend doesn't currently redact private-club details for non-members
  // (see backend/src/routes/clubs.routes.ts) — this endpoint is public and
  // unauthenticated, so err on the side of not leaking a private club's
  // description/banner into an unauthenticated, publicly-fetchable image URL.
  if (club.isPrivate) {
    return {
      kind: 'club',
      title: club.name || 'Private Club on Lokips',
      description: 'This is a private club on Lokips.',
      image: null,
      badge: 'Private',
    };
  }

  return {
    kind: 'club',
    title: club.name || 'Club on Lokips',
    description: club.description ? truncate(club.description, 160) : 'Join this club on Lokips.',
    image: club.banner || club.avatar || null,
    badge: club.category || undefined,
    stats: [{ label: 'Members', value: formatCount(club.memberCount ?? 0) }],
  };
}
