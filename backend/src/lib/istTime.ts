/** Shared IST clock constant — India-only product, no per-user timezone column.
 *  Used by both lib/campaigns.ts (send-hour slots) and lib/pushNotify.ts (quiet
 *  hours), factored out here so neither has to import the other. */
export const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

/** Hour-of-day in IST (0-23) for a given epoch ms. */
export function istHour(now: number = Date.now()): number {
  return new Date(now + IST_OFFSET_MS).getUTCHours();
}
