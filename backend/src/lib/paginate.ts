/**
 * Cursor pagination helpers. The cursor is an opaque string of the form
 * `<createdAt>_<id>`. Encoded in base64url so callers treat it as opaque.
 */

export function encodeCursor(createdAt: number, id: string): string {
  return Buffer.from(`${createdAt}_${id}`, 'utf8').toString('base64url');
}

export function decodeCursor(c?: string): { createdAt: number; id: string } | null {
  if (!c) return null;
  try {
    const raw = Buffer.from(c, 'base64url').toString('utf8');
    const idx = raw.indexOf('_');
    if (idx < 0) return null;
    const createdAt = Number(raw.slice(0, idx));
    const id = raw.slice(idx + 1);
    if (!Number.isFinite(createdAt) || !id) return null;
    return { createdAt, id };
  } catch {
    return null;
  }
}

/**
 * Cursor for the PERSONALIZED feed, which is ordered by
 * `(tier ASC, created_at DESC, id DESC)` — see `GET /feed`. The extra leading
 * `tier` component is what makes the three priority tiers paginate as one
 * stable keyset stream instead of three independently-sliced lists.
 *
 * Format: base64url(`<tier>|<createdAt>_<id>`). A legacy two-part cursor
 * (`<createdAt>_<id>`, minted before personalization) still decodes — with
 * `tier: null` — so in-flight clients keep paging instead of erroring.
 */
export function encodeFeedCursor(tier: number, createdAt: number, id: string): string {
  return Buffer.from(`${tier}|${createdAt}_${id}`, 'utf8').toString('base64url');
}

export function decodeFeedCursor(c?: string): { tier: number | null; createdAt: number; id: string } | null {
  if (!c) return null;
  try {
    const raw = Buffer.from(c, 'base64url').toString('utf8');
    const bar = raw.indexOf('|');
    if (bar < 0) {
      const legacy = decodeCursor(c);
      return legacy ? { tier: null, ...legacy } : null;
    }
    const tier = Number(raw.slice(0, bar));
    const rest = raw.slice(bar + 1);
    const idx = rest.indexOf('_');
    if (idx < 0) return null;
    const createdAt = Number(rest.slice(0, idx));
    const id = rest.slice(idx + 1);
    if (!Number.isFinite(tier) || !Number.isFinite(createdAt) || !id) return null;
    return { tier, createdAt, id };
  } catch {
    return null;
  }
}

export function makeId(prefix: string): string {
  // 12 random hex chars + ms timestamp keeps IDs sortable and short.
  const rand = Math.random().toString(16).slice(2, 14).padEnd(12, '0');
  return `${prefix}_${Date.now().toString(36)}_${rand}`;
}
