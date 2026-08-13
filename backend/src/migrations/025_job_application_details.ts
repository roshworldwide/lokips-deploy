import type { Db } from '../db.js';
import type { Migration } from './helpers.js';

/**
 * Migration 025 — job application answers (2026-08-11 client issue list).
 *
 *  • The apply forms on all three clients collect phone / current role / years
 *    of experience / expected salary / notice period / "why are you interested"
 *    — and every one of those was thrown away, because `POST /jobs/:id/apply`
 *    only ever persisted `cover_note` + `is_hot`. A publisher opening an
 *    applicant therefore had nothing to read.
 *
 *    The client's fix ("clicking an applicant must open their APPLICATION, not
 *    their profile") only means something if the application actually holds the
 *    answers, so they get real columns here. All nullable — historical rows
 *    genuinely don't have the data, and the forms mark most fields optional.
 *
 *  `cover_note` keeps its meaning (the free-text cover letter).
 */
export const m025: Migration = {
  version: 25,
  name: 'job_application_details',
  async up(db: Db): Promise<void> {
    await db.exec(`
      ALTER TABLE job_applications ADD COLUMN IF NOT EXISTS phone           text;
      ALTER TABLE job_applications ADD COLUMN IF NOT EXISTS applicant_role  text;
      ALTER TABLE job_applications ADD COLUMN IF NOT EXISTS experience      text;
      ALTER TABLE job_applications ADD COLUMN IF NOT EXISTS expected_salary text;
      ALTER TABLE job_applications ADD COLUMN IF NOT EXISTS notice_period   text;
      ALTER TABLE job_applications ADD COLUMN IF NOT EXISTS why_interested  text;
    `);
  },
};
