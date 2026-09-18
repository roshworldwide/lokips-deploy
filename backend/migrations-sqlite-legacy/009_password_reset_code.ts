import type { Migration } from './helpers.js';
import { addColumn } from './helpers.js';

export const m009PasswordResetCode: Migration = {
  version: 9,
  name: 'password_reset_code',
  up: (db) => {
    addColumn(db, 'password_resets', 'code', 'TEXT');
  },
};
