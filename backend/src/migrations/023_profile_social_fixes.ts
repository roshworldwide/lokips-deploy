import type { Db } from '../db.js';
import type { Migration } from './helpers.js';

/**
 * Migration 023 — profile + social fixes batch (2026-07-27 issue list).
 *
 *  • users.pinned_post_id  — one pinned post per profile (issue 5). The client
 *    used to only fire a toast; nothing was ever stored.
 *  • users.birthday / skills_json — individual-profile fields the edit form
 *    collected but had nowhere to persist (issue 8).
 *  • post_reports          — "Report post" now records to the DB for the
 *    Lokips team, mirroring tool_reports (issue 7).
 *  • messages.deleted_for_everyone / deleted_for_json — WhatsApp-style
 *    delete-for-me vs delete-for-everyone (issue 12).
 *  • user_professional     — structured professional details (experience,
 *    education, skills, certifications…) powering Corporate View, plus the
 *    uploaded resume URL and AI parse status (issue 9).
 */
export const m023: Migration = {
  version: 23,
  name: 'profile_social_fixes',
  async up(db: Db): Promise<void> {
    await db.exec(`
      ALTER TABLE users ADD COLUMN IF NOT EXISTS pinned_post_id text;
      ALTER TABLE users ADD COLUMN IF NOT EXISTS birthday text;
      ALTER TABLE users ADD COLUMN IF NOT EXISTS skills_json text NOT NULL DEFAULT '[]';

      CREATE TABLE IF NOT EXISTS post_reports (
        id           bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
        post_id      text NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
        reporter_id  text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        reason       text NOT NULL,
        details      text,
        status       text NOT NULL DEFAULT 'open' CHECK(status IN ('open','reviewed','actioned','dismissed')),
        created_at   bigint NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_post_reports_post ON post_reports(post_id);
      CREATE INDEX IF NOT EXISTS idx_post_reports_status ON post_reports(status, created_at);

      ALTER TABLE messages ADD COLUMN IF NOT EXISTS deleted_for_everyone integer NOT NULL DEFAULT 0;
      ALTER TABLE messages ADD COLUMN IF NOT EXISTS deleted_for_json text NOT NULL DEFAULT '[]';

      CREATE TABLE IF NOT EXISTS user_professional (
        user_id        text PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
        resume_url     text,
        resume_name    text,
        parsed_at      bigint,
        data_json      text NOT NULL DEFAULT '{}',
        updated_at     bigint NOT NULL
      );
    `);
  },
};
