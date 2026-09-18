import type { Migration } from './helpers.js';
import { encryptField, isEncrypted } from '../lib/crypto.js';

export const m003EncryptBanking: Migration = {
  version: 3,
  name: 'encrypt_banking_pii',
  up: (db) => {
    const rows = db
      .prepare('SELECT user_id, account_number, pan FROM banking_details')
      .all() as { user_id: string; account_number: string; pan: string | null }[];
    if (rows.length === 0) return;
    const upd = db.prepare(
      'UPDATE banking_details SET account_number = ?, pan = ? WHERE user_id = ?',
    );
    for (const r of rows) {
      const acct = isEncrypted(r.account_number) ? r.account_number : encryptField(r.account_number);
      const pan = r.pan == null ? null : isEncrypted(r.pan) ? r.pan : encryptField(r.pan);
      upd.run(acct, pan, r.user_id);
    }
  },
};
