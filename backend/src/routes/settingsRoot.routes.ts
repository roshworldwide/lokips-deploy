/**
 * The Settings v2 routes that live outside `/me` (iOS builds 51+, all called
 * through `SettingsAPI`, so errors use its shape — see me.routes.ts):
 *
 *   POST /auth/reauth               "Confirm it's you"
 *   GET  /interests                 the grouped interests catalog
 *   GET  /legal/grievance-officer   IT Rules contact (only when configured)
 *   POST /support/problems          "Report a problem" → LKP-##### reference
 */
import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { randomInt } from 'node:crypto';
import { getDb } from '../db.js';
import { currentSessionId, currentUserId, requireUser } from '../auth/middleware.js';
import { verifyPassword } from '../auth/hash.js';
import { AppError } from '../lib/errors.js';
import { parseBody } from '../lib/validate.js';
import { makeId } from '../lib/paginate.js';
import { assertNotLocked, clearAttempts, LOGIN_RULE, recordAttempt, throttleKey } from '../lib/authThrottle.js';
import { grievanceOfficer, invalidValue, notAllowed, SettingsError } from '../lib/settings.js';
import { markPasswordStep, markReauthed, passwordStepFresh, reauthRequired } from '../lib/reauth.js';
import * as twoStep from '../lib/twoStep.js';
import { emailProvider } from '../providers/email.js';
import { settingsErrors } from './me.routes.js';

/**
 * Topic ids are today's interest titles, so picks made with the old chips
 * still show as selected (user_interests holds the titles).
 */
export const INTEREST_CATALOG = [
  {
    id: 'tech',
    title: 'Technology',
    topics: ['AI & ML', 'Web Dev', 'Mobile Dev', 'Data Science', 'DevOps', 'Security', 'Open Source', 'Blockchain', 'Technology'],
  },
  { id: 'business', title: 'Business & money', topics: ['Startups', 'Business', 'Finance'] },
  { id: 'creative', title: 'Creative', topics: ['Design', 'Photography', 'Gaming', 'Creative', 'Lifestyle'] },
  { id: 'learning', title: 'Learning & news', topics: ['Science', 'Education', 'News'] },
].map((g) => ({ id: g.id, title: g.title, topics: g.topics.map((t) => ({ id: t, title: t })) }));

const ReauthBody = z
  .object({
    password: z.string().max(200).optional(),
    totp: z.string().max(32).optional(),
    backupCode: z.string().max(64).optional(),
    provider: z.string().max(32).optional(),
    idToken: z.string().max(8192).optional(),
  })
  .strip();

const ProblemBody = z
  .object({
    category: z.enum(['not_working', 'account', 'drops', 'messages', 'payments', 'other']),
    description: z.string().max(4000),
    screenshotKey: z.string().max(2048).optional(),
    appVersion: z.string().max(64).optional(),
    platform: z.string().max(16).optional(),
    osVersion: z.string().max(32).optional(),
    device: z.string().max(64).optional(),
  })
  .strip();

const TICKET_TYPE: Record<string, string> = {
  not_working: 'bug',
  account: 'account',
  drops: 'bug',
  messages: 'bug',
  payments: 'billing',
  other: 'general',
};

const SUPPORT_INBOX = 'support@lokips.com';

const routes: FastifyPluginAsync = async (app) => {
  settingsErrors(app);

  // Password first; with two-step on, the code follows on the same session
  // (the app sends only {totp} or {backupCode}, no id). Success marks the
  // session, and the app re-sends the call that asked.
  app.post(
    '/auth/reauth',
    { preHandler: requireUser, config: { rateLimit: { max: 10, timeWindow: '1 minute' } } },
    async (req) => {
      const me = currentUserId(req);
      const sid = currentSessionId(req);
      if (!sid) throw reauthRequired();
      const body = parseBody(req, ReauthBody);
      const lockKey = throttleKey('reauth', me);
      await assertNotLocked(lockKey);
      // Every try is counted BEFORE it is checked (one atomic upsert), so a
      // burst of parallel guesses shares the same five tries.
      const spendTry = async () => {
        if ((await recordAttempt(lockKey, LOGIN_RULE)) > LOGIN_RULE.max) {
          throw new SettingsError(429, 'locked', 'Too many attempts. Try again in 15 minutes.');
        }
      };

      if (body.password !== undefined) {
        const row = (await getDb().prepare('SELECT password_hash FROM users WHERE id = ?').get(me)) as
          | { password_hash: string }
          | undefined;
        await spendTry();
        if (!row || !(await verifyPassword(body.password, row.password_hash))) {
          throw new SettingsError(401, 'wrong_password', "That password isn't right.");
        }
        if (await twoStep.isEnabled(me)) {
          await markPasswordStep(sid);
          return { challenge: 'two_step' };
        }
        await clearAttempts(lockKey);
        await markReauthed(sid);
        return { confirmed: true };
      }

      if (body.totp !== undefined || body.backupCode !== undefined) {
        if (!(await passwordStepFresh(sid))) throw notAllowed('Enter your password first.');
        await spendTry();
        const ok =
          body.totp !== undefined ? await twoStep.verifyCode(me, body.totp) : await twoStep.useBackupCode(me, body.backupCode!);
        if (!ok) throw new SettingsError(401, 'wrong_code', "That code didn't work.");
        await clearAttempts(lockKey);
        await markReauthed(sid);
        return { confirmed: true };
      }

      if (body.provider !== undefined) throw notAllowed('Confirming with a linked sign-in is not available yet.');
      throw invalidValue('password', 'Enter your password.');
    },
  );

  app.get('/interests', { preHandler: requireUser }, async () => INTEREST_CATALOG);

  app.get('/legal/grievance-officer', async () => {
    const officer = grievanceOfficer();
    if (!officer) throw new AppError(404, 'not_found', 'Not available.');
    return officer;
  });

  app.post(
    '/support/problems',
    { preHandler: requireUser, config: { rateLimit: { max: 5, timeWindow: '1 minute' } } },
    async (req) => {
      const me = currentUserId(req);
      const body = parseBody(req, ProblemBody);
      const description = body.description.trim();
      const length = [...description].length;
      if (length < 10 || length > 2000) throw invalidValue('description', 'Tell us what happened in 10–2000 characters.');
      // The app sends the URL `POST /uploads` answered.
      const screenshot = body.screenshotKey && /^https?:\/\//i.test(body.screenshotKey) ? body.screenshotKey : null;
      const db = getDb();
      const now = Date.now();
      let reference = '';
      for (let i = 0; i < 5 && !reference; i++) {
        const candidate = `LKP-${randomInt(10000, 100000)}`;
        try {
          await db
            .prepare(
              `INSERT INTO problem_reports (id, reference, user_id, category, description, screenshot_url, app_version, platform, os_version, device, created_at)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            )
            .run(
              makeId('prb'),
              candidate,
              me,
              body.category,
              description,
              screenshot,
              body.appVersion ?? null,
              body.platform ?? null,
              body.osVersion ?? null,
              body.device ?? null,
              now,
            );
          reference = candidate;
        } catch (err) {
          if ((err as { code?: string })?.code !== '23505') throw err;
        }
      }
      if (!reference) throw new Error('could not allocate a problem reference');

      // Into the support queue staff already work from.
      const details = [
        description,
        '',
        `Reference: ${reference}`,
        `Category: ${body.category}`,
        body.appVersion ? `App: ${body.appVersion}` : null,
        body.platform || body.osVersion ? `OS: ${[body.platform, body.osVersion].filter(Boolean).join(' ')}` : null,
        body.device ? `Device: ${body.device}` : null,
        screenshot ? `Screenshot: ${screenshot}` : null,
      ]
        .filter((l) => l !== null)
        .join('\n');
      await db
        .prepare('INSERT INTO support_tickets (id, user_id, type, subject, message, created_at) VALUES (?, ?, ?, ?, ?, ?)')
        .run(makeId('tkt'), me, TICKET_TYPE[body.category], `Problem report ${reference}`, details, now);
      void emailProvider()
        .send({ to: SUPPORT_INBOX, subject: `[problem] ${reference} · ${body.category}`, text: `User ${me}\n\n${details}` })
        .catch((err: unknown) => req.log.error({ err }, 'problem report email failed'));
      return { reference };
    },
  );
};

export default routes;
