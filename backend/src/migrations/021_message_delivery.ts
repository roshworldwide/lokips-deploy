import type { Db } from '../db.js';
import type { Migration } from './helpers.js';

/**
 * Migration 021 — WhatsApp-style delivery receipts for DMs.
 *
 * `conversation_participants.last_delivered_at` is bumped whenever a
 * participant's client fetches the conversation (inbox poll or open thread) —
 * the closest polling-architecture analogue of "the message reached their
 * device". The sender derives the tick state per message:
 *   read     — messages.read_at IS NOT NULL          → two blue ticks
 *   delivered— created_at <= other's last_delivered_at → two grey ticks
 *   sent     — otherwise                              → one grey tick
 */
export const m021: Migration = {
  version: 21,
  name: 'message_delivery_receipts',
  async up(db: Db): Promise<void> {
    await db.exec(`
      ALTER TABLE conversation_participants
        ADD COLUMN IF NOT EXISTS last_delivered_at bigint NOT NULL DEFAULT 0;
    `);
  },
};
