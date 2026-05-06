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

export function makeId(prefix: string): string {
  // 12 random hex chars + ms timestamp keeps IDs sortable and short.
  const rand = Math.random().toString(16).slice(2, 14).padEnd(12, '0');
  return `${prefix}_${Date.now().toString(36)}_${rand}`;
}
