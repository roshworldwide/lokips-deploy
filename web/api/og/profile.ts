import { fetchProfile } from '../../lib/og/api.js';
import { ogImageResponse } from '../../lib/og/respond.js';

export const config = { runtime: 'edge' };

/** GET /api/og/profile?u=<username> → 1200×630 PNG preview card. */
export default async function handler(request: Request) {
  const { searchParams } = new URL(request.url);
  const username = searchParams.get('u');
  const entity = username ? await fetchProfile(username) : null;
  return ogImageResponse(entity);
}
