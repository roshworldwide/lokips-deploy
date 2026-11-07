import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { makeApp, signup, type TestUser } from './helpers.js';
import { getDb } from '../src/db.js';
import { chanceLabel } from '../src/lib/refer.js';
import { integrityVerdictOf } from '../src/lib/playIntegrity.js';

const BASE = '/api/v1';

/**
 * Refer & User Fest — Part C (migration 070).
 *
 * The two things worth a test here are the two that cost real money if they
 * are wrong: who counts as a referral, and the promise that one
 * `Idempotency-Key` can only ever draw one gift however many times the app
 * retries it.
 */
describe('refer', () => {
  let app: FastifyInstance;
  let host: TestUser;
  let code: string;

  const get = (url: string, who: TestUser) =>
    app.inject({ method: 'GET', url: `${BASE}${url}`, headers: who.auth });
  const post = (url: string, who: TestUser, headers: Record<string, string> = {}, payload?: object) =>
    app.inject({ method: 'POST', url: `${BASE}${url}`, headers: { ...who.auth, ...headers }, ...(payload ? { payload } : {}) });

  // What the app sends on opening: an account only counts once it has (C3).
  let phones = 0;
  const openApp = async (who: TestUser) =>
    post('/refer/device', who, {}, { platform: 'ios', iosDeviceHash: `phone-${Date.now()}-${++phones}` });

  beforeAll(async () => {
    app = await makeApp();
    // These tests are about a campaign with no window; refer-delivery.test.ts covers Diwali running.
    await getDb().prepare(`UPDATE refer_campaigns SET active = 0, starts_at = NULL, ends_at = NULL WHERE id = 'diwali'`).run();
    host = await signup(app);
    code = (await get('/refer/joining', host)).json().inviteCode;
  });
  afterAll(async () => {
    await app.close();
  });

  it('serves the hub the Android models expect', async () => {
    const res = await get('/refer', host);
    expect(res.statusCode).toBe(200);
    const hub = res.json();
    expect(hub.firstName).toBe('Test');
    expect(hub.joining).toMatchObject({ joined: 0, followed: 0, target: 5, canClaim: false, claim: null });
    expect(hub.joining.gifts.length).toBeGreaterThan(0);
    // Diwali seeds inactive (no window decided yet), and an inactive campaign
    // has no card at all rather than an empty one.
    expect(hub.diwali).toBeNull();
    expect(hub.fest).toEqual({ comingSoon: true });
  });

  it('mints one invite code and keeps it', async () => {
    expect(code).toMatch(/^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{8}$/);
    const again = (await get('/refer/joining', host)).json();
    expect(again.inviteCode).toBe(code);
    expect(again.inviteUrl).toBe(`https://lokips.com/invite/${code}`);
    expect(again.reason).toBeTruthy(); // the server words it; the app has no fallback
  });

  it('resolves an invite code publicly, and 404s an unknown one', async () => {
    const res = await app.inject({ method: 'GET', url: `${BASE}/invites/${code}` });
    expect(res.statusCode).toBe(200);
    expect(res.json().inviter).toMatchObject({ userId: host.user.id, handle: host.user.username, firstName: 'Test' });
    // Lower case too: these are typed by hand off a phone screen.
    expect((await app.inject({ method: 'GET', url: `${BASE}/invites/${code.toLowerCase()}` })).statusCode).toBe(200);
    expect((await app.inject({ method: 'GET', url: `${BASE}/invites/ZZZZZZZZ` })).statusCode).toBe(404);
  });

  it('accepts an unknown invite code at signup without failing signup', async () => {
    const res = await app.inject({
      method: 'POST',
      url: `${BASE}/auth/signup`,
      payload: {
        name: 'Bad Code',
        username: `badcode${Date.now().toString(36)}`.slice(0, 18),
        email: `badcode${Date.now().toString(36)}@example.com`,
        password: 'Lokips#Test7',
        inviteCode: 'ZZZZZZZZ',
      },
    });
    expect(res.statusCode).toBe(201);
    expect(res.json()).toMatchObject({ pending: true, inviteCodeInvalid: true });
  });

  it('counts a referral only once the friend also follows', async () => {
    const friend = await signup(app, { inviteCode: code });
    let hub = (await get('/refer', host)).json();
    // Signed up on the web, say: not until they've opened the app on a phone.
    expect(hub.joining).toMatchObject({ joined: 0, followed: 0, canClaim: false });

    await openApp(friend);
    hub = (await get('/refer', host)).json();
    expect(hub.joining).toMatchObject({ joined: 1, followed: 0, canClaim: false });

    expect((await post(`/follows/${host.user.id}`, friend)).statusCode).toBeLessThan(300);
    hub = (await get('/refer', host)).json();
    expect(hub.joining).toMatchObject({ joined: 1, followed: 1, canClaim: false });

    const page = (await get('/refer/joining', host)).json();
    expect(page.joined.map((p: { userId: string }) => p.userId)).toEqual([friend.user.id]);
    expect(page.followed.map((p: { userId: string }) => p.userId)).toEqual([friend.user.id]);
    expect(page.reason).toContain('1 of 5');
  });

  it('refuses a claim that is not earned', async () => {
    const res = await post('/refer/joining/claim', host, { 'idempotency-key': 'k-too-early' });
    expect(res.statusCode).toBe(409);
    expect(res.json().message).toContain('of 5');
  });

  it('requires an Idempotency-Key rather than drawing without one', async () => {
    expect((await post('/refer/joining/claim', host)).statusCode).toBe(400);
  });

  it('gives one gift per campaign, and the same key always gets that gift back', async () => {
    // Four more friends who join AND follow: five is the target.
    for (let i = 0; i < 4; i++) {
      const f = await signup(app, { inviteCode: code });
      await openApp(f);
      expect((await post(`/follows/${host.user.id}`, f)).statusCode).toBeLessThan(300);
    }
    // Earned, but the claim has to come from a phone too.
    let hub = (await get('/refer', host)).json();
    expect(hub.joining).toMatchObject({ joined: 5, followed: 5, canClaim: false });
    expect((await get('/refer/joining', host)).json().reason).toBe('Open Lokips on your phone once to verify it.');

    await openApp(host);
    hub = (await get('/refer', host)).json();
    expect(hub.joining).toMatchObject({ joined: 5, followed: 5, canClaim: true });

    const key = 'popup-key-1';
    const first = await post('/refer/joining/claim', host, { 'idempotency-key': key });
    expect(first.statusCode).toBe(200);
    const claim = first.json();
    expect(claim.gift).toBeTruthy();
    expect(claim.claimedAt).toMatch(/^\d{4}-\d\d-\d\dT/); // ISO-8601: the app Instant.parses it
    expect(claim.deliveryNote).toBeTruthy();

    // The retry the app makes when a reply never came back. Same gift, not a second one.
    const retry = await post('/refer/joining/claim', host, { 'idempotency-key': key });
    expect(retry.statusCode).toBe(200);
    expect(retry.json()).toEqual(claim);

    // A new pop-up is a new key, and that is a refusal — not another draw.
    const second = await post('/refer/joining/claim', host, { 'idempotency-key': 'popup-key-2' });
    expect(second.statusCode).toBe(409);
    expect(second.json().message).toContain('already claimed');

    // The hub now shows the claim and stops offering one.
    const after = (await get('/refer', host)).json();
    expect(after.joining.canClaim).toBe(false);
    expect(after.joining.claim.id).toBe(claim.id);
  });

  it('answers the device check 204 and says nothing about the verdict', async () => {
    const res = await post('/refer/device', host, {}, { platform: 'android', integrityToken: null, androidIdHash: 'a'.repeat(64) });
    expect(res.statusCode).toBe(204);
    expect(res.body).toBe('');
  });

  it('keeps the Diwali page answerable while the campaign has no window', async () => {
    const res = await get('/refer/diwali', host);
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ ended: true, canClaim: false, startsAt: null, endsAt: null });
    expect(res.json().reason).toBeTruthy();
  });

  it('words the odds the way a person reads them', () => {
    expect(chanceLabel(0.244)).toBe('24.4%');
    expect(chanceLabel(0.007)).toBe('0.7%');
    // Below a tenth of a percent "0.0%" reads as "never".
    expect(chanceLabel(1 / 3000)).toBe('1 in 3,000');
    expect(chanceLabel(0)).toBeNull();
  });

  it('passes an integrity verdict only when all four conditions hold', () => {
    const ok = {
      requestDetails: { requestPackageName: 'com.lokips.android', requestHash: 'nonce' },
      appIntegrity: { appRecognitionVerdict: 'PLAY_RECOGNIZED', packageName: 'com.lokips.android' },
      deviceIntegrity: { deviceRecognitionVerdict: ['MEETS_DEVICE_INTEGRITY', 'MEETS_BASIC_INTEGRITY'] },
    };
    expect(integrityVerdictOf(ok, 'com.lokips.android', 'nonce')).toBe('passed');
    // Someone else's app forwarding its own perfectly valid tokens.
    expect(integrityVerdictOf(ok, 'com.other.app', 'nonce')).toBe('failed');
    // A token captured from another handset and replayed.
    expect(integrityVerdictOf(ok, 'com.lokips.android', 'different-nonce')).toBe('failed');
    // An emulator.
    expect(
      integrityVerdictOf({ ...ok, deviceIntegrity: { deviceRecognitionVerdict: [] } }, 'com.lokips.android', 'nonce'),
    ).toBe('failed');
    // A modified APK.
    expect(
      integrityVerdictOf(
        { ...ok, appIntegrity: { appRecognitionVerdict: 'UNRECOGNIZED_VERSION', packageName: 'com.lokips.android' } },
        'com.lokips.android',
        'nonce',
      ),
    ).toBe('failed');
  });
});
