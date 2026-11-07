import type { Db } from '../db.js';
import type { Migration } from './helpers.js';
import { addColumn } from './helpers.js';

/**
 * Migration 068 - the Drops lifecycle events.
 *
 * Drops are never deleted when they expire (the feed just filters on `expires_at`), so nothing
 * runs at the moment one ends. `lib/dropLifecycle.ts` sweeps instead, and these flags are how it
 * emits `drop_expired` and `drop_event_ended` exactly once. Everything already expired when this
 * runs is marked done: old history is not replayed into the event stream.
 */
export const m068: Migration = {
  version: 68,
  name: 'drop_lifecycle_tracking',
  async up(db: Db): Promise<void> {
    await addColumn(db, 'drops', 'expiry_tracked', 'boolean NOT NULL DEFAULT false');
    await addColumn(db, 'drop_events', 'end_tracked', 'boolean NOT NULL DEFAULT false');
    const now = Date.now();
    await db.prepare('UPDATE drops SET expiry_tracked = true WHERE expires_at < ?').run(now);
    await db.prepare('UPDATE drop_events SET end_tracked = true WHERE expires_at < ?').run(now);
    await db.exec(`
      CREATE INDEX IF NOT EXISTS idx_drops_untracked_expiry ON drops (expires_at) WHERE NOT expiry_tracked;
      CREATE INDEX IF NOT EXISTS idx_drop_events_untracked_end ON drop_events (expires_at) WHERE NOT end_tracked;
    `);
  },
};
