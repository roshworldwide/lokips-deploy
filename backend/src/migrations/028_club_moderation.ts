import type { Db } from '../db.js';
import type { Migration } from './helpers.js';

/**
 * Migration 028 — club moderation + club-owned content.
 *
 * Every club-admin control on web (`ClubAdminDashboard.tsx`) and Android
 * (`ClubAdminScreen.kt`) except approve/deny/promote was a client-side stub:
 * mute/ban/remove printed a toast, "Club rules" and announcements lived in
 * `localStorage` / an in-memory list, transfer-ownership and delete-club did
 * nothing, and the Reports tab had no way to LIST what had been reported
 * (`POST /clubs/:id/posts/:postId/report` wrote rows nobody could read).
 * Android's source says so outright — "No ban endpoint — remove locally",
 * "No announcements endpoint — in-memory only" — so two admins never saw the
 * same club state and nothing survived a reload.
 *
 * This migration gives those controls real storage:
 *
 *  • `clubs.rules`                 — the Rules tab's text, was localStorage.
 *  • `club_members.muted_until`    — epoch millis; a muted member may read the
 *                                    club but cannot post into it. NULL/past =
 *                                    not muted, so "unmute" is a single write.
 *  • `club_members.banned_at` / `banned_by`
 *                                  — who/when, for the audit the ban dialog
 *                                    promises ("they won't be able to rejoin").
 *                                    The `status = 'banned'` enum value already
 *                                    existed in the baseline schema and was
 *                                    never written by any route.
 *  • `club_announcements`          — owner/admin posts pinned to the club's
 *                                    Announcements tab.
 *  • `club_post_reports.status`    — reports are a queue, not an append-only
 *    + `resolved_at`/`resolved_by`/`resolution`
 *                                    log: the Reports tab dismisses them or
 *                                    acts (delete post / ban author) and both
 *                                    admins must then see it gone.
 */
export const m028: Migration = {
  version: 28,
  name: 'club_moderation',
  async up(db: Db): Promise<void> {
    await db.exec(`
      ALTER TABLE clubs ADD COLUMN IF NOT EXISTS rules text NOT NULL DEFAULT '';

      ALTER TABLE club_members ADD COLUMN IF NOT EXISTS muted_until bigint;
      ALTER TABLE club_members ADD COLUMN IF NOT EXISTS banned_at   bigint;
      ALTER TABLE club_members ADD COLUMN IF NOT EXISTS banned_by   text REFERENCES users(id) ON DELETE SET NULL;

      CREATE TABLE IF NOT EXISTS club_announcements (
        id         text PRIMARY KEY,
        club_id    text NOT NULL REFERENCES clubs(id) ON DELETE CASCADE,
        author_id  text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        content    text NOT NULL,
        created_at bigint NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_club_announcements_club
        ON club_announcements(club_id, created_at DESC);

      ALTER TABLE club_post_reports ADD COLUMN IF NOT EXISTS status      text NOT NULL DEFAULT 'open';
      ALTER TABLE club_post_reports ADD COLUMN IF NOT EXISTS resolved_at bigint;
      ALTER TABLE club_post_reports ADD COLUMN IF NOT EXISTS resolved_by text REFERENCES users(id) ON DELETE SET NULL;
      ALTER TABLE club_post_reports ADD COLUMN IF NOT EXISTS resolution  text;
      CREATE INDEX IF NOT EXISTS idx_club_post_reports_open
        ON club_post_reports(club_id, status, created_at DESC);
    `);
  },
};
