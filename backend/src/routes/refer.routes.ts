import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { getDb } from '../db.js';
import { currentUserId, requireUser } from '../auth/middleware.js';
import { BadRequest, Conflict, NotFound } from '../lib/errors.js';
import { parseBody, parseParams } from '../lib/validate.js';
import { verifyIntegrityToken } from '../lib/playIntegrity.js';
import {
  noteFriendProgress,
  campaign,
  campaignEnded,
  ClaimRefused,
  claimFor,
  diwaliUpload,
  drawAndClaim,
  eligibility,
  giftsFor,
  inviteCodeFor,
  inviteUrlFor,
  iso,
  joiningProgress,
  person,
  serializeClaim,
  serializeGifts,
  userByInviteCode,
} from '../lib/refer.js';

/**
 * Refer & User Fest — Part C of `Lokips_Refer_Android_Pack`, registered only
 * when REFER_ENABLED. Migration 070; the rules are in `lib/refer.ts`.
 *
 *   GET  /refer                   { firstName, joining, diwali, fest }  the hub's three cards
 *   GET  /refer/joining           the Joining gift page
 *   GET  /refer/diwali            the Diwali Gift page
 *   POST /refer/:campaign/claim   draw and claim; `Idempotency-Key` required
 *   POST /refer/device            204 always — the Play Integrity verdict
 *   GET  /invites/:code           { inviter } — public, who is behind a code
 *
 * The contract is `android/.../data/model/Refer.kt`, field for field: these
 * screens shipped on 4 Nov 2026 against this API before it existed, and two
 * mobile builds already read these shapes. Dates are ISO-8601 strings (the app
 * parses them with `Instant.parse`), URLs are null and never `''`, and the
 * client computes nothing — `canClaim`, `reason` and `chanceLabel` are all
 * worded here and printed verbatim.
 *
 * Everything except `GET /invites/:code` requires a session.
 */

const CampaignParam = z.object({ campaign: z.enum(['joining', 'diwali']) }).strict();
const CodeParam = z.object({ code: z.string().trim().min(1).max(64) }).strict();

/**
 * The app sends `integrityToken` and `androidIdHash` as explicit nulls when it
 * has neither (Play Integrity unavailable on the handset), so `.nullish()`
 * rather than `.optional()` — `.strict()` would otherwise 400 a request the
 * app is right to send.
 */
const DeviceBody = z
  .object({
    platform: z.enum(['android', 'ios']).default('android'),
    integrityToken: z.string().max(8192).nullish(),
    androidIdHash: z.string().max(128).nullish(),
    /** SHA-256 of an id the iOS app keeps in the keychain, which outlives a reinstall. */
    iosDeviceHash: z.string().max(128).nullish(),
  })
  .strict();

/** "Priya Sharma" → "Priya". The hub greets people by it. */
const firstNameOf = (name: string): string | null => name.trim().split(/\s+/)[0] || null;

const routes: FastifyPluginAsync = async (app) => {
  // ─── The hub ──────────────────────────────────────────────────────────────
  app.get('/refer', { preHandler: requireUser }, async (req) => {
    const userId = currentUserId(req);
    const now = Date.now();
    const db = getDb();

    const me = (await db.prepare('SELECT name FROM users WHERE id = ?').get(userId)) as
      | { name: string }
      | undefined;

    const progress = await joiningProgress(userId);
    const joiningElig = await eligibility(userId, 'joining', now);
    const joiningClaim = await claimFor(userId, 'joining');

    const diwali = await campaign('diwali');
    const ended = diwali ? campaignEnded(diwali, now) : true;
    const diwaliClaim = await claimFor(userId, 'diwali');
    /**
     * The card goes once the campaign is over for someone who did not claim —
     * there is nothing left for them to do with it. Someone who *did* claim
     * keeps it, because the card is where their gift is.
     */
    const diwaliVisible = !!diwali && diwali.active === 1 && (!ended || !!diwaliClaim);

    let diwaliCard: Record<string, unknown> | null = null;
    if (diwaliVisible) {
      const { upload, likes } = await diwaliUpload(userId);
      const elig = await eligibility(userId, 'diwali', now);
      diwaliCard = {
        visible: true,
        endsAt: iso(diwali.ends_at),
        hasUpload: !!upload,
        likes: likes.length,
        target: elig.target,
        canClaim: elig.canClaim,
        claim: await serializeClaim(diwaliClaim),
        gifts: serializeGifts(await giftsFor('diwali')),
      };
    }

    return {
      firstName: me ? firstNameOf(me.name) : null,
      joining: {
        joined: progress.joined.length,
        followed: progress.followed.length,
        target: joiningElig.target,
        canClaim: joiningElig.canClaim,
        claim: await serializeClaim(joiningClaim),
        gifts: serializeGifts(await giftsFor('joining')),
      },
      // Null and `visible: false` mean the same thing to the client; null is
      // the smaller answer when there is nothing to say.
      diwali: diwaliCard,
      fest: { comingSoon: true },
    };
  });

  // ─── A5. Joining gift ─────────────────────────────────────────────────────
  app.get('/refer/joining', { preHandler: requireUser }, async (req) => {
    const userId = currentUserId(req);
    const { joined, followed } = await joiningProgress(userId);
    const elig = await eligibility(userId, 'joining');
    // Minted on first read of this page — it is the only screen that shows it.
    const code = await inviteCodeFor(userId);
    return {
      inviteCode: code,
      inviteUrl: inviteUrlFor(code),
      target: elig.target,
      joined: joined.map(person),
      followed: followed.map(person),
      gifts: serializeGifts(await giftsFor('joining')),
      canClaim: elig.canClaim,
      reason: elig.reason,
      claim: await serializeClaim(await claimFor(userId, 'joining')),
    };
  });

  // ─── A6. Diwali Gift ──────────────────────────────────────────────────────
  app.get('/refer/diwali', { preHandler: requireUser }, async (req) => {
    const userId = currentUserId(req);
    const now = Date.now();
    const c = await campaign('diwali');
    const { upload, likes } = await diwaliUpload(userId);
    const elig = await eligibility(userId, 'diwali', now);
    return {
      startsAt: iso(c?.starts_at ?? null),
      endsAt: iso(c?.ends_at ?? null),
      // The app never decides this from the phone's clock — it is
      // user-settable and this one gates a prize.
      ended: c ? !c.active || campaignEnded(c, now) : true,
      upload,
      likes: likes.map(person),
      target: elig.target,
      gifts: serializeGifts(await giftsFor('diwali')),
      canClaim: elig.canClaim,
      reason: elig.reason,
      claim: await serializeClaim(await claimFor(userId, 'diwali')),
    };
  });

  // ─── C6. Claim ────────────────────────────────────────────────────────────
  /**
   * The `Idempotency-Key` is made once by the app when the "Your gift" pop-up
   * opens and reused on every retry of that pop-up, so the same key must
   * always return the same gift. Without the header we cannot promise that, so
   * we refuse rather than draw — a claim that cannot be retried safely is
   * worse than one that did not happen.
   *
   * A refusal is 409 on purpose: the app treats any 4xx as final (close the
   * pop-up, reload, show the message) and 5xx or a network error as "retry
   * with the same key".
   */
  app.post('/refer/:campaign/claim', { preHandler: requireUser }, async (req) => {
    const userId = currentUserId(req);
    const { campaign: campaignId } = parseParams(req, CampaignParam);
    const key = String(req.headers['idempotency-key'] ?? '').trim();
    if (!key || key.length > 128) throw BadRequest('Idempotency-Key header is required');

    try {
      return await serializeClaim(await drawAndClaim(userId, campaignId, key));
    } catch (e) {
      if (e instanceof ClaimRefused) throw Conflict(e.message);
      throw e;
    }
  });

  // ─── C4. Device check ─────────────────────────────────────────────────────
  /**
   * 204 whether the verdict passed or not, and we never say which: telling the
   * app would tell a phone farm exactly what to defeat. The app shows nothing
   * either way and has nothing to retry — a failure here only means this
   * account will not count as someone's referral, which the Refer page's own
   * `reason` already explains.
   */
  app.post('/refer/device', { preHandler: requireUser }, async (req, reply) => {
    const userId = currentUserId(req);
    const body = parseBody(req, DeviceBody);
    // One column for the phone, on either platform: `refer_devices.android_id_hash`.
    const hash = body.androidIdHash ?? body.iosDeviceHash ?? null;
    const verdict = await verifyIntegrityToken(body.integrityToken, body.androidIdHash ?? null);
    const seenBefore = !!(await getDb().prepare('SELECT 1 FROM refer_devices WHERE user_id = ?').get(userId));

    /**
     * The CASE never downgrades a real verdict to `unverified`: a later
     * sign-in on a flaky connection must not erase what Google already said.
     *
     * (Kept as a JS comment, not a SQL one. `toPg` in db.ts tokenizes quotes
     * but not `--` comments, so an apostrophe inside SQL comment text can
     * swallow the `?` placeholders that follow it.)
     */
    await getDb()
      .prepare(
        `INSERT INTO refer_devices (user_id, platform, android_id_hash, verdict, checked_at)
         VALUES (?, ?, ?, ?, ?)
         ON CONFLICT (user_id) DO UPDATE SET
           platform        = EXCLUDED.platform,
           android_id_hash = COALESCE(EXCLUDED.android_id_hash, refer_devices.android_id_hash),
           verdict         = CASE WHEN EXCLUDED.verdict = 'unverified'
                                  THEN refer_devices.verdict ELSE EXCLUDED.verdict END,
           checked_at      = EXCLUDED.checked_at`,
      )
      .run(userId, body.platform, hash, verdict, Date.now());

    // The first time this account opens the app is when it starts counting (C3).
    if (!seenBefore) void noteFriendProgress(userId, 'joined');

    reply.code(204);
    return null;
  });

  // ─── Invites (public) ─────────────────────────────────────────────────────
  /**
   * Who is behind an invite code, for the sign-up screen's "Invited by" line.
   *
   * Public, and therefore an enumeration surface: 8 characters over a
   * 31-character alphabet are not guessable in bulk, but a loose rate limit
   * would make them worth trying, hence the tight one. It returns a name,
   * handle and photo — all of which a profile page already shows — and nothing
   * about the invite itself.
   *
   * 404 for an unknown code is the contract: the app reads it as "this invite
   * code isn't valid", not as an error.
   */
  app.get(
    '/invites/:code',
    { config: { rateLimit: { max: 20, timeWindow: '1 minute' } } },
    async (req) => {
      const { code } = parseParams(req, CodeParam);
      const inviter = await userByInviteCode(code);
      if (!inviter) throw NotFound('invite code not found');
      return {
        inviter: {
          userId: inviter.id,
          firstName: firstNameOf(inviter.name),
          name: inviter.name,
          handle: inviter.username,
          avatarUrl: inviter.avatar_url && inviter.avatar_url.trim() !== '' ? inviter.avatar_url : null,
        },
      };
    },
  );
};

export default routes;
