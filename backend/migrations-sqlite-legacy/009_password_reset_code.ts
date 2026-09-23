import type { Migration } from './helpers.js';
import { addColumn } from './helpers.js';

/**
 * Add a 6-digit `code` to password_resets so the in-app reset UI (enter-code →
 * new-password) works alongside the emailed reset link (which carries the token).
 */
export const m009PasswordResetCode: Migration = {
  version: 9,
  name: 'password_reset_code',
  up: (db) => {
    addColumn(db, 'password_resets', 'code', 'TEXT');
  },
};
