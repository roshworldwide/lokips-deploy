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
  const rand = Math.random().toString(16).slice(2, 14).padEnd(12, '0');
  return `${prefix}_${Date.now().toString(36)}_${rand}`;
}
