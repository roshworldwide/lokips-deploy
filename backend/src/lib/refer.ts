import { randomInt } from 'node:crypto';
import { getDb } from '../db.js';
import { env } from '../env.js';
import { emailProvider, developerHelpEmail, giftCodeEmail } from '../providers/email.js';
import { trackServer } from './analytics/track.js';
import { pushTo } from './pushNotify.js';
import { activeUserSql } from './accountStatus.js';
import { maskEmail } from './dataExport.js';
import { makeId } from './paginate.js';

/**
 * Refer & User Fest — the rules (Part C of `Lokips_Refer_Android_Pack`).
 *
 * The Android client decides **nothing**: who counts, whether a gift can be
 * claimed, which gift is given, and the words under a disabled button are all
 * here. `android/docs/refer-backend-todo.md` is the spec and
 * `android/.../data/model/Refer.kt` is the response contract — the field names
 * and types below are its, including the ISO-8601 date strings (the app parses
 * them with `Instant.parse`, so epoch millis would silently render nothing).
 *
 * Everything in this file is read-only except `drawAndClaim`.
 */

// ─── Invite codes ───────────────────────────────────────────────────────────

/**
 * 31 characters, no 0/O/1/I/L — these codes get read off a phone screen and
 * typed by hand. 8 of them is ~2.5e11 combinations, which is what makes
 * `GET /invites/:code` tolerable as a public endpoint (it is rate-limited
 * besides).
 */
/** Postgres unique-violation. Same one-liner as `auth.routes.ts`. */
const isUniqueViolation = (e: unknown): boolean => (e as { code?: string })?.code === '23505';

const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const CODE_LENGTH = 8;

function randomCode(): string {
  let out = '';
  for (let i = 0; i < CODE_LENGTH; i++) out += ALPHABET[randomInt(ALPHABET.length)];
  return out;
}

/**
 * This account's invite code, minted on first use.
 *
 * Lazily rather than backfilled for every row in `users`: most accounts never
 * open the section, and a code nobody has seen is a row nobody needs. The
 * UNIQUE index is the arbiter — on a collision we simply try again, which at
 * this table size will not happen twice.
 */
export async function inviteCodeFor(userId: string): Promise<string> {
  const db = getDb();
  const existing = (await db.prepare('SELECT invite_code FROM users WHERE id = ?').get(userId)) as
    | { invite_code: string | null }
    | undefined;
  if (existing?.invite_code) return existing.invite_code;

  for (let attempt = 0; attempt < 8; attempt++) {
    const code = randomCode();
    try {
      // WHERE invite_code IS NULL: never overwrite a code already handed out,
      // even if two requests race here.
      const res = await db
        .prepare('UPDATE users SET invite_code = ? WHERE id = ? AND invite_code IS NULL')
        .run(code, userId);
      if (res.changes > 0) return code;
    } catch (e) {
      // Postgres THROWS on the unique index rather than reporting 0 rows, so
      // a collision has to be caught, not inferred from `changes`.
      if (!isUniqueViolation(e)) throw e;
      continue;
    }
    // 0 rows and no error: this account already has a code (a request that
    // raced us got there first). Use theirs.
    const now = (await db.prepare('SELECT invite_code FROM users WHERE id = ?').get(userId)) as
      | { invite_code: string | null }
      | undefined;
    if (now?.invite_code) return now.invite_code;
    throw new Error(`user ${userId} has no invite code and will not take one`);
  }
  throw new Error('could not allocate an invite code');
}

/** The account behind a code, or null. Case-insensitive: people type these. */
export async function userByInviteCode(code: string): Promise<PersonRow | null> {
  const row = (await getDb()
    .prepare(
      `SELECT u.id, u.name, u.username, u.avatar_url
         FROM users u
        WHERE UPPER(u.invite_code) = UPPER(?)
          AND u.deleted_at IS NULL
          AND ${activeUserSql('u')}`,
    )
    .get(code.trim())) as PersonRow | undefined;
  return row ?? null;
}

export const inviteUrlFor = (code: string): string => `${env.APP_BASE_URL.replace(/\/+$/, '')}/invite/${code}`;

// ─── Shapes the app expects ─────────────────────────────────────────────────

export type PersonRow = { id: string; name: string; username: string; avatar_url: string | null };

/** An empty string is not a link and the clients cannot tell it from one. */
const url = (v: string | null | undefined): string | null => (v && v.trim() !== '' ? v : null);

export const person = (r: PersonRow) => ({
  userId: r.id,
  name: r.name,
  handle: r.username,
  avatarUrl: url(r.avatar_url),
});

/** ISO-8601, because the app parses these with `Instant.parse`. */
export const iso = (ms: number | null | undefined): string | null =>
  ms == null ? null : new Date(ms).toISOString();

export type GiftRow = {
  id: string;
  campaign: string;
  name: string;
  detail: string | null;
  mark: string;
  image_url: string | null;
  weight: number;
  stock: number | null;
  claimed_count: number;
  sort: number;
  active: number;
  /** The pack's per-gift delivery line (migration 071), with `{email}` / `{plan}` / `{date}`. */
  delivery_template: string | null;
  /** How it reaches the person (migration 072). */
  delivery: 'plan' | 'developer_help' | 'code_email';
  plan: string | null;
  plan_days: number | null;
};

const inStock = (g: GiftRow): boolean => g.stock === null || g.claimed_count < g.stock;

/**
 * How the odds are worded. The app's `chance` number only orders the cycling
 * box; what a person reads is this string, and the server owns it.
 *
 * The denominator is the weight still **in stock**, so a sold-out headline
 * prize stops inflating the odds of the ones left — the alternative quietly
 * lies about every remaining row the moment the first gift runs out.
 */
export function chanceLabel(share: number): string | null {
  if (share <= 0) return null;
  const pct = share * 100;
  if (pct >= 0.1) return `${pct.toFixed(1)}%`;
  // Below a tenth of a percent "0.0%" reads as "never". Say it the way a
  // raffle does.
  return `1 in ${Math.round(1 / share).toLocaleString('en-US')}`;
}

export function serializeGifts(rows: GiftRow[]) {
  const total = rows.filter(inStock).reduce((s, g) => s + Math.max(0, g.weight), 0);
  return rows.map((g) => {
    const available = inStock(g);
    const share = available && total > 0 ? Math.max(0, g.weight) / total : 0;
    return {
      id: g.id,
      name: g.name,
      detail: g.detail,
      mark: g.mark,
      imageUrl: url(g.image_url),
      chance: share,
      chanceLabel: available ? chanceLabel(share) : null,
      available,
    };
  });
}

export async function giftsFor(campaign: string): Promise<GiftRow[]> {
  return (await getDb()
    .prepare('SELECT * FROM refer_gifts WHERE campaign = ? AND active = 1 ORDER BY sort, weight DESC')
    .all(campaign)) as GiftRow[];
}

export type ClaimRow = {
  id: string;
  user_id: string;
  campaign: string;
  gift_id: string | null;
  idempotency_key: string;
  status: string;
  delivery_note: string | null;
  claimed_at: number;
  review: number;
  device_hash: string | null;
  delivered_at: number | null;
  code_last4: string | null;
};

export async function claimFor(userId: string, campaign: string): Promise<ClaimRow | null> {
  const row = (await getDb()
    .prepare('SELECT * FROM refer_claims WHERE user_id = ? AND campaign = ?')
    .get(userId, campaign)) as ClaimRow | undefined;
  return row ?? null;
}

export async function serializeClaim(claim: ClaimRow | null) {
  if (!claim) return null;
  const gift = claim.gift_id
    ? ((await getDb().prepare('SELECT * FROM refer_gifts WHERE id = ?').get(claim.gift_id)) as GiftRow | undefined)
    : undefined;
  return {
    id: claim.id,
    // The odds are meaningless once a gift has been given, and
    // `serializeGifts` on a pool of one would compute a confident "100.0%".
    // The claimed card reads the name and the mark; nothing else.
    gift: gift ? { ...serializeGifts([gift])[0], chance: 0, chanceLabel: null } : null,
    claimedAt: iso(claim.claimed_at),
    deliveryNote: claim.delivery_note,
    status: claim.status,
  };
}

// ─── Campaigns ──────────────────────────────────────────────────────────────

export type CampaignRow = {
  id: string;
  starts_at: number | null;
  ends_at: number | null;
  active: number;
  target: number;
};

export async function campaign(id: string): Promise<CampaignRow | null> {
  const row = (await getDb().prepare('SELECT * FROM refer_campaigns WHERE id = ?').get(id)) as
    | CampaignRow
    | undefined;
  return row ?? null;
}

const started = (c: CampaignRow, now: number) => c.starts_at === null || c.starts_at <= now;
export const campaignEnded = (c: CampaignRow, now: number) => c.ends_at !== null && c.ends_at < now;

// ─── Eligibility ────────────────────────────────────────────────────────────

/**
 * A referred account counts when it signed up with this user's code, is still
 * a live account, has opened the app on a phone (C3: a web sign-up counts from
 * then on), and that phone wasn't caught failing Play Integrity.
 *
 * `verdict <> 'failed'` rather than `= 'passed'`: with Play Integrity
 * unconfigured every row reads `unverified`, and demanding `passed` would mean
 * nobody on earth could ever claim — see `lib/playIntegrity.ts` for the whole
 * argument. A handset Google actively rejected still does not count.
 */
const COUNTS = `d.verdict <> 'failed'`;

type DeviceRow = { hash: string | null; verdict: string };

export async function deviceOf(userId: string): Promise<DeviceRow | null> {
  const row = (await getDb()
    .prepare('SELECT android_id_hash AS hash, verdict FROM refer_devices WHERE user_id = ?')
    .get(userId)) as DeviceRow | undefined;
  return row ?? null;
}

/**
 * The first account on each phone (C2): "Extra accounts made on the same phone
 * don't count", which the app tells people. `android_id_hash` is the phone on
 * either platform: SHA-256 of ANDROID_ID, or of the iOS app's keychain id.
 */
async function firstAccountOnPhones(hashes: string[]): Promise<Map<string, string>> {
  if (hashes.length === 0) return new Map();
  const rows = (await getDb()
    .prepare(
      `SELECT DISTINCT ON (d.android_id_hash) d.android_id_hash AS hash, d.user_id AS user_id
         FROM refer_devices d
         JOIN users u ON u.id = d.user_id
        WHERE d.android_id_hash IN (${hashes.map(() => '?').join(', ')})
        ORDER BY d.android_id_hash, u.created_at, u.id`,
    )
    .all(...hashes)) as { hash: string; user_id: string }[];
  return new Map(rows.map((r) => [r.hash, r.user_id]));
}

type CountedRow = PersonRow & { device_hash: string | null; at: number };

export async function joiningProgress(userId: string) {
  const db = getDb();
  const rows = (await db
    .prepare(
      `SELECT u.id, u.name, u.username, u.avatar_url, d.android_id_hash AS device_hash, u.created_at AS at
         FROM users u
         JOIN refer_devices d ON d.user_id = u.id
        WHERE u.invited_by_user_id = ?
          AND u.deleted_at IS NULL
          AND ${activeUserSql('u')}
          AND ${COUNTS}
        ORDER BY u.invited_at NULLS LAST, u.created_at`,
    )
    .all(userId)) as CountedRow[];

  // Not the inviter's own phone, and only the first account on anyone else's.
  // A phone that sent no hash can't be told apart, and isn't held against them.
  const mine = (await deviceOf(userId))?.hash ?? null;
  const first = await firstAccountOnPhones([...new Set(rows.flatMap((r) => r.device_hash ?? []))]);
  const joined = rows.filter(
    (r) => !r.device_hash || (r.device_hash !== mine && first.get(r.device_hash) === r.id),
  );

  // Of those, the ones who also follow this user. Done in SQL rather than by
  // filtering `joined` in JS so the two lists cannot drift apart.
  const followedIds = new Set(
    ((await db
      .prepare(
        `SELECT f.follower_id AS id
           FROM follows f
           JOIN users u ON u.id = f.follower_id
           JOIN refer_devices d ON d.user_id = u.id
          WHERE f.followed_id = ?
            AND u.invited_by_user_id = ?
            AND u.deleted_at IS NULL
            AND ${activeUserSql('u')}
            AND ${COUNTS}`,
      )
      .all(userId, userId)) as { id: string }[]).map((r) => r.id),
  );

  return { joined, followed: joined.filter((p) => followedIds.has(p.id)) };
}

/**
 * The user's most recent published Web Network item, and the likes that count
 * (C2): made during the campaign, by someone else, each from a phone that hasn't
 * already given one, and not the owner's own phone.
 */
export async function diwaliUpload(userId: string) {
  const db = getDb();
  const tool = (await db
    .prepare(
      `SELECT id, name, slug FROM tools
        WHERE owner_id = ? AND is_published = 1
        ORDER BY created_at DESC
        LIMIT 1`,
    )
    .get(userId)) as { id: string; name: string; slug: string } | undefined;
  if (!tool) return { upload: null, likes: [] as CountedRow[] };

  const c = await campaign('diwali');
  const rows = (await db
    .prepare(
      `SELECT u.id, u.name, u.username, u.avatar_url, d.android_id_hash AS device_hash, tl.created_at AS at
         FROM tool_likes tl
         JOIN users u ON u.id = tl.user_id
         JOIN refer_devices d ON d.user_id = u.id
        WHERE tl.tool_id = ?
          AND tl.user_id <> ?
          AND tl.created_at >= ?
          AND tl.created_at <= ?
          AND u.deleted_at IS NULL
          AND ${activeUserSql('u')}
          AND ${COUNTS}
        ORDER BY tl.created_at`,
    )
    .all(tool.id, userId, c?.starts_at ?? 0, c?.ends_at ?? Number.MAX_SAFE_INTEGER)) as CountedRow[];

  const mine = (await deviceOf(userId))?.hash ?? null;
  const seen = new Set<string>(mine ? [mine] : []);
  const likes = rows.filter((r) => {
    if (!r.device_hash) return true;
    if (seen.has(r.device_hash)) return false;
    seen.add(r.device_hash);
    return true;
  });

  return {
    upload: {
      id: tool.id,
      // Only 'tool' exists today: the Web Network has no separate agent or
      // project table, whatever the pack's three kinds suggest. Sending the
      // honest one keeps the client's switch working.
      kind: 'tool' as const,
      name: tool.name,
      url: `${env.APP_BASE_URL.replace(/\/+$/, '')}/tool/${tool.slug}`,
    },
    likes,
  };
}

/**
 * Can this user claim [campaignId], and if not, what do we tell them?
 *
 * `reason` is shown verbatim under a disabled button — the app has no fallback
 * wording for it — so every branch that says no must say why in a sentence a
 * person can act on.
 */
export async function eligibility(
  userId: string,
  campaignId: 'joining' | 'diwali',
  now = Date.now(),
): Promise<{ canClaim: boolean; reason: string | null; target: number; progress: number }> {
  const c = await campaign(campaignId);
  const target = c?.target ?? (campaignId === 'joining' ? 5 : 10);

  const progress =
    campaignId === 'joining'
      ? (await joiningProgress(userId)).followed.length
      : (await diwaliUpload(userId)).likes.length;

  const no = (reason: string) => ({ canClaim: false, reason, target, progress });

  if (!c || !c.active) return no('This campaign is not open yet.');
  if (!started(c, now)) return no(`This campaign opens on ${new Date(c.starts_at as number).toUTCString().slice(5, 16)}.`);
  if (campaignEnded(c, now)) return no('This campaign has ended.');
  if (await claimFor(userId, campaignId)) return no("You've already claimed this gift.");

  if (campaignId === 'joining') {
    if (progress < target) {
      const left = target - progress;
      return no(
        progress === 0
          ? `Share your invite link — ${target} friends need to join and follow you.`
          : `${progress} of ${target} so far. ${left} more ${left === 1 ? 'friend needs' : 'friends need'} to join and follow you.`,
      );
    }
  } else {
    const { upload } = await diwaliUpload(userId);
    if (!upload) return no('Publish a tool, agent or project on Web Network first.');
    if (progress < target) {
      const left = target - progress;
      return no(`${progress} of ${target} likes. ${left} more to go.`);
    }
  }

  // The phone (C2, C7): only reached once the person has otherwise earned it, so
  // these aren't what someone sees while they're still inviting friends.
  const device = await deviceOf(userId);
  if (!device) return no('Open Lokips on your phone once to verify it.');
  if (device.verdict === 'failed') return no("This gift can't be claimed on this phone.");
  if (device.hash) {
    const taken = await getDb()
      .prepare('SELECT 1 FROM refer_claims WHERE campaign = ? AND device_hash = ? LIMIT 1')
      .get(campaignId, device.hash);
    if (taken) return no('This phone has already claimed this gift.');
  }

  // Nothing left to object to. An empty pool is still a no — the box must
  // never open on nothing.
  const pool = (await giftsFor(campaignId)).filter(inStock);
  if (pool.length === 0) return no('Every gift has been claimed.');

  return { canClaim: true, reason: null, target, progress };
}

// ─── Claiming ───────────────────────────────────────────────────────────────

/** Why a claim was refused, so the route can pick the status code. */
export class ClaimRefused extends Error {}

/**
 * Draw a gift and save the claim, or return the claim that already exists.
 *
 * The three things this has to get right, all from the todo doc's decision 1:
 *
 *  1. **The same key always returns the same gift.** A claim that times out
 *     after the server drew must not cost a second gift, and the app cannot
 *     tell "never arrived" from "reply lost" — so it retries with the key it
 *     made when the pop-up opened. A row already here with that key is handed
 *     straight back.
 *  2. **A different key is a refusal, not a draw.** `UNIQUE (user_id,
 *     campaign)` means one gift per campaign per person; a second pop-up is
 *     told so.
 *  3. **Never 5xx after saving a draw.** Everything below is one transaction,
 *     so either the claim is committed and we answer 200, or nothing was
 *     written at all. The app treats 5xx as retryable, which is only safe if
 *     that is true.
 */
export async function drawAndClaim(
  userId: string,
  campaignId: 'joining' | 'diwali',
  key: string,
): Promise<ClaimRow> {
  const db = getDb();

  const existing = await claimFor(userId, campaignId);
  if (existing) {
    if (existing.idempotency_key === key) return existing;
    throw new ClaimRefused("You've already claimed this gift.");
  }

  const { canClaim, reason } = await eligibility(userId, campaignId);
  if (!canClaim) throw new ClaimRefused(reason ?? 'This gift is not available.');

  // `db.transaction(fn)()` resolves to void (see db.ts), so the row comes back
  // through a binding rather than a return value.
  let claimed: ClaimRow | null = null;
  let drawn = false;
  await db.transaction(async () => {
    // Re-read inside the transaction: between the check above and here
    // someone else's claim may have taken the last of a gift.
    const pool = ((await db
      .prepare('SELECT * FROM refer_gifts WHERE campaign = ? AND active = 1 ORDER BY sort, weight DESC')
      .all(campaignId)) as GiftRow[]).filter(inStock);

    // Weighted pick, then a guarded decrement. If the guard fails the gift
    // sold out underneath us, so drop it and pick again from what is left —
    // bounded by the pool size, and no lock needed for a handful of rows.
    const candidates = [...pool];
    let giftId: string | null = null;
    while (candidates.length > 0) {
      const total = candidates.reduce((s, g) => s + Math.max(1, g.weight), 0);
      // Not Math.random(): prizes hang on this (C6).
      let roll = randomInt(total);
      let picked = candidates[candidates.length - 1];
      for (const g of candidates) {
        roll -= Math.max(1, g.weight);
        if (roll < 0) {
          picked = g;
          break;
        }
      }
      const res = await db
        .prepare(
          `UPDATE refer_gifts SET claimed_count = claimed_count + 1
            WHERE id = ? AND active = 1 AND (stock IS NULL OR claimed_count < stock)`,
        )
        .run(picked.id);
      if (res.changes > 0) {
        giftId = picked.id;
        break;
      }
      candidates.splice(candidates.indexOf(picked), 1);
    }
    if (!giftId) throw new ClaimRefused('Every gift has been claimed.');

    const id = makeId('rcl');
    const now = Date.now();
    // The row, not the pool copy: `claimed_count` moved under us above.
    const won = (await db.prepare('SELECT * FROM refer_gifts WHERE id = ?').get(giftId)) as GiftRow;
    const who = (await db.prepare('SELECT email FROM users WHERE id = ?').get(userId)) as
      | { email: string | null }
      | undefined;
    const review = await looksCoordinated(userId, campaignId);
    await db
      .prepare(
        `INSERT INTO refer_claims
           (id, user_id, campaign, gift_id, idempotency_key, status, delivery_note, claimed_at, review, device_hash)
         VALUES (?, ?, ?, ?, ?, 'sending', ?, ?, ?, ?)
         ON CONFLICT (user_id, campaign) DO NOTHING`,
      )
      .run(
        id,
        userId,
        campaignId,
        giftId,
        key,
        review ? REVIEW_NOTE : deliveryNote(won, who?.email ?? null),
        now,
        review ? 1 : 0,
        (await deviceOf(userId))?.hash ?? null,
      );

    const saved = await claimFor(userId, campaignId);
    if (!saved) throw new Error('claim vanished after insert');
    if (saved.id !== id) {
      // Lost the race to a concurrent claim for the same account. Give the
      // gift we just took back, and answer about theirs.
      await db.prepare('UPDATE refer_gifts SET claimed_count = claimed_count - 1 WHERE id = ?').run(giftId);
      if (saved.idempotency_key !== key) throw new ClaimRefused("You've already claimed this gift.");
      claimed = saved;
      return;
    }
    await db
      .prepare('INSERT INTO refer_draws (id, user_id, campaign, pool_json, gift_id, drawn_at) VALUES (?, ?, ?, ?, ?, ?)')
      .run(
        makeId('rdw'),
        userId,
        campaignId,
        JSON.stringify(pool.map((g) => ({ id: g.id, weight: g.weight }))),
        giftId,
        now,
      );
    // In this transaction, so "Your plan is on" can't be saved without the plan.
    if (!review && won.delivery === 'plan') await applyPlan(saved, won, who?.email ?? null);
    drawn = true;
    claimed = (await claimFor(userId, campaignId)) as ClaimRow;
  })();
  if (!claimed) throw new Error('claim transaction committed nothing');
  const done = claimed as ClaimRow;
  if (drawn) {
    trackServer('refer_gift_drawn', userId, { campaign: campaignId, gift_id: done.gift_id, review: !!done.review });
    // After the commit and never awaited: a slow mail provider must not hold the
    // answer back, and a claim must never 5xx once its draw is saved (C6).
    void deliverClaim(done).catch((err) => console.error('[refer] delivery failed', done.id, err));
  }
  return done;
}

const REVIEW_NOTE = "We're checking this gift, and we'll email you within 2 working days.";

/**
 * A12's delivery line, worded by the server because it is the side that knows
 * how a reward is actually handed over — the app prints it as given and has no
 * copy of its own for it.
 *
 * The text is the gift's own (`refer_gifts.delivery_template`, migration 071:
 * a code gets emailed, a plan is simply on, a consult gets booked), with the
 * two things only this request knows substituted in. The email is **masked**
 * (`lib/dataExport.ts`): the line is shown to the account's owner, who knows
 * their own address, and a full one here would be read out by a screen reader
 * and sit in a screenshot for no gain.
 */
function deliveryNote(gift: GiftRow, email: string | null, until?: number): string {
  const template = gift.delivery_template ?? 'We will email you about this gift.';
  return template
    .replace('{email}', maskEmail(email) ?? 'your email')
    .replace('{plan}', gift.name)
    .replace(
      '{date}',
      new Date(until ?? Date.now()).toLocaleDateString('en-IN', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
        timeZone: 'Asia/Kolkata',
      }),
    );
}

// ─── Fraud review (C6 step 6) ───────────────────────────────────────────────

const REVIEW_WINDOW_MS = 10 * 60 * 1000;
const REVIEW_CLUSTER = 3;

/**
 * Friends who all signed up within minutes of each other, or likes that all
 * landed together, look arranged. It only holds the gift for a person to look
 * at: a group chat of real friends can do this too.
 */
async function looksCoordinated(userId: string, campaignId: 'joining' | 'diwali'): Promise<boolean> {
  const rows =
    campaignId === 'joining' ? (await joiningProgress(userId)).followed : (await diwaliUpload(userId)).likes;
  const times = rows.map((r) => Number(r.at)).sort((a, b) => a - b);
  return times.some((t, i) => i + REVIEW_CLUSTER - 1 < times.length && times[i + REVIEW_CLUSTER - 1] - t <= REVIEW_WINDOW_MS);
}

// ─── Delivery (C9) ──────────────────────────────────────────────────────────

const DAY_MS = 24 * 60 * 60 * 1000;
const TIER_RANK: Record<string, number> = { free: 0, portfolio: 1, bureaucrat: 2 };
const titleCase = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/**
 * Turns a plan gift on (C9), and says what happened. A plan someone pays for has
 * no end date to add days after, so it's left alone: nothing here may ever take
 * a paid plan away.
 *
 * Only a higher plan changes the tier, and the tier it replaced is kept for
 * `expireGiftPlans`. Days stack if they already have a gift running.
 */
export async function grantGiftPlan(
  userId: string,
  plan: string,
  days: number,
  now = Date.now(),
): Promise<{ until: number } | { alreadyHas: string }> {
  const db = getDb();
  const u = (await db
    .prepare('SELECT subscription_tier, gift_plan_ends_at FROM users WHERE id = ?')
    .get(userId)) as { subscription_tier: string; gift_plan_ends_at: number | null } | undefined;
  if (!u) throw new Error(`no user ${userId}`);
  const onGift = u.gift_plan_ends_at != null;
  const higher = (TIER_RANK[plan] ?? 0) > (TIER_RANK[u.subscription_tier] ?? 0);
  if (!onGift && !higher) return { alreadyHas: u.subscription_tier };

  const until = Math.max(now, Number(u.gift_plan_ends_at ?? 0)) + days * DAY_MS;
  await db
    .prepare(
      `UPDATE users
          SET subscription_tier = ?,
              subscription_started_at = COALESCE(subscription_started_at, ?),
              gift_plan_previous_tier = CASE WHEN gift_plan_ends_at IS NULL THEN subscription_tier ELSE gift_plan_previous_tier END,
              gift_plan_ends_at = ?,
              updated_at = ?
        WHERE id = ?`,
    )
    .run(higher ? plan : u.subscription_tier, now, until, now, userId);
  return { until };
}

/** A gift plan's time is up: back to what they had. Hourly, from server.ts. */
export async function expireGiftPlans(now = Date.now()): Promise<number> {
  try {
    const res = await getDb()
      .prepare(
        `UPDATE users
            SET subscription_tier = COALESCE(gift_plan_previous_tier, 'free'),
                gift_plan_ends_at = NULL,
                gift_plan_previous_tier = NULL,
                updated_at = ?
          WHERE gift_plan_ends_at IS NOT NULL AND gift_plan_ends_at < ?`,
      )
      .run(now, now);
    return res.changes;
  } catch (err) {
    console.error('[refer] expireGiftPlans failed', err);
    return 0;
  }
}

async function applyPlan(claim: ClaimRow, gift: GiftRow, email: string | null): Promise<void> {
  const now = Date.now();
  const result = await grantGiftPlan(claim.user_id, gift.plan ?? 'portfolio', gift.plan_days ?? 30, now);
  const note =
    'until' in result
      ? deliveryNote(gift, email, result.until)
      : `You already have the ${titleCase(result.alreadyHas)} plan, so there's nothing more to turn on.`;
  await getDb()
    .prepare(`UPDATE refer_claims SET status = 'active', delivery_note = ?, delivered_at = ?, review = 0 WHERE id = ?`)
    .run(note, now, claim.id);
}

async function giftAndPerson(claim: ClaimRow) {
  const db = getDb();
  const gift = claim.gift_id
    ? ((await db.prepare('SELECT * FROM refer_gifts WHERE id = ?').get(claim.gift_id)) as GiftRow | undefined)
    : undefined;
  const who = (await db.prepare('SELECT name, username, email FROM users WHERE id = ?').get(claim.user_id)) as
    | { name: string; username: string; email: string | null }
    | undefined;
  return { gift, who };
}

/** Someone has to act: a code to send, a claim to check, a session to book. */
async function tellTeam(claim: ClaimRow, gift: GiftRow | undefined, who: { username: string } | undefined, what: string) {
  await emailProvider().send({
    to: env.REFER_TEAM_EMAIL,
    subject: `Refer: ${what}`,
    text: `${what}\n\nClaim ${claim.id}\nUser @${who?.username ?? claim.user_id}\nGift ${gift?.name ?? 'unknown'} · ${gift?.detail ?? ''}\nCampaign ${claim.campaign}\n\nOn the server: node dist/refer/cli.js list`,
  });
}

/** What happens once a claim is saved, or approved. A plan is already on by now. */
export async function deliverClaim(claim: ClaimRow): Promise<void> {
  const { gift, who } = await giftAndPerson(claim);
  if (claim.review) return tellTeam(claim, gift, who, 'a claim is waiting for a review');
  if (gift?.delivery === 'developer_help') {
    if (who?.email) await emailProvider().send({ ...developerHelpEmail(who.name, gift.detail ?? ''), to: who.email });
    await getDb()
      .prepare(`UPDATE refer_claims SET status = 'sent', delivered_at = ? WHERE id = ?`)
      .run(Date.now(), claim.id);
    await tellTeam(claim, gift, who, 'a Developer Help session to book');
  } else if (gift?.delivery !== 'plan') {
    await tellTeam(claim, gift, who, 'a gift code to send');
  }
}

/** The claims a person has to do something about. */
export async function claimsWaiting() {
  return (await getDb()
    .prepare(
      `SELECT c.id, c.campaign, c.claimed_at, c.review, c.status, g.name AS gift, g.detail, g.delivery,
              u.username, u.email
         FROM refer_claims c
         LEFT JOIN refer_gifts g ON g.id = c.gift_id
         JOIN users u ON u.id = c.user_id
        WHERE c.status = 'sending'
        ORDER BY c.claimed_at`,
    )
    .all()) as {
    id: string;
    campaign: string;
    claimed_at: number;
    review: number;
    status: string;
    gift: string | null;
    detail: string | null;
    delivery: string | null;
    username: string;
    email: string | null;
  }[];
}

async function claimById(id: string): Promise<ClaimRow> {
  const claim = (await getDb().prepare('SELECT * FROM refer_claims WHERE id = ?').get(id)) as ClaimRow | undefined;
  if (!claim) throw new Error(`no claim ${id}`);
  return claim;
}

/** A person looked, and it's real: deliver it as if nothing had held it. */
export async function approveClaim(id: string): Promise<void> {
  const db = getDb();
  const claim = await claimById(id);
  if (!claim.review) throw new Error(`claim ${id} isn't waiting for a review`);
  const { gift, who } = await giftAndPerson(claim);
  if (!gift) throw new Error(`claim ${id} has no gift`);
  if (gift.delivery === 'plan') {
    await applyPlan(claim, gift, who?.email ?? null);
  } else {
    await db
      .prepare('UPDATE refer_claims SET review = 0, delivery_note = ? WHERE id = ?')
      .run(deliveryNote(gift, who?.email ?? null), id);
    await deliverClaim(await claimById(id));
  }
}

/** The rules' "Lokips can cancel a gift if the signups aren't real". */
export async function cancelClaim(id: string): Promise<void> {
  await claimById(id);
  await getDb()
    .prepare(
      `UPDATE refer_claims SET status = 'cancelled', review = 0, delivery_note = 'This gift was cancelled because the signups or likes behind it could not be confirmed.' WHERE id = ?`,
    )
    .run(id);
}

/** The team bought a code: email it, keep only its last four characters (C9). */
export async function sendGiftCode(id: string, code: string, redeemBy?: string): Promise<void> {
  const claim = await claimById(id);
  if (claim.review) throw new Error(`claim ${id} is waiting for a review: approve it first`);
  if (claim.status !== 'sending') throw new Error(`claim ${id} is already ${claim.status}`);
  const { gift, who } = await giftAndPerson(claim);
  if (!who?.email) throw new Error(`claim ${id}: the account has no email`);
  await emailProvider().send({ ...giftCodeEmail(who.name, gift?.name ?? 'gift', code, redeemBy), to: who.email });
  await getDb()
    .prepare(`UPDATE refer_claims SET status = 'sent', delivered_at = ?, code_last4 = ? WHERE id = ?`)
    .run(Date.now(), code.slice(-4), id);
  await pushTo(claim.user_id, {
    title: 'Lokips',
    body: `Your ${gift?.name ?? 'gift'} is on its way. Check your email.`,
    type: 'refer_gift_sent',
    route: claim.campaign === 'diwali' ? 'refer/diwali' : 'refer/joining',
    category: 'transactional',
  });
}

// ─── Notifications (C10) ────────────────────────────────────────────────────

/**
 * A friend started counting, or followed: tell the inviter, and once only that
 * the gift is ready. Pushes only, with no in-app row, because the clients'
 * Activity lists don't know these types. Never throws: it runs after the thing
 * that triggered it has already happened.
 */
export async function noteFriendProgress(friendId: string, what: 'joined' | 'followed'): Promise<void> {
  try {
    const db = getDb();
    const friend = (await db.prepare('SELECT name, invited_by_user_id FROM users WHERE id = ?').get(friendId)) as
      | { name: string; invited_by_user_id: string | null }
      | undefined;
    const inviter = friend?.invited_by_user_id;
    if (!inviter) return;
    const { joined, followed } = await joiningProgress(inviter);
    if (!joined.some((p) => p.id === friendId)) return;
    const target = (await campaign('joining'))?.target ?? 5;
    await pushTo(inviter, {
      title: 'Lokips',
      body:
        what === 'joined'
          ? `${friend.name} joined Lokips with your invite. ${joined.length} of ${target}.`
          : `${friend.name} followed you. ${followed.length} of ${target} for your joining gift.`,
      type: what === 'joined' ? 'refer_friend_joined' : 'refer_friend_followed',
      route: 'refer/joining',
      category: 'follows',
    });
    await noteIfReady(inviter, 'joining');
  } catch (err) {
    console.error('[refer] noteFriendProgress failed', err);
  }
}

/** A like landed on what may be someone's Diwali upload. Likes themselves stay quiet (C10). */
export async function noteDiwaliLike(ownerId: string): Promise<void> {
  try {
    await noteIfReady(ownerId, 'diwali');
  } catch (err) {
    console.error('[refer] noteDiwaliLike failed', err);
  }
}

async function noteIfReady(userId: string, campaignId: 'joining' | 'diwali'): Promise<void> {
  if (!(await eligibility(userId, campaignId)).canClaim) return;
  const first = await getDb()
    .prepare(
      `INSERT INTO refer_ready_sent (user_id, campaign, sent_at) VALUES (?, ?, ?)
       ON CONFLICT DO NOTHING RETURNING 1 AS ok`,
    )
    .get(userId, campaignId, Date.now());
  if (!first) return;
  await pushTo(userId, {
    title: 'Lokips',
    body: campaignId === 'joining' ? 'Your joining gift is ready. Open it now.' : 'Your Diwali Gift is ready. Open it now.',
    type: 'refer_ready',
    route: `refer/${campaignId}`,
    category: 'transactional',
  });
}
