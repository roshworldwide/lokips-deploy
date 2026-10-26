import type { Db } from '../db.js';
import type { Migration } from './helpers.js';

/**
 * Migration 064 — Messages v2: what the iOS composer and chat (builds 51+)
 * send and read. The contract was taken from the client itself (no spec doc
 * survived), so each piece notes what it is for.
 *
 * messages
 *   `client_id`        the composer's idempotency key (a UUID per send). The
 *                      same sender + client_id answers the first message
 *                      again instead of storing a second one.
 *   `type`             text | image | video | voice | file | poll | gif |
 *                      drop_mention. NULL = a legacy message, whose kind the
 *                      clients infer from its columns as they always have.
 *   `media_id`         the message_media row an image/video/voice/file came from.
 *   `voice_json`       {durationSec, waveform[64]} for a voice note.
 *   `drop_mention_json` the drop a `drop_mention` message points at.
 *
 * message_media      one row per upload ticket (POST /messages/uploads). The
 *                    bytes arrive later on a signed PUT; the send attaches it.
 * message_polls / _options / _votes   a poll message and who chose what.
 * message_reactions  one emoji per person per message.
 *
 * conversations.request_from / request_status
 *   A "message request": the first message into a NEW conversation whose
 *   recipient does not follow the sender. NULL status = not a request, which
 *   is what every conversation from before this migration stays (grandfathered).
 *   pending → accepted (accept, a reply, or a follow-back) or declined.
 * conversation_participants.hidden_at
 *   Set when the recipient declines: the chat leaves their inbox until the
 *   requester writes again.
 */
export const m064: Migration = {
  version: 64,
  name: 'messages_v2',
  async up(db: Db): Promise<void> {
    await db.exec(`
      ALTER TABLE messages ADD COLUMN IF NOT EXISTS client_id text;
      ALTER TABLE messages ADD COLUMN IF NOT EXISTS type text;
      ALTER TABLE messages ADD COLUMN IF NOT EXISTS media_id text;
      ALTER TABLE messages ADD COLUMN IF NOT EXISTS voice_json text;
      ALTER TABLE messages ADD COLUMN IF NOT EXISTS drop_mention_json text;
      CREATE UNIQUE INDEX IF NOT EXISTS idx_messages_sender_client
        ON messages(sender_id, client_id) WHERE client_id IS NOT NULL;

      CREATE TABLE IF NOT EXISTS message_media (
        id              text PRIMARY KEY,
        user_id         text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        conversation_id text NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
        kind            text NOT NULL CHECK (kind IN ('image','video','voice','file')),
        content_type    text NOT NULL,
        size_bytes      bigint NOT NULL,
        name            text,
        storage_ref     text,
        status          text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','uploaded','attached')),
        scan_status     text NOT NULL DEFAULT 'clean' CHECK (scan_status IN ('pending','clean','removed')),
        message_id      text REFERENCES messages(id) ON DELETE SET NULL,
        created_at      bigint NOT NULL,
        expires_at      bigint NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_message_media_user ON message_media(user_id, created_at);
      CREATE INDEX IF NOT EXISTS idx_message_media_expiry ON message_media(status, expires_at);

      CREATE TABLE IF NOT EXISTS message_polls (
        message_id text PRIMARY KEY REFERENCES messages(id) ON DELETE CASCADE,
        question   text NOT NULL,
        multiple   boolean NOT NULL DEFAULT true,
        closed_at  bigint
      );
      CREATE TABLE IF NOT EXISTS message_poll_options (
        id         text PRIMARY KEY,
        message_id text NOT NULL REFERENCES messages(id) ON DELETE CASCADE,
        position   integer NOT NULL,
        text       text NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_message_poll_options_message ON message_poll_options(message_id, position);
      CREATE TABLE IF NOT EXISTS message_poll_votes (
        message_id text NOT NULL REFERENCES messages(id) ON DELETE CASCADE,
        option_id  text NOT NULL REFERENCES message_poll_options(id) ON DELETE CASCADE,
        user_id    text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        voted_at   bigint NOT NULL,
        PRIMARY KEY (option_id, user_id)
      );
      CREATE INDEX IF NOT EXISTS idx_message_poll_votes_message ON message_poll_votes(message_id, voted_at);

      CREATE TABLE IF NOT EXISTS message_reactions (
        message_id text NOT NULL REFERENCES messages(id) ON DELETE CASCADE,
        user_id    text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        emoji      text NOT NULL,
        created_at bigint NOT NULL,
        PRIMARY KEY (message_id, user_id)
      );

      ALTER TABLE conversations ADD COLUMN IF NOT EXISTS request_from text REFERENCES users(id) ON DELETE SET NULL;
      ALTER TABLE conversations ADD COLUMN IF NOT EXISTS request_status text;
      ALTER TABLE conversation_participants ADD COLUMN IF NOT EXISTS hidden_at bigint;
    `);
  },
};
