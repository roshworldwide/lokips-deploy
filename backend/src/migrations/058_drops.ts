import type { Db } from '../db.js';
import type { Migration } from './helpers.js';

/**
 * Migration 058 — Drops (experimental; DROPS_ENABLED, on by default).
 *
 * Shipped first as 055 (main 5a51080). feat/event-tracking-v3 already owned
 * 055–057, so Drops moved here and the runner (index.ts) now applies any
 * missing version above 54 instead of skipping everything below the newest.
 *
 * Product contract: "Drops product contract" (PRODUCT.md in the Android/iOS
 * handoff). Short-lived photos and videos shown as rings: a person's own drops,
 * and drops posted into a time-boxed public event.
 *
 * `expires_at` is stamped on every row at write time so "live" is one indexed
 * comparison everywhere: a personal drop lives 24 hours, an event lives its
 * chosen 12/18/24/36/48 hours, and a drop inside an event takes the event's
 * expiry. Expired rows are not swept yet — reads simply stop returning them.
 *
 * A video over 59 seconds is stored ONCE and becomes several `drops` rows that
 * share `media_url` and differ by `start_sec`/`end_sec` (the clients play that
 * window). Nothing is transcoded.
 *
 * Likes and views are per (drop, user) rows so counts are exact and the owner
 * alone sees them; the ring's "unseen" is "a live drop with no view row of
 * mine".
 */
export const m058: Migration = {
  version: 58,
  name: 'drops',
  async up(db: Db): Promise<void> {
    // A database that ran this as 055 recorded version 55 for it. Give 55 back
    // to event-tracking's 055 — the tables already being here is the sign. On a
    // fresh database they aren't, so a real 055 is never touched.
    await db.exec(`DELETE FROM schema_version WHERE version = 55 AND to_regclass('public.drops') IS NOT NULL;`);
    await db.exec(`
      CREATE TABLE IF NOT EXISTS drop_events (
        id          text PRIMARY KEY,
        user_id     text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        name        text NOT NULL,
        cover_url   text NOT NULL,
        location    text NOT NULL,
        hours       integer NOT NULL,
        created_at  bigint NOT NULL,
        expires_at  bigint NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_drop_events_live ON drop_events (expires_at);

      CREATE TABLE IF NOT EXISTS drops (
        id          text PRIMARY KEY,
        user_id     text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        event_id    text REFERENCES drop_events(id) ON DELETE CASCADE,
        media_url   text NOT NULL,
        kind        text NOT NULL CHECK (kind IN ('photo', 'video')),
        start_sec   double precision NOT NULL DEFAULT 0,
        end_sec     double precision NOT NULL DEFAULT 0,
        created_at  bigint NOT NULL,
        expires_at  bigint NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_drops_user ON drops (user_id, expires_at);
      CREATE INDEX IF NOT EXISTS idx_drops_event ON drops (event_id, expires_at);

      CREATE TABLE IF NOT EXISTS drop_likes (
        drop_id     text NOT NULL REFERENCES drops(id) ON DELETE CASCADE,
        user_id     text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        created_at  bigint NOT NULL,
        PRIMARY KEY (drop_id, user_id)
      );

      CREATE TABLE IF NOT EXISTS drop_views (
        drop_id     text NOT NULL REFERENCES drops(id) ON DELETE CASCADE,
        user_id     text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        created_at  bigint NOT NULL,
        PRIMARY KEY (drop_id, user_id)
      );

      CREATE TABLE IF NOT EXISTS drop_replies (
        id          text PRIMARY KEY,
        drop_id     text NOT NULL REFERENCES drops(id) ON DELETE CASCADE,
        user_id     text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        body        text NOT NULL,
        created_at  bigint NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_drop_replies_drop ON drop_replies (drop_id, created_at);
    `);
  },
};
