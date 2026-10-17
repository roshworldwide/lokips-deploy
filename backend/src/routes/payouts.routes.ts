import type { FastifyPluginAsync } from 'fastify';
import { trackServer } from '../lib/analytics/track.js';
import { v3Enabled } from '../lib/notifications/engine.js';
import { renderOrEmpty } from '../lib/notifications/render.js';
import { z } from 'zod';
import { getDb } from '../db.js';
import { currentUserId, requireUser } from '../auth/middleware.js';
import { BadRequest } from '../lib/errors.js';
import { parseBody } from '../lib/validate.js';
import { makeId } from '../lib/paginate.js';
import { encryptField, maskAccount, maskPan } from '../lib/crypto.js';
import { pushTo } from '../lib/pushNotify.js';

const RequestPayoutBody = z
  .object({ amount: z.number().int().min(100).max(10_000_000) })
  .strict();

const SaveBankingBody = z
  .object({
    holderName: z.string().min(1).max(160),
    accountNumber: z.string().min(5).max(40),
    ifsc: z.string().min(5).max(20),
    bankName: z.string().min(1).max(160),
    pan: z.string().max(20).optional(),
    upiId: z.string().max(80).optional(),
  })
  .strict();

const routes: FastifyPluginAsync = async (app) => {
  app.get('/me', { preHandler: requireUser }, async (req) => {
    const userId = currentUserId(req);
    const rows = (await getDb()
      .prepare('SELECT * FROM payouts WHERE user_id = ? ORDER BY requested_at DESC LIMIT 100')
      .all(userId)) as any[];
    return {
      payouts: rows.map((r) => ({
        id: r.id,
        amount: r.amount,
        status: r.status,
        requestedAt: r.requested_at,
        completedAt: r.completed_at ?? null,
        bankName: r.bank_name,
        accountLast4: r.account_last4,
      })),
    };
  });

  app.post('/request', { preHandler: requireUser }, async (req, reply) => {
    const userId = currentUserId(req);
    const body = parseBody(req, RequestPayoutBody);
    const db = getDb();
    const banking = (await db
      .prepare('SELECT bank_name, account_last4 FROM banking_details WHERE user_id = ?')
      .get(userId)) as { bank_name: string; account_last4: string } | undefined;
    if (!banking) throw BadRequest('add banking details before requesting a payout');
    const id = makeId('pay');
    const now = Date.now();
    await db.prepare(
      'INSERT INTO payouts (id, user_id, amount, status, requested_at, bank_name, account_last4) VALUES (?, ?, ?, ?, ?, ?, ?)',
    ).run(id, userId, body.amount, 'processing', now, banking.bank_name, banking.account_last4);
    trackServer('payout_requested', userId, { amount: body.amount }, req);
    // Payout requested (copy deck v2 §8) — capped/cooldown'd as category
    // 'money', not transactional: it isn't in the explicit transactional list
    // (receipts/password-reset/welcome/tool-boost/api-error).
    // The v3 engine sends this type from its own trigger. Firing both would
    // push the same event twice during the rollout, so the v2 path runs
    // only while the engine is off.
    if (!v3Enabled()) {
      void pushTo(userId, {
        title: renderOrEmpty('tx_payout_processing', 'A').title,
        body: `₹${body.amount} 3-5 din me account me. Nachne ka time.`,
        type: 'payout_requested',
        category: 'money',
        route: 'wallet/payouts',
      });
    }
    reply.code(201);
    return {
      payout: {
        id,
        amount: body.amount,
        status: 'processing',
        requestedAt: now,
        completedAt: null,
        bankName: banking.bank_name,
        accountLast4: banking.account_last4,
      },
    };
  });

  app.get('/banking', { preHandler: requireUser }, async (req) => {
    const userId = currentUserId(req);
    const row = (await getDb()
      .prepare('SELECT * FROM banking_details WHERE user_id = ?')
      .get(userId)) as any | undefined;
    if (!row) return { banking: null };
    // SECURITY: never return the full account number. `accountNumber` carries a
    // masked value only; the full number is write-only (stored AES-256-GCM).
    return {
      banking: {
        holderName: row.holder_name,
        accountNumber: maskAccount(row.account_last4),
        accountLast4: row.account_last4,
        ifsc: row.ifsc,
        bankName: row.bank_name,
        pan: maskPan(row.pan),
        upiId: row.upi_id ?? null,
        verified: !!row.verified,
      },
    };
  });

  app.post('/banking', { preHandler: requireUser }, async (req) => {
    const userId = currentUserId(req);
    const body = parseBody(req, SaveBankingBody);
    const last4 = body.accountNumber.slice(-4);
    // Encrypt PII at rest (AES-256-GCM). last4 stays plaintext for display/masking.
    const encAccount = encryptField(body.accountNumber);
    const encPan = body.pan ? encryptField(body.pan) : null;
    await getDb()
      .prepare(
        `INSERT INTO banking_details (user_id, holder_name, account_number, account_last4, ifsc, bank_name, pan, upi_id, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(user_id) DO UPDATE SET
           holder_name    = excluded.holder_name,
           account_number = excluded.account_number,
           account_last4  = excluded.account_last4,
           ifsc           = excluded.ifsc,
           bank_name      = excluded.bank_name,
           pan            = excluded.pan,
           upi_id         = excluded.upi_id,
           updated_at     = excluded.updated_at`,
      )
      .run(userId, body.holderName, encAccount, last4, body.ifsc, body.bankName, encPan, body.upiId ?? null, Date.now());
    return { ok: true };
  });
};

export default routes;
