const RAW = (import.meta.env.VITE_CORPORATE_VIEW_URL as string | undefined)?.trim();

export const CORPORATE_VIEW_BASE: string = (RAW && RAW.length > 0
  ? RAW
  : 'https://corporateview.skywork.website'
).replace(/\/+$/, '');

export function corporateViewUrl(username: string): string {
  return `${CORPORATE_VIEW_BASE}/${encodeURIComponent(username.replace(/^@/, ''))}`;
}
