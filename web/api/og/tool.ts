import { fetchTool } from '../../lib/og/api.js';
import { ogImageResponse } from '../../lib/og/respond.js';

export const config = { runtime: 'edge' };

/** GET /api/og/tool?id=<toolId|slug> → 1200×630 PNG preview card. */
export default async function handler(request: Request) {
  const { searchParams } = new URL(request.url);
  const id = searchParams.get('id');
  const entity = id ? await fetchTool(id) : null;
  return ogImageResponse(entity);
}
