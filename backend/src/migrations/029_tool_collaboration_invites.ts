import type { Db } from '../db.js';
import type { Migration } from './helpers.js';

/**
 * Migration 029 — owner-initiated collaboration invites.
 *
 * `tool_collaboration_requests` only ever modelled one direction: someone asks
 * the owner for access. But both clients also offer the reverse — the web's
 * `CollaborationRequestModal` has an `invite` mode (its own comment: "'invite'
 * mode has no backend endpoint yet — just surface to the parent") and
 * Android's `CollaborationScreen` renders an owner-only "Invite Collaborator"
 * button. Neither did anything.
 *
 * `invited_by` is what distinguishes the two on the same table, and it decides
 * WHO gets to answer: a request is accepted by the tool owner, an invite by
 * the person invited. NULL = a plain request, i.e. every existing row.
 */
export const m029: Migration = {
  version: 29,
  name: 'tool_collaboration_invites',
  async up(db: Db): Promise<void> {
    await db.exec(`
      ALTER TABLE tool_collaboration_requests
        ADD COLUMN IF NOT EXISTS invited_by text REFERENCES users(id) ON DELETE SET NULL;
      CREATE INDEX IF NOT EXISTS idx_tool_collab_invitee
        ON tool_collaboration_requests(requester_id, status);
    `);
  },
};
