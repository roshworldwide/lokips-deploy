/**
 * The bot badge (spec R2): bot accounts carry `isBot` / `botLabel` on user
 * objects, `authorIsBot` / `authorBotLabel` on posts and replies, and
 * `actorIsBot` / `actorBotLabel` on notifications. The fields are present only
 * for a bot while bot_settings.show_bot_badge is on — omitted otherwise, never
 * false or null — so the switch is a true hide on every client.
 *
 * The serializers are synchronous and run inside sync .map() callbacks, so the
 * setting is read from an in-process cache that a scoped onRequest hook on
 * /api/v1 (server.ts) refreshes: one single-row query per instance per TTL, a
 * no-op while fresh. A toggle reaches every instance within TTL_MS. On a read
 * failure the last known state stays; before the first read it is the schema
 * default (shown, "Automated"), so a failure never hides the badge.
 */
import { outsideTransaction } from '../db.js';
import { DEFAULT_BOT_BADGE_LABEL, loadSettings } from './store.js';

const TTL_MS = 30_000;

let state = { show: true, label: DEFAULT_BOT_BADGE_LABEL };
let loadedAt = 0;
let inflight: Promise<void> | null = null;

function load(): Promise<void> {
  return outsideTransaction(() => loadSettings())
    .then((s) => {
      state = { show: s.showBotBadge, label: s.badgeLabel };
    })
    .catch(() => {
      /* keep the last known state */
    })
    .finally(() => {
      loadedAt = Date.now();
      inflight = null;
    });
}

/**
 * Reload the badge settings when stale (or always, with `force`). Never rejects.
 * Only the first load and forced reloads are awaited; a stale cache is served
 * while it reloads in the background, so a slow database never holds up every
 * API request (including ones like /media redirects that never touch it).
 */
export async function refreshBotBadge(force = false): Promise<void> {
  if (force) {
    // Must read after the caller's write, not join a read that started before it.
    if (inflight) await inflight;
    inflight = load();
    await inflight;
    return;
  }
  if (Date.now() - loadedAt < TTL_MS) return;
  inflight ??= load();
  if (loadedAt === 0) await inflight;
}

function badgeLabel(isBot: unknown): string | null {
  return (isBot === 1 || isBot === true) && state.show ? state.label : null;
}

/** For user-shaped objects: publicUser, DM participants, block / mute lists. */
export function botBadge(isBot: unknown): { isBot?: true; botLabel?: string } {
  const label = badgeLabel(isBot);
  return label === null ? {} : { isBot: true, botLabel: label };
}

/** For posts and replies, next to authorName / authorHandle. */
export function authorBotBadge(isBot: unknown): { authorIsBot?: true; authorBotLabel?: string } {
  const label = badgeLabel(isBot);
  return label === null ? {} : { authorIsBot: true, authorBotLabel: label };
}

/** For notifications, resolved from actor_id when the list is read. */
export function actorBotBadge(isBot: unknown): { actorIsBot?: true; actorBotLabel?: string } {
  const label = badgeLabel(isBot);
  return label === null ? {} : { actorIsBot: true, actorBotLabel: label };
}
