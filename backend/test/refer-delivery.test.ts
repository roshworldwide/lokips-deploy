import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { makeApp, signup, type TestUser } from './helpers.js';
import { getDb } from '../src/db.js';
import {
  approveClaim,
  cancelClaim,
  claimsWaiting,
  expireGiftPlans,
  sendGiftCode,
} from '../src/lib/refer.js';

const BASE = '/api/v1';
const DAY = 24 * 60 * 60 * 1000;
const HOUR = 60 * 60 * 1000;

/**
 * Refer & User Fest, the parts that cost money if they're wrong: who counts when
 * phones are shared, and whether what the app promises actually happens.
 */
describe('refer delivery', () => {
  let app: FastifyInstance;
  let phones = 0;

  const db = () => getDb();
  const get = (url: string, who: TestUser) =>
    app.inject({ method: 'GET', url: `${BASE}${url}`, headers: who.auth });
  const post = (url: string, who: TestUser, headers: Record<string, string> = {}, payload?: object) =>
    app.inject({ method: 'POST', url: `${BASE}${url}`, headers: { ...who.auth, ...headers }, ...(payload ? { payload } : {}) });

  const newPhone = () => `phone-${Date.now()}-${++phones}`;
  const openApp = (who: TestUser, phone = newPhone()) =>
    post('/refer/device', who, {}, { platform: 'ios', iosDeviceHash: phone });

  /** Only this gift can be drawn. */
  const onlyGift = async (id: string, campaign = 'joining') => {
    await db().prepare('UPDATE refer_gifts SET active = CASE WHEN id = ? THEN 1 ELSE 0 END WHERE campaign = ?').run(id, campaign);
  };

  /** Spread out, so a claim isn't held for looking arranged. */
  const spreadOut = async (ids: string[]) => {
    const now = Date.now();
    for (const [i, id] of ids.entries()) {
      await db().prepare('UPDATE users SET created_at = ? WHERE id = ?').run(now - (i + 1) * 5 * HOUR, id);
    }
  };

  /** A host with five real friends. */
  const earned = async (opts: { spread?: boolean } = {}) => {
    const host = await signup(app);
    await openApp(host);
    const code = (await get('/refer/joining', host)).json().inviteCode;
    const ids: string[] = [];
    for (let i = 0; i < 5; i++) {
      const f = await signup(app, { inviteCode: code });
      await openApp(f);
      await post(`/follows/${host.user.id}`, f);
      ids.push(f.user.id);
    }
    if (opts.spread !== false) await spreadOut(ids);
    return host;
  };

  const claim = (who: TestUser, campaign = 'joining') =>
    post(`/refer/${campaign}/claim`, who, { 'idempotency-key': `k-${Date.now()}-${Math.random()}` });

  const tierOf = async (id: string) =>
    (await db().prepare('SELECT subscription_tier, gift_plan_ends_at, gift_plan_previous_tier FROM users WHERE id = ?').get(id)) as {
      subscription_tier: string;
      gift_plan_ends_at: number | null;
      gift_plan_previous_tier: string | null;
    };

  const claimRow = async (id: string) =>
    (await db().prepare('SELECT * FROM refer_claims WHERE id = ?').get(id)) as {
      status: string;
      review: number;
      code_last4: string | null;
      delivery_note: string;
      device_hash: string | null;
    };

  /** Delivery runs after the answer, so give it a moment. */
  const eventually = async (check: () => Promise<boolean>) => {
    for (let i = 0; i < 40; i++) {
      if (await check()) return true;
      await new Promise((r) => setTimeout(r, 25));
    }
    return false;
  };

  beforeAll(async () => {
    app = await makeApp();
  });
  afterAll(async () => {
    await app.close();
  });
  beforeEach(async () => {
    await db().prepare(`UPDATE refer_gifts SET active = 1 WHERE id NOT LIKE 'gift_joining_premium_%'`).run();
  });

  describe('Diwali', () => {
    it('runs on the pack\'s dates, in India time', async () => {
      await db()
        .prepare(`UPDATE refer_campaigns SET active = 1, starts_at = ?, ends_at = ? WHERE id = 'diwali'`)
        .run(Date.parse('2026-11-03T00:00:00+05:30'), Date.parse('2026-11-12T23:59:59+05:30'));
      const c = (await db().prepare(`SELECT * FROM refer_campaigns WHERE id = 'diwali'`).get()) as { starts_at: number; ends_at: number; active: number };
      expect(new Date(Number(c.starts_at)).toISOString()).toBe('2026-11-02T18:30:00.000Z');
      expect(new Date(Number(c.ends_at)).toISOString()).toBe('2026-11-12T18:29:59.000Z');
      expect(c.active).toBe(1);
    });

    it('has the migration\'s window when nothing has touched it', async () => {
      const { m072 } = await import('../src/migrations/072_refer_delivery.js');
      await db().prepare(`UPDATE refer_campaigns SET active = 0, starts_at = NULL, ends_at = NULL WHERE id = 'diwali'`).run();
      await m072.up(db());
      const c = (await db().prepare(`SELECT * FROM refer_campaigns WHERE id = 'diwali'`).get()) as { starts_at: number; active: number };
      expect(c.active).toBe(1);
      expect(Number(c.starts_at)).toBe(Date.parse('2026-11-03T00:00:00+05:30'));
    });

    describe('likes', () => {
      let owner: TestUser;
      let toolId: string;

      const like = async (who: TestUser, at = Date.now()) => {
        await db()
          .prepare('INSERT INTO tool_likes (tool_id, user_id, created_at) VALUES (?, ?, ?)')
          .run(toolId, who.user.id, at);
      };

      beforeEach(async () => {
        // A window around now, whenever these run.
        await db()
          .prepare(`UPDATE refer_campaigns SET active = 1, starts_at = ?, ends_at = ? WHERE id = 'diwali'`)
          .run(Date.now() - DAY, Date.now() + DAY);
        owner = await signup(app);
        await openApp(owner, `owner-${toolIdSeed()}`);
        toolId = `tool_${toolIdSeed()}`;
        const now = Date.now();
        await db()
          .prepare(
            `INSERT INTO tools (id, owner_id, name, slug, is_published, created_at, updated_at)
             VALUES (?, ?, 'Desk Agent', ?, 1, ?, ?)`,
          )
          .run(toolId, owner.user.id, toolId, now, now);
      });

      let seed = 0;
      const toolIdSeed = () => `${Date.now().toString(36)}${++seed}`;

      it('shows the card, with its upload', async () => {
        const hub = (await get('/refer', owner)).json();
        expect(hub.diwali).toMatchObject({ visible: true, hasUpload: true, likes: 0, target: 10 });
        expect(hub.diwali.gifts.length).toBe(3);
      });

      it("doesn't count the owner's own like", async () => {
        await like(owner);
        expect((await get('/refer', owner)).json().diwali.likes).toBe(0);
      });

      it('counts one like per phone, and none from the owner\'s phone', async () => {
        const phone = newPhone();
        const a = await signup(app);
        const b = await signup(app);
        await openApp(a, phone);
        await openApp(b, phone);
        await like(a);
        await like(b, Date.now() + 1);
        expect((await get('/refer', owner)).json().diwali.likes).toBe(1);

        const c = await signup(app);
        const ownerPhone = ((await db().prepare('SELECT android_id_hash AS h FROM refer_devices WHERE user_id = ?').get(owner.user.id)) as { h: string }).h;
        await openApp(c, ownerPhone);
        await like(c, Date.now() + 2);
        expect((await get('/refer', owner)).json().diwali.likes).toBe(1);
      });

      it('needs the liker to have opened the app, and the like to be in the window', async () => {
        const web = await signup(app);
        await like(web);
        expect((await get('/refer', owner)).json().diwali.likes).toBe(0);

        const early = await signup(app);
        await openApp(early);
        await like(early, Date.now() - 2 * DAY);
        expect((await get('/refer', owner)).json().diwali.likes).toBe(0);
      });
    });
  });

  describe('who counts, when phones are shared', () => {
    it("doesn't count a second account on a friend's phone", async () => {
      const host = await signup(app);
      const code = (await get('/refer/joining', host)).json().inviteCode;
      const phone = newPhone();
      const first = await signup(app, { inviteCode: code });
      await openApp(first, phone);
      const second = await signup(app, { inviteCode: code });
      await openApp(second, phone);
      const page = (await get('/refer/joining', host)).json();
      expect(page.joined.map((p: { userId: string }) => p.userId)).toEqual([first.user.id]);
    });

    it("doesn't count an account made on the inviter's own phone", async () => {
      const host = await signup(app);
      const phone = newPhone();
      await openApp(host, phone);
      const code = (await get('/refer/joining', host)).json().inviteCode;
      const alt = await signup(app, { inviteCode: code });
      await openApp(alt, phone);
      expect((await get('/refer', host)).json().joining.joined).toBe(0);
    });

    it('lets one phone claim a campaign once, across accounts', async () => {
      await onlyGift('gift_joining_portfolio');
      const a = await earned();
      const b = await earned();
      const phone = newPhone();
      await openApp(a, phone);
      await openApp(b, phone);
      expect((await claim(a)).statusCode).toBe(200);
      const res = await claim(b);
      expect(res.statusCode).toBe(409);
      expect(res.json().message).toBe('This phone has already claimed this gift.');
    });
  });

  describe('a plan gift', () => {
    beforeEach(() => onlyGift('gift_joining_portfolio'));

    it('is on at once, says until when, and ends', async () => {
      const host = await earned();
      const res = await claim(host);
      expect(res.statusCode).toBe(200);
      const body = res.json();
      expect(body.status).toBe('active');
      expect(body.deliveryNote).toMatch(/^Your Portfolio plan is on until \d+ \w+ \d{4}\.$/);

      const on = await tierOf(host.user.id);
      expect(on.subscription_tier).toBe('portfolio');
      expect(on.gift_plan_previous_tier).toBe('free');
      expect(Number(on.gift_plan_ends_at)).toBeGreaterThan(Date.now() + 29 * DAY);
      expect(Number(on.gift_plan_ends_at)).toBeLessThan(Date.now() + 31 * DAY);

      // Not yet: nothing happens early.
      await expireGiftPlans(Date.now() + 29 * DAY);
      expect((await tierOf(host.user.id)).subscription_tier).toBe('portfolio');

      await expireGiftPlans(Date.now() + 31 * DAY);
      const off = await tierOf(host.user.id);
      expect(off.subscription_tier).toBe('free');
      expect(off.gift_plan_ends_at).toBeNull();
    });

    it("never touches a plan someone is paying for", async () => {
      const host = await earned();
      await db().prepare(`UPDATE users SET subscription_tier = 'bureaucrat' WHERE id = ?`).run(host.user.id);
      const res = await claim(host);
      expect(res.statusCode).toBe(200);
      expect(res.json().deliveryNote).toContain('You already have the Bureaucrat plan');
      const after = await tierOf(host.user.id);
      expect(after.subscription_tier).toBe('bureaucrat');
      expect(after.gift_plan_ends_at).toBeNull();

      await expireGiftPlans(Date.now() + 365 * DAY);
      expect((await tierOf(host.user.id)).subscription_tier).toBe('bureaucrat');
    });

    it('puts back a lower plan they were paying for', async () => {
      await onlyGift('gift_joining_bureaucrat');
      const host = await earned();
      await db().prepare(`UPDATE users SET subscription_tier = 'portfolio' WHERE id = ?`).run(host.user.id);
      await claim(host);
      expect((await tierOf(host.user.id)).subscription_tier).toBe('bureaucrat');
      await expireGiftPlans(Date.now() + 31 * DAY);
      expect((await tierOf(host.user.id)).subscription_tier).toBe('portfolio');
    });

    it('logs the draw, with the odds it used', async () => {
      const host = await earned();
      await claim(host);
      const draw = (await db().prepare('SELECT * FROM refer_draws WHERE user_id = ?').get(host.user.id)) as { gift_id: string; pool_json: string };
      expect(draw.gift_id).toBe('gift_joining_portfolio');
      expect(JSON.parse(draw.pool_json)).toEqual([{ id: 'gift_joining_portfolio', weight: 244 }]);
    });
  });

  describe('a Developer Help gift', () => {
    it('is sent on its way without anyone having to act', async () => {
      await onlyGift('gift_joining_devhelp_free');
      const host = await earned();
      const body = (await claim(host)).json();
      expect(body.deliveryNote).toBe("We'll email you within 2 working days to book your session.");
      expect(await eventually(async () => (await claimRow(body.id)).status === 'sent')).toBe(true);
    });
  });

  describe('a code gift', () => {
    it('waits for the team, then keeps only the last four characters', async () => {
      await onlyGift('gift_joining_netflix');
      const host = await earned();
      const body = (await claim(host)).json();
      expect(body.status).toBe('sending');
      expect(body.deliveryNote).toContain("We'll email your code to");
      expect((await claimsWaiting()).some((c) => c.id === body.id)).toBe(true);

      await sendGiftCode(body.id, 'ABCD-EFGH-1234');
      const row = await claimRow(body.id);
      expect(row.status).toBe('sent');
      expect(row.code_last4).toBe('1234');
      expect((await claimsWaiting()).some((c) => c.id === body.id)).toBe(false);
      await expect(sendGiftCode(body.id, 'AGAIN')).rejects.toThrow('already sent');
    });

    it('stops being offered when the stock runs out', async () => {
      await onlyGift('gift_joining_netflix');
      await db().prepare(`UPDATE refer_gifts SET stock = claimed_count WHERE id = 'gift_joining_netflix'`).run();
      const host = await earned();
      const res = await claim(host);
      expect(res.statusCode).toBe(409);
      expect(res.json().message).toBe('Every gift has been claimed.');
      await db().prepare(`UPDATE refer_gifts SET stock = 50 WHERE id = 'gift_joining_netflix'`).run();
    });
  });

  describe('a claim that looks arranged', () => {
    beforeEach(() => onlyGift('gift_joining_portfolio'));

    it('is held: no plan until a person approves', async () => {
      const host = await earned({ spread: false });
      const body = (await claim(host)).json();
      expect(body.deliveryNote).toBe("We're checking this gift, and we'll email you within 2 working days.");
      expect((await claimRow(body.id)).review).toBe(1);
      expect((await tierOf(host.user.id)).subscription_tier).toBe('free');

      await approveClaim(body.id);
      const row = await claimRow(body.id);
      expect(row.review).toBe(0);
      expect(row.status).toBe('active');
      expect((await tierOf(host.user.id)).subscription_tier).toBe('portfolio');
    });

    it('can be cancelled, as the rules say, and the page says so', async () => {
      const host = await earned({ spread: false });
      const body = (await claim(host)).json();
      await cancelClaim(body.id);
      expect((await claimRow(body.id)).status).toBe('cancelled');
      expect((await tierOf(host.user.id)).subscription_tier).toBe('free');
      const page = (await get('/refer/joining', host)).json();
      expect(page.claim.deliveryNote).toContain('cancelled');
    });

    it('leaves friends who joined over hours alone', async () => {
      const host = await earned();
      const body = (await claim(host)).json();
      expect((await claimRow(body.id)).review).toBe(0);
    });
  });

  describe('the device call', () => {
    it('accepts the iPhone\'s hash, and keeps it for the phone rules', async () => {
      const who = await signup(app);
      const phone = newPhone();
      expect((await openApp(who, phone)).statusCode).toBe(204);
      const row = (await db().prepare('SELECT platform, android_id_hash, verdict FROM refer_devices WHERE user_id = ?').get(who.user.id)) as {
        platform: string;
        android_id_hash: string;
        verdict: string;
      };
      expect(row).toEqual({ platform: 'ios', android_id_hash: phone, verdict: 'unverified' });
    });

    it('still refuses what it never asked for', async () => {
      const who = await signup(app);
      expect((await post('/refer/device', who, {}, { platform: 'ios', somethingElse: 'x' })).statusCode).toBe(400);
    });
  });
});
