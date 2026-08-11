/**
 * Corporate View — the standalone page that renders a user's structured
 * professional details (experience, education, skills, certifications…).
 *
 * Configurable so the host can move without a code change: set
 * `VITE_CORPORATE_VIEW_URL` to the production subdomain
 * (e.g. https://corporateview.lokips.com) when DNS is ready. Falls back to the
 * current preview deployment.
 */
const RAW = (import.meta.env.VITE_CORPORATE_VIEW_URL as string | undefined)?.trim();

export const CORPORATE_VIEW_BASE: string = (RAW && RAW.length > 0
  ? RAW
  : 'https://corporateview.skywork.website'
).replace(/\/+$/, '');

/** Public Corporate View URL for a username. */
export function corporateViewUrl(username: string): string {
  return `${CORPORATE_VIEW_BASE}/${encodeURIComponent(username.replace(/^@/, ''))}`;
}
