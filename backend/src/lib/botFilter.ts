/**
 * Bot activity stays out of analytics (spec R3 / §10): creator analytics,
 * campaign audiences, platform totals. It does NOT touch what users see —
 * like / reply counts, notifications, threads, search and trending treat bot
 * content exactly like anyone else's (§15).
 */

/** SQL fragment: the row joined as `alias` is a real (non-bot) account. */
export function humanSql(alias = 'u'): string {
  return `COALESCE(${alias}.is_bot, 0) = 0`;
}
