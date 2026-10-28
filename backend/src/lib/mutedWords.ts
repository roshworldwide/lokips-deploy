/**
 * Muted words (Settings → Muted words, iOS builds 51+) as ILIKE patterns.
 *
 * `posts` hides matching posts from the feeds; `message_requests` hides
 * message requests whose messages match. The feed also takes the words the
 * app sends from its own on-device list (`?muted=`, one per line).
 */
import { getDb } from '../db.js';
import { safeParse } from './serializers.js';

export async function mutedWordPatterns(
  viewer: string | null,
  scope: 'posts' | 'message_requests',
  sent?: string,
): Promise<string[]> {
  const words = new Set<string>();
  for (const w of (sent ?? '').split('\n').slice(0, 50)) {
    const t = w.trim().toLowerCase().slice(0, 60);
    if (t) words.add(t);
  }
  if (viewer) {
    // Every feed and inbox load reads this: a missing table (a migration that
    // didn't run) means no stored words, never a failed feed.
    let rows: { text: string; scope_json: string }[] = [];
    try {
      rows = (await getDb()
        .prepare('SELECT text, scope_json FROM muted_words WHERE user_id = ? AND (expires_at IS NULL OR expires_at > ?) LIMIT 200')
        .all(viewer, Date.now())) as { text: string; scope_json: string }[];
    } catch (err) {
      if ((err as { code?: string })?.code !== '42P01') throw err;
    }
    for (const r of rows) {
      if ((safeParse<string[]>(r.scope_json) ?? ['posts']).includes(scope)) words.add(r.text.toLowerCase());
    }
  }
  return [...words].map((w) => `%${w.replace(/[\\%_]/g, (c) => `\\${c}`)}%`);
}
