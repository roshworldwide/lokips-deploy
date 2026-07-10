import type { Migration } from './helpers.js';

/** Tool version submissions from collaborators (pending → approved/rejected). */
export const m011ToolVersions: Migration = {
  version: 11,
  name: 'tool_versions',
  up: (db) => {
    db.exec(`
      CREATE TABLE IF NOT EXISTS tool_versions (
        id           TEXT PRIMARY KEY,
        tool_id      TEXT NOT NULL REFERENCES tools(id) ON DELETE CASCADE,
        uploader_id  TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        version      TEXT NOT NULL,
        notes        TEXT,
        file_url     TEXT,
        status       TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','approved','rejected')),
        created_at   INTEGER NOT NULL,
        responded_at INTEGER
      );
      CREATE INDEX IF NOT EXISTS idx_tool_versions_tool ON tool_versions(tool_id, created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_tool_versions_uploader ON tool_versions(uploader_id, created_at DESC);
    `);
  },
};
