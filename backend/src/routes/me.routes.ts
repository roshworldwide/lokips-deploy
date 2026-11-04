import QRCode from 'qrcode';
/**
 * Settings v2 and account self-service — `/me/*`, called by the iOS Settings
 * screen (builds 51+, `SettingsAPI.swift`).
 *
 * Errors here are shaped for that client: the reason code goes in `error`
 * (and `code`), e.g. `401 {"error":"reauth_required"}`. A plain 401 from this
 * client signs the person out, so only a dead session answers that way. See
 * lib/settings.ts `settingsErrorBody`.
 *
 * Gated (answers `reauth_required` without a recent "Confirm it's you"):
 * email-change, two-step setup / backup-codes / turn off, passkey options /
 * register / delete, identity delete, exports and the export link.
 */
import type { FastifyInstance, FastifyPluginAsync, FastifyReply } from 'fastify';
import { z } from 'zod';
import { createHash, randomInt } from 'node:crypto';
import { getDb } from '../db.js';
import { currentSessionId, currentUserId, requireUser } from '../auth/middleware.js';
import { AppError } from '../lib/errors.js';
import { parseBody, parseParams, parseQuery } from '../lib/validate.js';
import { makeId } from '../lib/paginate.js';
import {
  applyChanges,
  invalidValue,
  notAllowed,
  readValues,
  setStoredValue,
  settingsErrorBody,
  SettingsError,
  supportedList,
  validTimeZone,
} from '../lib/settings.js';
import { requireReauth } from '../lib/reauth.js';
import { isProvider, linkIdentity, listIdentities, providerEnabled, unlinkIdentity, verifyIdToken } from '../lib/identities.js';
import * as twoStep from '../lib/twoStep.js';
import { listPasskeys, registrationOptions, verifyRegistration } from '../lib/appPasskeys.js';
import { describeDevice } from '../lib/userAgent.js';
import { downloadLink, latestExport, maskEmail, requestExport, verifyLink } from '../lib/dataExport.js';
import { openPrivateObject } from '../lib/storage.js';
import { revokeAllSessions, revokeSession } from '../lib/sessions.js';
import { emailProvider } from '../providers/email.js';
import { env } from '../env.js';
import { apiOrigin } from './messages.routes.js';

const SESSION_LIFETIME_MS = 60 * 24 * 60 * 60 * 1000; // the JWT's 60 days
const iso = (ms: unknown) => (ms == null ? null : new Date(Number(ms)).toISOString());

/** Routes for the SettingsAPI client answer errors in its shape. */
export function settingsErrors(app: FastifyInstance): void {
  app.setErrorHandler((err, _req, reply) => {
    const status = (err as { statusCode?: number }).statusCode ?? 500;
    if (status === 429) {
      const message = err instanceof AppError ? err.message : 'Too many attempts. Try again later.';
      return reply.code(429).send({ statusCode: 429, error: 'locked', code: 'locked', message });
    }
    if (err instanceof AppError && err.statusCode < 500) {
      return reply.code(err.statusCode).send(settingsErrorBody(err));
    }
    if (status < 500) {
      const code = status === 400 ? 'invalid_value' : (err as { code?: string }).code ?? 'error';
      return reply.code(status).send({ statusCode: status, error: code, code, message: err.message });
    }
    // A 5xx goes to the /api/v1 handler (cache mode when the database is down,
    // and no internals in the body).
    throw err;
  });
}

// ─── Settings document ───────────────────────────────────────────────────────

export async function standing(userId: string, now = Date.now()): Promise<'good' | 'limited' | 'at_risk'> {
  const rows = (await getDb()
    .prepare(
      `SELECT kind FROM account_strikes
        WHERE user_id = ? AND created_at > ? AND (expires_at IS NULL OR expires_at > ?)
          AND COALESCE(appeal_result, '') <> 'upheld_for_user'`,
    )
    .all(userId, now - 90 * 24 * 60 * 60 * 1000, now)) as { kind: string }[];
  if (rows.some((r) => r.kind === 'feature_limit')) return 'limited';
  if (rows.length >= 3) return 'at_risk';
  return 'good';
}

async function summaries(userId: string, now = Date.now()) {
  const db = getDb();
  const count = async (sql: string, ...args: unknown[]) =>
    Number(((await db.prepare(sql).get(...args)) as { n: number | string }).n);
  const u = (await db.prepare('SELECT subscription_tier, is_verified FROM users WHERE id = ?').get(userId)) as
    | { subscription_tier: string; is_verified: number }
    | undefined;
  const lists = (await db
    .prepare('SELECT list, COUNT(*) AS n FROM user_lists WHERE user_id = ? GROUP BY list')
    .all(userId)) as { list: string; n: number | string }[];
  const listCount = (name: string) => Number(lists.find((l) => l.list === name)?.n ?? 0);
  return {
    two_step: (await twoStep.isEnabled(userId)) ? 'on' : 'off',
    passkeys: await count('SELECT COUNT(*) AS n FROM passkeys WHERE user_id = ?', userId),
    sessions: await count(
      'SELECT COUNT(*) AS n FROM sessions WHERE user_id = ? AND revoked_at IS NULL AND created_at > ?',
      userId,
      now - SESSION_LIFETIME_MS,
    ),
    identities: (await listIdentities(userId)).map((i) => i.provider),
    plan: u?.subscription_tier ?? 'free',
    verification: u?.is_verified === 1 ? 'verified' : 'not_verified',
    lists: {
      close_friends: listCount('close_friends'),
      drops_hidden: listCount('drops_hidden'),
      restricted: listCount('restricted'),
      blocked: await count('SELECT COUNT(*) AS n FROM user_blocks WHERE blocker_id = ?', userId),
      muted: await count('SELECT COUNT(*) AS n FROM user_mutes WHERE muter_id = ?', userId),
    },
    muted_words: await count(
      'SELECT COUNT(*) AS n FROM muted_words WHERE user_id = ? AND (expires_at IS NULL OR expires_at > ?)',
      userId,
      now,
    ),
    interests: await count('SELECT COUNT(*) AS n FROM user_interests WHERE user_id = ?', userId),
    account_status: await standing(userId, now),
  };
}

export async function settingsAnswer(userId: string) {
  const { values, timeZone } = await readValues(userId);
  return {
    values,
    supported: supportedList(),
    summaries: await summaries(userId),
    ...(timeZone ? { timeZone } : {}),
  };
}

// ─── Schemas ─────────────────────────────────────────────────────────────────

const PatchSettingsBody = z
  .object({ changes: z.record(z.unknown()).default({}), timeZone: z.string().max(64).optional() })
  .strip();
const IdParam = z.object({ id: z.string().min(1).max(128) }).strict();
const CodeBody = z.object({ code: z.string().min(1).max(32) }).strip();
const EmailChangeBody = z.object({ newEmail: z.string().trim().max(254) }).strip();
const AppealBody = z.object({ text: z.string().max(5000) }).strip();
const MutedWordBody = z
  .object({
    text: z.string().max(500),
    duration: z.enum(['forever', '24h', '7d', '30d']).default('forever'),
    scope: z.array(z.enum(['posts', 'message_requests'])).max(2).optional(),
  })
  .strip();
const MutedWordPatch = z
  .object({
    duration: z.enum(['forever', '24h', '7d', '30d']).optional(),
    scope: z.array(z.enum(['posts', 'message_requests'])).max(2).optional(),
  })
  .strip();
const ListParam = z.object({ list: z.enum(['close_friends', 'drops_hidden', 'restricted']) }).strict();
const ListMemberParam = z
  .object({ list: z.enum(['close_friends', 'drops_hidden', 'restricted']), userId: z.string().min(1).max(128) })
  .strict();
const ProviderParam = z.object({ provider: z.string().min(1).max(32) }).strict();
const DownloadQuery = z.object({ exp: z.coerce.number().int(), sig: z.string().max(128) }).strict();

const DURATION_MS: Record<string, number | null> = {
  forever: null,
  '24h': 24 * 60 * 60 * 1000,
  '7d': 7 * 24 * 60 * 60 * 1000,
  '30d': 30 * 24 * 60 * 60 * 1000,
};
const MUTED_WORDS_MAX = 200;
const EMAIL_CODE_TTL_MS = 15 * 60 * 1000;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const hashCode = (code: string) => createHash('sha256').update(`email-change:${code}`).digest('hex');

// ─── Routes ──────────────────────────────────────────────────────────────────

const routes: FastifyPluginAsync = async (app) => {
  settingsErrors(app);

  // ── Settings ──────────────────────────────────────────────────────────────

  app.get('/settings', { preHandler: requireUser }, async (req) => settingsAnswer(currentUserId(req)));

  // A partial merge; the answer is the whole document (the app replaces its
  // values, supported and summaries with it).
  app.patch('/settings', { preHandler: requireUser }, async (req) => {
    const me = currentUserId(req);
    const body = parseBody(req, PatchSettingsBody);
    if (body.timeZone !== undefined && !validTimeZone(body.timeZone)) throw invalidValue('timeZone', 'Unknown time zone.');
    await applyChanges(me, body.changes, body.timeZone);
    return settingsAnswer(me);
  });

  // ── Sessions ──────────────────────────────────────────────────────────────

  app.get('/sessions', { preHandler: requireUser }, async (req) => {
    const me = currentUserId(req);
    const sid = currentSessionId(req);
    const rows = (await getDb()
      .prepare(
        `SELECT id, user_agent, created_at, last_seen_at FROM sessions
          WHERE user_id = ? AND revoked_at IS NULL AND created_at > ?
          ORDER BY last_seen_at DESC`,
      )
      .all(me, Date.now() - SESSION_LIFETIME_MS)) as { id: string; user_agent: string | null; created_at: number; last_seen_at: number }[];
    return rows
      .map((r) => {
        const { device, app: client } = describeDevice(r.user_agent);
        return {
          id: r.id,
          current: r.id === sid,
          ...(device ? { device } : {}),
          ...(client ? { app: client } : {}),
          lastActiveAt: iso(r.last_seen_at ?? r.created_at),
        };
      })
      .sort((a, b) => Number(b.current) - Number(a.current));
  });

  // Logging other devices out doesn't ask for the password.
  app.delete('/sessions/:id', { preHandler: requireUser }, async (req) => {
    const me = currentUserId(req);
    const { id } = parseParams(req, IdParam);
    const row = (await getDb().prepare('SELECT user_id FROM sessions WHERE id = ?').get(id)) as { user_id: string } | undefined;
    if (!row || row.user_id !== me) throw new AppError(404, 'not_found', 'That device is not logged in.');
    await revokeSession(id);
    return { ok: true };
  });

  app.post('/sessions/revoke-others', { preHandler: requireUser }, async (req) => {
    await revokeAllSessions(currentUserId(req), currentSessionId(req));
    return { ok: true };
  });

  // ── Two-step verification ─────────────────────────────────────────────────

  app.get('/two-step', { preHandler: requireUser }, async (req) => twoStep.status(currentUserId(req)));

  app.post('/two-step/setup', { preHandler: requireUser }, async (req) => {
    const me = currentUserId(req);
    await requireReauth(req);
    const u = (await getDb().prepare('SELECT username FROM users WHERE id = ?').get(me)) as { username: string };
    const setup = await twoStep.beginSetup(me, u.username);
    // The app draws the code itself from `qrModules` (rows of 0/1); `qrSvg` is for web.
    const qr = QRCode.create(setup.otpauthUrl, { errorCorrectionLevel: 'M' });
    const size = qr.modules.size;
    const qrModules = Array.from({ length: size }, (_, y) =>
      Array.from({ length: size }, (_, x) => (qr.modules.get(y, x) ? '1' : '0')).join(''),
    );
    const qrSvg = await QRCode.toString(setup.otpauthUrl, { type: 'svg', errorCorrectionLevel: 'M', margin: 4 });
    return { ...setup, qrModules, qrSvg };
  });

  // Not gated: the reauth from setup covers the time to type the code.
  app.post(
    '/two-step/confirm',
    { preHandler: requireUser, config: { rateLimit: { max: 10, timeWindow: '1 minute' } } },
    async (req) => {
      const me = currentUserId(req);
      const { code } = parseBody(req, CodeBody);
      const codes = await twoStep.confirmSetup(me, code.trim());
      if (!codes) throw new SettingsError(401, 'wrong_code', "That code didn't work.");
      return { backupCodes: codes };
    },
  );

  app.post('/two-step/backup-codes', { preHandler: requireUser }, async (req) => {
    const me = currentUserId(req);
    await requireReauth(req);
    const codes = await twoStep.regenerateBackupCodes(me);
    if (!codes) throw notAllowed('Two-step verification is off.');
    return { backupCodes: codes };
  });

  app.delete('/two-step', { preHandler: requireUser }, async (req) => {
    const me = currentUserId(req);
    await requireReauth(req);
    await twoStep.disable(me);
    return { ok: true };
  });

  // ── Passkeys ──────────────────────────────────────────────────────────────

  app.get('/passkeys', { preHandler: requireUser }, async (req) => listPasskeys(currentUserId(req)));

  app.post('/passkeys/options', { preHandler: requireUser }, async (req) => {
    const me = currentUserId(req);
    await requireReauth(req);
    const u = (await getDb().prepare('SELECT id, username, name FROM users WHERE id = ?').get(me)) as {
      id: string;
      username: string;
      name: string;
    };
    return registrationOptions(u);
  });

  // Answers the saved passkey (with its id): the app decodes it.
  app.post('/passkeys', { preHandler: requireUser }, async (req) => {
    const me = currentUserId(req);
    await requireReauth(req);
    const { device } = describeDevice(req.headers['user-agent'] as string | undefined);
    const saved = await verifyRegistration(me, req.body as never, device ?? 'Passkey');
    if (!saved) throw invalidValue('passkey', "Couldn't save this passkey.");
    return saved;
  });

  app.delete('/passkeys/:id', { preHandler: requireUser }, async (req) => {
    const me = currentUserId(req);
    await requireReauth(req);
    const { id } = parseParams(req, IdParam);
    const res = await getDb().prepare('DELETE FROM passkeys WHERE id = ? AND user_id = ?').run(id, me);
    if (res.changes === 0) throw new AppError(404, 'not_found', 'That passkey was not found.');
    return { ok: true };
  });

  // ── Email change ──────────────────────────────────────────────────────────

  app.post(
    '/email-change',
    { preHandler: requireUser, config: { rateLimit: { max: 5, timeWindow: '1 minute' } } },
    async (req) => {
      const me = currentUserId(req);
      await requireReauth(req);
      const newEmail = parseBody(req, EmailChangeBody).newEmail.toLowerCase();
      if (!EMAIL_RE.test(newEmail)) throw invalidValue('newEmail', 'Enter a valid email address.');
      const db = getDb();
      const taken = await db.prepare('SELECT id FROM users WHERE email = ? AND id <> ?').get(newEmail, me);
      if (taken) throw new SettingsError(409, 'email_taken', 'This email is already used by another account.');
      const cur = (await db.prepare('SELECT email FROM users WHERE id = ?').get(me)) as { email: string };
      if (cur.email.toLowerCase() === newEmail) throw invalidValue('newEmail', 'That is already your email.');
      const code = String(randomInt(100000, 1000000));
      const now = Date.now();
      await db
        .prepare(
          `INSERT INTO email_changes (user_id, new_email, code_hash, attempts, expires_at, created_at) VALUES (?, ?, ?, 0, ?, ?)
           ON CONFLICT (user_id) DO UPDATE SET new_email = EXCLUDED.new_email, code_hash = EXCLUDED.code_hash,
             attempts = 0, expires_at = EXCLUDED.expires_at, created_at = EXCLUDED.created_at`,
        )
        .run(me, newEmail, hashCode(code), now + EMAIL_CODE_TTL_MS, now);
      try {
        await emailProvider().send({
          to: newEmail,
          subject: 'Confirm your new Lokips email',
          text: `Your Lokips code is ${code}. It expires in 15 minutes.\n\nIf you didn't ask to change your email, you can ignore this.`,
        });
      } catch (err) {
        req.log.error({ err }, 'email-change code failed to send');
      }
      return env.NODE_ENV !== 'production' ? { ok: true, devCode: code } : { ok: true };
    },
  );

  app.post(
    '/email-change/confirm',
    { preHandler: requireUser, config: { rateLimit: { max: 10, timeWindow: '1 minute' } } },
    async (req) => {
      const me = currentUserId(req);
      const code = parseBody(req, CodeBody).code.trim();
      const db = getDb();
      const row = (await db.prepare('SELECT * FROM email_changes WHERE user_id = ?').get(me)) as
        | { new_email: string; code_hash: string; attempts: number; expires_at: number }
        | undefined;
      if (!row || Number(row.expires_at) < Date.now()) throw invalidValue('code', 'That code has expired. Ask for a new one.');
      if (row.code_hash !== hashCode(code)) {
        if (row.attempts + 1 >= 5) await db.prepare('DELETE FROM email_changes WHERE user_id = ?').run(me);
        else await db.prepare('UPDATE email_changes SET attempts = attempts + 1 WHERE user_id = ?').run(me);
        throw new SettingsError(401, 'wrong_code', "That code didn't work.");
      }
      const old = (await db.prepare('SELECT email FROM users WHERE id = ?').get(me)) as { email: string };
      try {
        await db.transaction(async () => {
          await db
            .prepare('UPDATE users SET email = ?, email_verified = 1, email_verified_at = ?, updated_at = ? WHERE id = ?')
            .run(row.new_email, Date.now(), Date.now(), me);
          await db.prepare('DELETE FROM email_changes WHERE user_id = ?').run(me);
        })();
      } catch (err) {
        if ((err as { code?: string })?.code === '23505') {
          throw new SettingsError(409, 'email_taken', 'This email is already used by another account.');
        }
        throw err;
      }
      // The old address hears about it, in case it wasn't the owner.
      void emailProvider()
        .send({
          to: old.email,
          subject: 'Your Lokips email was changed',
          text: `The email on your Lokips account was changed to ${maskEmail(row.new_email)}. If this wasn't you, reset your password straight away.`,
        })
        .catch(() => {});
      return { ok: true };
    },
  );

  // ── Your data ─────────────────────────────────────────────────────────────

  app.get('/exports/latest', { preHandler: requireUser }, async (req) => {
    const me = currentUserId(req);
    const last = await latestExport(me);
    const email = ((await getDb().prepare('SELECT email FROM users WHERE id = ?').get(me)) as { email: string }).email;
    if (!last || last.status === 'failed' || last.status === 'expired') return { status: 'none' };
    if (last.status === 'ready' && last.expires_at != null && Number(last.expires_at) < Date.now()) return { status: 'none' };
    return {
      status: last.status,
      ...(last.ready_at ? { readyAt: iso(last.ready_at) } : {}),
      ...(last.expires_at ? { expiresAt: iso(last.expires_at) } : {}),
      emailMasked: maskEmail(email),
    };
  });

  app.post('/exports', { preHandler: requireUser }, async (req) => {
    const me = currentUserId(req);
    await requireReauth(req);
    if (!(await requestExport(me))) throw new SettingsError(429, 'locked', 'You can request one download a day.');
    return { ok: true, status: 'preparing' };
  });

  app.post('/exports/latest/link', { preHandler: requireUser }, async (req) => {
    const me = currentUserId(req);
    await requireReauth(req);
    const last = await latestExport(me);
    if (!last || last.status !== 'ready' || (last.expires_at != null && Number(last.expires_at) < Date.now())) {
      throw new AppError(404, 'not_found', 'There is no download ready.');
    }
    return downloadLink(last, apiOrigin(req));
  });

  // The link opens in Safari, outside the app: the signature is the credential.
  app.get('/exports/download/:id', async (req, reply: FastifyReply) => {
    const { id } = parseParams(req, IdParam);
    const { exp, sig } = parseQuery(req, DownloadQuery);
    if (!verifyLink(id, exp, sig)) throw new AppError(403, 'forbidden', 'This link has expired.');
    const row = (await getDb().prepare(`SELECT storage_ref FROM data_exports WHERE id = ? AND status = 'ready'`).get(id)) as
      | { storage_ref: string | null }
      | undefined;
    const obj = row?.storage_ref ? await openPrivateObject(row.storage_ref) : null;
    if (!obj) throw new AppError(404, 'not_found', 'This download is no longer available.');
    reply.header('Content-Type', 'application/zip');
    reply.header('Content-Disposition', 'attachment; filename="lokips-data.zip"');
    if (obj.length != null) reply.header('Content-Length', String(obj.length));
    return reply.send(obj.stream);
  });

  // ── Linked sign-ins (none exist on the server yet) ────────────────────────

  app.get('/identities', { preHandler: requireUser }, async (req) => listIdentities(currentUserId(req)));
  app.post('/identities/:provider', { preHandler: requireUser }, async (req) => {
    const { provider } = parseParams(req, ProviderParam);
    if (!isProvider(provider) || !providerEnabled(provider)) throw notAllowed('Linking this sign-in is not available.');
    const { idToken } = parseBody(req, z.object({ idToken: z.string().min(20).max(4096) }).strict());
    const verified = await verifyIdToken(provider, idToken);
    if (!verified) throw new AppError(400, 'invalid_token', 'That sign-in could not be verified. Try again.');
    const result = await linkIdentity(currentUserId(req), provider, verified);
    if (result === 'taken') throw new AppError(409, 'identity_taken', 'That account is already linked to another Lokips account.');
    return { ok: true, identities: await listIdentities(currentUserId(req)) };
  });
  app.delete('/identities/:provider', { preHandler: requireUser }, async (req) => {
    await requireReauth(req);
    const { provider } = parseParams(req, ProviderParam);
    if (!isProvider(provider) || !(await unlinkIdentity(currentUserId(req), provider))) {
      throw new AppError(404, 'not_found', 'That sign-in is not linked.');
    }
    return { ok: true };
  });

  // ── Account status ────────────────────────────────────────────────────────

  app.get('/account-status', { preHandler: requireUser }, async (req) => {
    const me = currentUserId(req);
    const now = Date.now();
    const rows = (await getDb()
      .prepare(
        `SELECT * FROM account_strikes WHERE user_id = ? AND created_at > ? ORDER BY created_at DESC`,
      )
      .all(me, now - 365 * 24 * 60 * 60 * 1000)) as {
      id: string;
      kind: string;
      rule: string;
      content_preview: string | null;
      created_at: number;
      appeal_state: string;
      appeal_until: number | null;
      appeal_result: string | null;
    }[];
    const s = await standing(me, now);
    return {
      standing: s,
      explanation:
        s === 'good'
          ? "Your account is in good standing. Nothing you've shared recently goes against our rules."
          : s === 'limited'
            ? 'Some features are limited because of a recent decision about your account.'
            : 'Several recent decisions went against your account. More could limit what you can do.',
      items: rows.map((r) => ({
        id: r.id,
        kind: r.kind,
        rule: r.rule,
        createdAt: iso(r.created_at),
        ...(r.content_preview ? { contentPreview: r.content_preview } : {}),
        appeal: {
          state:
            r.appeal_state === 'available' && r.appeal_until != null && Number(r.appeal_until) < now ? 'closed' : r.appeal_state,
          ...(r.appeal_until ? { until: iso(r.appeal_until) } : {}),
          reviewDays: 7,
          result: r.appeal_result,
        },
      })),
    };
  });

  app.post('/account-status/:id/appeal', { preHandler: requireUser }, async (req) => {
    const me = currentUserId(req);
    const { id } = parseParams(req, IdParam);
    const text = parseBody(req, AppealBody).text.trim();
    if (text.length === 0 || [...text].length > 1000) throw invalidValue('text', 'Tell us why, in up to 1000 characters.');
    const db = getDb();
    const r = (await db.prepare('SELECT appeal_state, appeal_until FROM account_strikes WHERE id = ? AND user_id = ?').get(id, me)) as
      | { appeal_state: string; appeal_until: number | null }
      | undefined;
    if (!r) throw new AppError(404, 'not_found', 'That decision was not found.');
    if (r.appeal_state !== 'available' || (r.appeal_until != null && Number(r.appeal_until) < Date.now())) {
      throw notAllowed('This decision can no longer be appealed.');
    }
    await db
      .prepare(`UPDATE account_strikes SET appeal_state = 'pending', appeal_text = ?, appealed_at = ? WHERE id = ?`)
      .run(text, Date.now(), id);
    return { ok: true, reviewDays: 7 };
  });

  // ── Contacts (none are stored; switching sync off is what remains) ────────

  app.delete('/contacts', { preHandler: requireUser }, async (req) => {
    await setStoredValue(currentUserId(req), 'ai.contacts_sync', false);
    return { ok: true };
  });

  // ── Muted words ───────────────────────────────────────────────────────────

  type MutedRow = { id: string; text: string; scope_json: string; expires_at: number | null };
  const MUTED_COLS = 'id, text, scope_json, expires_at';

  function mutedWordJson(r: MutedRow) {
    let scope: string[] = ['posts'];
    try {
      scope = JSON.parse(r.scope_json) as string[];
    } catch {
      /* default */
    }
    return { id: r.id, text: r.text, expiresAt: iso(r.expires_at), scope };
  }

  /** One of the caller's muted words, or 404 (it can be deleted or expire mid-request). */
  async function mutedWord(id: string, me: string) {
    const r = (await getDb().prepare(`SELECT ${MUTED_COLS} FROM muted_words WHERE id = ? AND user_id = ?`).get(id, me)) as
      | MutedRow
      | undefined;
    if (!r) throw new AppError(404, 'not_found', 'That word is not muted.');
    return mutedWordJson(r);
  }

  app.get('/muted-words', { preHandler: requireUser }, async (req) => {
    const me = currentUserId(req);
    const db = getDb();
    await db.prepare('DELETE FROM muted_words WHERE user_id = ? AND expires_at IS NOT NULL AND expires_at <= ?').run(me, Date.now());
    const rows = (await db
      .prepare(`SELECT ${MUTED_COLS} FROM muted_words WHERE user_id = ? ORDER BY created_at DESC`)
      .all(me)) as MutedRow[];
    return rows.map(mutedWordJson);
  });

  app.post('/muted-words', { preHandler: requireUser }, async (req) => {
    const me = currentUserId(req);
    const body = parseBody(req, MutedWordBody);
    const text = body.text.trim().toLowerCase();
    if (text.length === 0 || [...text].length > 50) throw invalidValue('text', 'A muted word is 1–50 characters.');
    const scope = body.scope && body.scope.length > 0 ? [...new Set(body.scope)] : ['posts'];
    const db = getDb();
    const now = Date.now();
    const ttl = DURATION_MS[body.duration];
    const expiresAt = ttl == null ? null : now + ttl;
    // Already muted: the newest choice wins, no duplicate.
    const refresh = async (id: string) => {
      await db.prepare('UPDATE muted_words SET scope_json = ?, expires_at = ? WHERE id = ?').run(JSON.stringify(scope), expiresAt, id);
      return mutedWord(id, me);
    };
    const existing = (await db.prepare('SELECT id FROM muted_words WHERE user_id = ? AND text = ?').get(me, text)) as
      | { id: string }
      | undefined;
    if (existing) return refresh(existing.id);
    const n = Number(((await db.prepare('SELECT COUNT(*) AS n FROM muted_words WHERE user_id = ?').get(me)) as { n: number }).n);
    if (n >= MUTED_WORDS_MAX) throw invalidValue('text', `You can mute up to ${MUTED_WORDS_MAX} words.`);
    const id = makeId('mw');
    try {
      await db
        .prepare('INSERT INTO muted_words (id, user_id, text, scope_json, expires_at, created_at) VALUES (?, ?, ?, ?, ?, ?)')
        .run(id, me, text, JSON.stringify(scope), expiresAt, now);
    } catch (err) {
      // The same word added twice at once: answer the one that won.
      if ((err as { code?: string })?.code !== '23505') throw err;
      const winner = (await db.prepare('SELECT id FROM muted_words WHERE user_id = ? AND text = ?').get(me, text)) as { id: string };
      return refresh(winner.id);
    }
    return mutedWord(id, me);
  });

  app.patch('/muted-words/:id', { preHandler: requireUser }, async (req) => {
    const me = currentUserId(req);
    const { id } = parseParams(req, IdParam);
    const body = parseBody(req, MutedWordPatch);
    const db = getDb();
    const row = await db.prepare('SELECT 1 FROM muted_words WHERE id = ? AND user_id = ?').get(id, me);
    if (!row) throw new AppError(404, 'not_found', 'That word is not muted.');
    if (body.scope) {
      const scope = body.scope.length > 0 ? [...new Set(body.scope)] : ['posts'];
      await db.prepare('UPDATE muted_words SET scope_json = ? WHERE id = ?').run(JSON.stringify(scope), id);
    }
    if (body.duration) {
      const ttl = DURATION_MS[body.duration];
      await db.prepare('UPDATE muted_words SET expires_at = ? WHERE id = ?').run(ttl == null ? null : Date.now() + ttl, id);
    }
    return mutedWord(id, me);
  });

  app.delete('/muted-words/:id', { preHandler: requireUser }, async (req) => {
    const me = currentUserId(req);
    const { id } = parseParams(req, IdParam);
    await getDb().prepare('DELETE FROM muted_words WHERE id = ? AND user_id = ?').run(id, me);
    return { ok: true };
  });

  // ── People lists ──────────────────────────────────────────────────────────

  // The whole list (the app loads one page and searches it locally).
  app.get('/lists/:list', { preHandler: requireUser }, async (req) => {
    const me = currentUserId(req);
    const { list } = parseParams(req, ListParam);
    const rows = (await getDb()
      .prepare(
        `SELECT u.id, u.name, u.username, u.avatar_url, u.is_verified, u.subscription_tier
           FROM user_lists l JOIN users u ON u.id = l.member_id
          WHERE l.user_id = ? AND l.list = ? AND u.deleted_at IS NULL
          ORDER BY l.created_at DESC`,
      )
      .all(me, list)) as { id: string; name: string; username: string; avatar_url: string | null; is_verified: number; subscription_tier: string }[];
    const origin = apiOrigin(req);
    return {
      people: rows.map((r) => ({
        id: r.id,
        name: r.name || r.username,
        handle: r.username,
        avatarUrl: r.avatar_url ? (r.avatar_url.startsWith('/') ? `${origin}${r.avatar_url}` : r.avatar_url) : null,
        isVerified: r.is_verified === 1,
        plan: r.subscription_tier ?? 'free',
      })),
      cursor: null,
    };
  });

  // Nobody is told they were added or removed.
  app.put('/lists/:list/:userId', { preHandler: requireUser }, async (req) => {
    const me = currentUserId(req);
    const { list, userId } = parseParams(req, ListMemberParam);
    if (userId === me) throw invalidValue('userId', "You can't add yourself.");
    const db = getDb();
    if (!(await db.prepare('SELECT 1 FROM users WHERE id = ? AND deleted_at IS NULL').get(userId))) {
      throw new AppError(404, 'not_found', 'That account was not found.');
    }
    await db
      .prepare('INSERT INTO user_lists (user_id, list, member_id, created_at) VALUES (?, ?, ?, ?) ON CONFLICT DO NOTHING')
      .run(me, list, userId, Date.now());
    return { ok: true };
  });

  app.delete('/lists/:list/:userId', { preHandler: requireUser }, async (req) => {
    const me = currentUserId(req);
    const { list, userId } = parseParams(req, ListMemberParam);
    await getDb().prepare('DELETE FROM user_lists WHERE user_id = ? AND list = ? AND member_id = ?').run(me, list, userId);
    return { ok: true };
  });

  // ── Actions ───────────────────────────────────────────────────────────────

  // Nothing is stored for "not interested" yet, so there is nothing to reset.
  app.delete('/feed/not-interested', { preHandler: requireUser }, async () => ({ ok: true }));

  // Posts carry no location, so the job finishes at once with 0.
  app.post('/posts/remove-location', { preHandler: requireUser }, async (req) => {
    const me = currentUserId(req);
    const id = makeId('job');
    const now = Date.now();
    await getDb()
      .prepare(`INSERT INTO user_jobs (id, user_id, kind, status, count, created_at, finished_at) VALUES (?, ?, 'remove_location', 'done', 0, ?, ?)`)
      .run(id, me, now, now);
    return { jobId: id };
  });

  app.get('/jobs/:id', { preHandler: requireUser }, async (req) => {
    const me = currentUserId(req);
    const { id } = parseParams(req, IdParam);
    const row = (await getDb().prepare('SELECT status, count FROM user_jobs WHERE id = ? AND user_id = ?').get(id, me)) as
      | { status: string; count: number | null }
      | undefined;
    if (!row) throw new AppError(404, 'not_found', 'That job was not found.');
    return { status: row.status, count: row.count };
  });

  // ── Your reports (last 90 days) ───────────────────────────────────────────

  app.get('/reports', { preHandler: requireUser }, async (req) => {
    const me = currentUserId(req);
    const since = Date.now() - 90 * 24 * 60 * 60 * 1000;
    const db = getDb();
    const status = (s: string) =>
      s === 'actioned' ? 'action_taken' : s === 'dismissed' || s === 'reviewed' ? 'no_violation' : 'in_review';
    const posts = (await db
      .prepare(
        `SELECT r.id, r.reason, r.status, r.created_at, u.username
           FROM post_reports r JOIN posts p ON p.id = r.post_id JOIN users u ON u.id = p.user_id
          WHERE r.reporter_id = ? AND r.created_at > ?`,
      )
      .all(me, since)) as { id: number; reason: string; status: string; created_at: number; username: string }[];
    const drops = (await db
      .prepare(
        `SELECT r.id, r.reason, r.status, r.created_at, u.username
           FROM drop_reports r LEFT JOIN users u ON u.id = r.author_id
          WHERE r.reporter_id = ? AND r.created_at > ?`,
      )
      .all(me, since)) as { id: string; reason: string; status: string; created_at: number; username: string | null }[];
    const label = (r: string) => r.replace(/_/g, ' ').replace(/^\w/, (c) => c.toUpperCase());
    return [
      ...posts.map((r) => ({
        id: `post_${r.id}`,
        target: 'post',
        targetLabel: `A post by @${r.username}`,
        reason: label(r.reason),
        createdAt: iso(r.created_at),
        status: status(r.status),
      })),
      ...drops.map((r) => ({
        id: r.id,
        target: 'drop',
        targetLabel: r.username ? `A drop by @${r.username}` : 'A drop',
        reason: label(r.reason),
        createdAt: iso(r.created_at),
        status: status(r.status),
      })),
    ].sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
  });

  // ── Plan and verification ─────────────────────────────────────────────────

  app.get('/subscription', { preHandler: requireUser }, async (req) => {
    const me = currentUserId(req);
    const u = (await getDb()
      .prepare('SELECT subscription_tier, subscription_started_at, apple_original_transaction_id, apple_expires_at FROM users WHERE id = ?')
      .get(me)) as {
      subscription_tier: string;
      subscription_started_at: number | null;
      apple_original_transaction_id: string | null;
      apple_expires_at: number | null;
    };
    if (!u || u.subscription_tier === 'free') return { plan: 'free', status: 'none', invoices: [] };
    const now = Date.now();
    const apple = !!u.apple_original_transaction_id;
    const expires = u.apple_expires_at == null ? null : Number(u.apple_expires_at);
    return {
      plan: u.subscription_tier,
      status: expires == null || expires > now ? 'active' : 'ending',
      ...(apple && expires ? { renewsAt: iso(expires) } : {}),
      store: apple ? 'apple' : 'web',
      ...(apple ? {} : { manageUrl: `${env.APP_BASE_URL.replace(/\/$/, '')}/premium` }),
      invoices: [],
    };
  });

  app.get('/verification', { preHandler: requireUser }, async (req) => {
    const u = (await getDb().prepare('SELECT is_verified, verified_at FROM users WHERE id = ?').get(currentUserId(req))) as {
      is_verified: number;
      verified_at: number | null;
    };
    return u.is_verified === 1 ? { state: 'verified', ...(u.verified_at ? { since: iso(u.verified_at) } : {}) } : { state: 'not_verified' };
  });
};

export default routes;
