/**
 * Has this user published a Corporate View?
 *
 * Lokips social must look 100% social until the user has actually put
 * professional content behind Corporate View: a parsed resume, or a saved
 * document with at least one of experience / education / skills. Every
 * `PUT /professional/me` is an explicit save, so "saved content" is the
 * publish signal — there is no separate draft state on the server.
 */
import { getDb } from '../db.js';

export async function isCvPublished(userId: string): Promise<boolean> {
  const row = (await getDb()
    .prepare('SELECT resume_name, data_json FROM user_professional WHERE user_id = ?')
    .get(userId)) as { resume_name: string | null; data_json: string } | undefined;
  if (!row) return false;
  if (row.resume_name) return true;
  try {
    const d = JSON.parse(row.data_json) as { experiences?: unknown[]; education?: unknown[]; skills?: unknown[] };
    return Boolean(d.experiences?.length || d.education?.length || d.skills?.length);
  } catch {
    return false;
  }
}
