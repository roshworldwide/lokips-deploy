import { getDb } from '../db.js';
import { env } from '../env.js';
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
  for (let i = 0; i < CODE_LENGTH; i++) out += ALPHABET[Math.floor(Math.random() * ALPHABET.length)];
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
 * a live account, and its device was not caught failing Play Integrity.
 *
 * `verdict <> 'failed'` rather than `= 'passed'`: with Play Integrity
 * unconfigured every row reads `unverified`, and demanding `passed` would mean
 * nobody on earth could ever claim — see `lib/playIntegrity.ts` for the whole
 * argument. A handset Google actively rejected still does not count.
 */
const COUNTS = `COALESCE(d.verdict, 'unverified') <> 'failed'`;

export async function joiningProgress(userId: string) {
  const db = getDb();
  const joined = (await db
    .prepare(
      `SELECT u.id, u.name, u.username, u.avatar_url
         FROM users u
         LEFT JOIN refer_devices d ON d.user_id = u.id
        WHERE u.invited_by_user_id = ?
          AND u.deleted_at IS NULL
          AND ${activeUserSql('u')}
          AND ${COUNTS}
        ORDER BY u.invited_at NULLS LAST, u.created_at`,
    )
    .all(userId)) as PersonRow[];

  // Of those, the ones who also follow this user. Done in SQL rather than by
  // filtering `joined` in JS so the two lists cannot drift apart.
  const followedIds = new Set(
    ((await db
      .prepare(
        `SELECT f.follower_id AS id
           FROM follows f
           JOIN users u ON u.id = f.follower_id
           LEFT JOIN refer_devices d ON d.user_id = u.id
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

/** The user's most recent published Web Network item, and who liked it. */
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
  if (!tool) return { upload: null, likes: [] as PersonRow[] };

  const likes = (await db
    .prepare(
      `SELECT u.id, u.name, u.username, u.avatar_url
         FROM tool_likes tl
         JOIN users u ON u.id = tl.user_id
        WHERE tl.tool_id = ?
          AND u.deleted_at IS NULL
          AND ${activeUserSql('u')}
        ORDER BY tl.created_at`,
    )
    .all(tool.id)) as PersonRow[];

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
      let roll = Math.random() * total;
      let picked = candidates[candidates.length - 1];
      for (const g of candidates) {
        roll -= Math.max(1, g.weight);
        if (roll <= 0) {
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
    await db
      .prepare(
        `INSERT INTO refer_claims (id, user_id, campaign, gift_id, idempotency_key, status, delivery_note, claimed_at)
         VALUES (?, ?, ?, ?, ?, 'sending', ?, ?)
         ON CONFLICT (user_id, campaign) DO NOTHING`,
      )
      .run(id, userId, campaignId, giftId, key, deliveryNote(won, who?.email ?? null), now);

    const saved = await claimFor(userId, campaignId);
    if (!saved) throw new Error('claim vanished after insert');
    if (saved.id !== id) {
      // Lost the race to a concurrent claim for the same account. Give the
      // gift we just took back, and answer about theirs.
      await db.prepare('UPDATE refer_gifts SET claimed_count = claimed_count - 1 WHERE id = ?').run(giftId);
      if (saved.idempotency_key !== key) throw new ClaimRefused("You've already claimed this gift.");
    }
    claimed = saved;
  })();
  if (!claimed) throw new Error('claim transaction committed nothing');
  return claimed;
}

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
function deliveryNote(gift: GiftRow, email: string | null): string {
  const template = gift.delivery_template ?? 'We will email you about this gift.';
  const until = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
  return template
    .replace('{email}', maskEmail(email) ?? 'your email')
    .replace('{plan}', gift.name)
    .replace(
      '{date}',
      until.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }),
    );
}
