import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { createHash, generateKeyPairSync, randomBytes, sign as edSign } from 'node:crypto';
import { isoCBOR } from '@simplewebauthn/server/helpers';
import { makeApp, signup, type TestUser } from './helpers.js';
import { currentCodeForTests } from '../src/lib/twoStep.js';
import { sweepExpiredExports } from '../src/lib/dataExport.js';
import { permanentlyDeleteUser } from '../src/lib/accountLifecycle.js';
import { env } from '../src/env.js';
import { getDb } from '../src/db.js';

/**
 * Settings v2 and account security — the contract the iOS Settings screen
 * (builds 51+, SettingsAPI.swift) decodes: the reason code in `error`, ISO
 * dates, JSON booleans, the whole document back from PATCH, "Confirm it's you"
 * kept on the session, and two-step / passkey logins.
 */
const BASE = '/api/v1';
const PASSWORD = 'Lokips#Test7';
const UA_PHONE = 'Lokips/52 CFNetwork/1568.100.1 Darwin/24.0.0';
const UA_WEB = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15';
const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{3})?Z$/;

describe('settings v2', () => {
  let app: FastifyInstance;
  let a: TestUser;
  let b: TestUser;

  const call = (method: string, url: string, who?: TestUser | { auth: Record<string, string> }, payload?: unknown, headers: Record<string, string> = {}) =>
    app.inject({
      method: method as 'GET',
      url: `${BASE}${url}`,
      headers: { ...(who ? who.auth : {}), ...headers },
      ...(payload !== undefined ? { payload: payload as object } : {}),
    });

  async function login(who: TestUser, ua = UA_PHONE) {
    const res = await call('POST', '/auth/login', undefined, { identifier: who.user.username, password: PASSWORD }, { 'user-agent': ua });
    expect(res.statusCode).toBe(200);
    return res.json();
  }
  const bearer = (token: string) => ({ auth: { authorization: `Bearer ${token}` } });

  async function reauth(who: { auth: Record<string, string> }) {
    const res = await call('POST', '/auth/reauth', who, { password: PASSWORD });
    expect(res.statusCode).toBe(200);
    return res.json();
  }

  beforeAll(async () => {
    app = await makeApp();
    a = await signup(app);
    b = await signup(app);
  });
  afterAll(async () => {
    await app.close();
  });

  describe('the settings document', () => {
    it('answers values, supported and summaries with exact types', async () => {
      const res = await call('GET', '/me/settings', a);
      expect(res.statusCode).toBe(200);
      const body = res.json();
      expect(body.values['privacy.private_account']).toBe(false);
      expect(body.values['messages.read_receipts']).toBe(true);
      expect(body.values['notifications.pause']).toBe('off');
      expect(body.values['notifications.paused_until']).toBeNull();
      for (const [k, v] of Object.entries(body.values)) {
        // null only for the time keys (a null bool reads as OFF in the app)
        if (v === null) expect(['notifications.paused_until', 'study.manual_until', 'study.skip_until', 'checkup.completed_at']).toContain(k);
      }
      expect(body.supported).toEqual(expect.arrayContaining(['sessions', 'two_step', 'privacy.private_account', 'muted_words.v2', 'interests.catalog']));
      // Held back: not enforced (posts.replies), or not set up yet (passkeys, grievance).
      expect(body.supported).not.toContain('posts.replies');
      expect(body.supported).not.toContain('passkeys');
      expect(body.supported).not.toContain('grievance');
      const s = body.summaries;
      expect(s.two_step).toBe('off');
      expect(typeof s.passkeys).toBe('number');
      expect(typeof s.sessions).toBe('number');
      expect(Array.isArray(s.identities)).toBe(true);
      expect(typeof s.plan).toBe('string');
      expect(s.verification).toBe('not_verified');
      for (const n of Object.values(s.lists)) expect(typeof n).toBe('number');
      expect(typeof s.muted_words).toBe('number');
      expect(typeof s.interests).toBe('number');
      expect(s.account_status).toBe('good');
      expect(body.timeZone).toBeUndefined();
    });

    it('stores the time zone and echoes it, and PATCH answers the whole document', async () => {
      const res = await call('PATCH', '/me/settings', a, { changes: {}, timeZone: 'Asia/Kolkata' });
      expect(res.statusCode).toBe(200);
      expect(res.json().timeZone).toBe('Asia/Kolkata');
      expect(res.json().supported.length).toBeGreaterThan(10);
      expect((await call('GET', '/me/settings', a)).json().timeZone).toBe('Asia/Kolkata');
      const bad = await call('PATCH', '/me/settings', a, { changes: {}, timeZone: 'Mars/Olympus' });
      expect(bad.statusCode).toBe(400);
      expect(bad.json().error).toBe('invalid_value');
    });

    it('maps the private account onto the existing column, and search engines reads off while private', async () => {
      const res = await call('PATCH', '/me/settings', a, { changes: { 'privacy.private_account': true } });
      expect(res.statusCode).toBe(200);
      expect(res.json().values['privacy.private_account']).toBe(true);
      expect(res.json().values['privacy.search_engines']).toBe(false);
      const row = (await getDb().prepare('SELECT is_private FROM users WHERE id = ?').get(a.user.id)) as { is_private: number };
      expect(row.is_private).toBe(1);
      const back = await call('PATCH', '/me/settings', a, { changes: { 'privacy.private_account': false } });
      expect(back.json().values['privacy.search_engines']).toBe(true);
    });

    it('refuses wrong types and unsupported keys in the shape the app reads', async () => {
      const wrong = await call('PATCH', '/me/settings', a, { changes: { 'messages.read_receipts': 1 } });
      expect(wrong.statusCode).toBe(400);
      expect(wrong.json()).toMatchObject({ error: 'invalid_value', key: 'messages.read_receipts' });
      const option = await call('PATCH', '/me/settings', a, { changes: { 'drops.audience': 'nobody' } });
      expect(option.statusCode).toBe(400);
      expect(option.json().error).toBe('invalid_value');
      const held = await call('PATCH', '/me/settings', a, { changes: { 'posts.replies': 'following' } });
      expect(held.statusCode).toBe(400);
      expect(held.json().error).toBe('not_allowed');
    });

    it('computes the pause end, and stores the server time for the checkup', async () => {
      const before = Date.now();
      const res = await call('PATCH', '/me/settings', a, { changes: { 'notifications.pause': '1h' } });
      expect(res.statusCode).toBe(200);
      const until = res.json().values['notifications.paused_until'];
      expect(until).toMatch(ISO);
      expect(Date.parse(until) - before).toBeGreaterThan(59 * 60 * 1000);
      expect(Date.parse(until) - before).toBeLessThan(61 * 60 * 1000);
      expect(res.json().values['notifications.pause']).toBe('1h');
      const off = await call('PATCH', '/me/settings', a, { changes: { 'notifications.pause': 'off' } });
      expect(off.json().values['notifications.paused_until']).toBeNull();
      const checkup = await call('PATCH', '/me/settings', a, { changes: { 'checkup.completed_at': 'now' } });
      expect(checkup.json().values['checkup.completed_at']).toMatch(ISO);
    });

    it('signs out (plain 401) only without a live session', async () => {
      const res = await call('GET', '/me/settings');
      expect(res.statusCode).toBe(401);
      expect(res.json().error).not.toBe('reauth_required');
    });
  });

  describe('sessions', () => {
    it('lists devices from the user agent, current first, and logs others out', async () => {
      const u = await signup(app);
      const web = await login(u, UA_WEB);
      const phone = await login(u, UA_PHONE);
      const res = await call('GET', '/me/sessions', bearer(phone.token));
      expect(res.statusCode).toBe(200);
      const list = res.json();
      expect(Array.isArray(list)).toBe(true);
      expect(list[0].current).toBe(true);
      expect(list[0].device).toBe('iPhone');
      expect(list[0].app).toBe('Lokips (build 52)');
      expect(list[0].lastActiveAt).toMatch(ISO);
      const webRow = list.find((s: { app?: string }) => s.app === 'Safari (web)');
      expect(webRow).toBeTruthy();
      expect(webRow.device).toBe('Mac');

      // Not gated: no reauth needed.
      const del = await call('DELETE', `/me/sessions/${webRow.id}`, bearer(phone.token));
      expect(del.statusCode).toBe(200);
      expect((await call('GET', '/me/settings', bearer(web.token))).statusCode).toBe(401);

      const others = await call('POST', '/me/sessions/revoke-others', bearer(phone.token));
      expect(others.statusCode).toBe(200);
      expect((await call('GET', '/me/settings', u)).statusCode).toBe(401);
      expect((await call('GET', '/me/settings', bearer(phone.token))).statusCode).toBe(200);
    });

    it("can't log out someone else's device", async () => {
      const mine = (await call('GET', '/me/sessions', a)).json()[0].id;
      const res = await call('DELETE', `/me/sessions/${mine}`, b);
      expect(res.statusCode).toBe(404);
    });
  });

  describe('confirm it’s you, and two-step verification', () => {
    let u: TestUser;
    let backupCodes: string[];

    beforeAll(async () => {
      u = await signup(app);
    });

    it('gates setup with reauth_required in `error`, and checks the password', async () => {
      const gated = await call('POST', '/me/two-step/setup', u);
      expect(gated.statusCode).toBe(401);
      expect(gated.json().error).toBe('reauth_required');
      const wrong = await call('POST', '/auth/reauth', u, { password: 'not-it-1' });
      expect(wrong.statusCode).toBe(401);
      expect(wrong.json().error).toBe('wrong_password');
      expect(await reauth(u)).toEqual({ confirmed: true });
    });

    it('sets up with a QR url and confirms with a code into ten backup codes', async () => {
      const setup = await call('POST', '/me/two-step/setup', u);
      expect(setup.statusCode).toBe(200);
      const { secret, otpauthUrl } = setup.json();
      expect(secret).toMatch(/^[A-Z2-7]{16,}$/);
      expect(otpauthUrl).toContain('otpauth://totp/');
      expect(otpauthUrl).toContain('issuer=Lokips');

      const wrong = await call('POST', '/me/two-step/confirm', u, { code: '000000' });
      expect(wrong.statusCode).toBe(401);
      expect(wrong.json().error).toBe('wrong_code');

      const code = await currentCodeForTests(u.user.id, Date.now(), true);
      const ok = await call('POST', '/me/two-step/confirm', u, { code });
      expect(ok.statusCode).toBe(200);
      backupCodes = ok.json().backupCodes;
      expect(backupCodes).toHaveLength(10);
      expect(new Set(backupCodes).size).toBe(10);

      const state = (await call('GET', '/me/two-step', u)).json();
      expect(state).toMatchObject({ enabled: true, backupCodesLeft: 10 });
      expect(state.enabledAt).toMatch(ISO);
      expect((await call('GET', '/me/settings', u)).json().summaries.two_step).toBe('on');
    });

    it('asks for the code at login, without a token or user', async () => {
      const res = await call('POST', '/auth/login', undefined, { identifier: u.user.username, password: PASSWORD });
      expect(res.statusCode).toBe(200);
      const body = res.json();
      expect(body.challenge).toBe('two_step');
      expect(body.challengeId).toMatch(/^tsc_/);
      expect(body.token).toBeUndefined();
      expect(body.user).toBeUndefined();

      const wrong = await call('POST', '/auth/login/two-step', undefined, { challengeId: body.challengeId, code: '000000' });
      expect(wrong.statusCode).toBe(401);
      // The next time step's code (accepted within the window, never replayed).
      const code = await currentCodeForTests(u.user.id, Date.now() + 30_000);
      const ok = await call('POST', '/auth/login/two-step', undefined, { challengeId: body.challengeId, code });
      expect(ok.statusCode).toBe(200);
      expect(ok.json().token).toBeTruthy();
      expect(ok.json().user.id).toBe(u.user.id);
      // Single use.
      const again = await call('POST', '/auth/login/two-step', undefined, { challengeId: body.challengeId, code });
      expect(again.statusCode).toBe(409);
      // The same code can't be used twice, even on a new challenge.
      const second = (await call('POST', '/auth/login', undefined, { identifier: u.user.username, password: PASSWORD })).json();
      const replay = await call('POST', '/auth/login/two-step', undefined, { challengeId: second.challengeId, code });
      expect(replay.statusCode).toBe(401);
    });

    it('takes a backup code once, ignoring case, spaces and dashes', async () => {
      const ch = (await call('POST', '/auth/login', undefined, { identifier: u.user.username, password: PASSWORD })).json();
      const typed = ` ${backupCodes[0].replace('-', '').toUpperCase()} `;
      const ok = await call('POST', '/auth/login/two-step', undefined, { challengeId: ch.challengeId, backupCode: typed });
      expect(ok.statusCode).toBe(200);
      const ch2 = (await call('POST', '/auth/login', undefined, { identifier: u.user.username, password: PASSWORD })).json();
      const reused = await call('POST', '/auth/login/two-step', undefined, { challengeId: ch2.challengeId, backupCode: backupCodes[0] });
      expect(reused.statusCode).toBe(401);
      expect((await call('GET', '/me/two-step', u)).json().backupCodesLeft).toBe(9);
    });

    it('needs the code after the password when reauthing, on the same session', async () => {
      const fresh = await login(u).catch(() => null);
      expect(fresh?.challenge).toBe('two_step');
      // u's own session: password first.
      const step1 = await call('POST', '/auth/reauth', u, { password: PASSWORD });
      expect(step1.json()).toEqual({ challenge: 'two_step' });
      const bad = await call('POST', '/auth/reauth', u, { totp: '000000' });
      expect(bad.statusCode).toBe(401);
      expect(bad.json().error).toBe('wrong_code');
      // The login test already spent the next step's code, and replay
      // protection refuses it until the clock moves on; forget it here rather
      // than wait 30 s.
      await getDb().prepare('UPDATE user_two_step SET last_used_step = NULL WHERE user_id = ?').run(u.user.id);
      const code = await currentCodeForTests(u.user.id, Date.now());
      const step2 = await call('POST', '/auth/reauth', u, { totp: code });
      expect(step2.json()).toEqual({ confirmed: true });
      // New backup codes replace the old ones.
      const fresh2 = await call('POST', '/me/two-step/backup-codes', u);
      expect(fresh2.statusCode).toBe(200);
      expect(fresh2.json().backupCodes).toHaveLength(10);
      expect(fresh2.json().backupCodes).not.toContain(backupCodes[1]);
    });

    it('refuses a code step with no password step on that session', async () => {
      const other = await signup(app);
      const res = await call('POST', '/auth/reauth', other, { totp: '123456' });
      expect(res.statusCode).toBe(400);
      expect(res.json().error).toBe('not_allowed');
    });

    it('ends a login challenge after five wrong codes', async () => {
      const v = await signup(app);
      await reauth(v);
      await call('POST', '/me/two-step/setup', v);
      await call('POST', '/me/two-step/confirm', v, { code: await currentCodeForTests(v.user.id, Date.now(), true) });
      const ch = (await call('POST', '/auth/login', undefined, { identifier: v.user.username, password: PASSWORD })).json();
      const codes: number[] = [];
      for (let i = 0; i < 5; i++) {
        codes.push((await call('POST', '/auth/login/two-step', undefined, { challengeId: ch.challengeId, code: '000000' })).statusCode);
      }
      expect(codes).toEqual([401, 401, 401, 401, 409]);
    });

    it('turns off (gated)', async () => {
      const off = await call('DELETE', '/me/two-step', u);
      expect(off.statusCode).toBe(200);
      expect((await call('GET', '/me/two-step', u)).json()).toEqual({ enabled: false });
      const res = await call('POST', '/auth/login', undefined, { identifier: u.user.username, password: PASSWORD });
      expect(res.json().token).toBeTruthy();
    });
  });

  describe('passkeys (software authenticator)', () => {
    const was = env.PASSKEYS_ENABLED;
    const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
    const credId = randomBytes(16);
    const b64u = (b: Buffer | Uint8Array) => Buffer.from(b).toString('base64url');
    const rpHash = createHash('sha256').update('lokips.com').digest();
    let userHandle = '';

    beforeAll(() => {
      (env as { PASSKEYS_ENABLED: boolean }).PASSKEYS_ENABLED = true;
    });
    afterAll(() => {
      (env as { PASSKEYS_ENABLED: boolean }).PASSKEYS_ENABLED = was;
    });

    function cosePublicKey(): Uint8Array {
      const jwk = publicKey.export({ format: 'jwk' }) as { x: string; y: string };
      return isoCBOR.encode(
        new Map<number, number | Uint8Array>([
          [1, 2],
          [3, -7],
          [-1, 1],
          [-2, new Uint8Array(Buffer.from(jwk.x, 'base64url'))],
          [-3, new Uint8Array(Buffer.from(jwk.y, 'base64url'))],
        ]),
      );
    }

    it('reports the flag to the login screen', async () => {
      expect((await call('GET', '/auth/config')).json()).toEqual({ passkeys: true });
    });

    it('registers through the gate and answers a Passkey with an id', async () => {
      const gated = await call('POST', '/me/passkeys/options', b);
      expect(gated.json().error).toBe('reauth_required');
      await reauth(b);
      const opts = (await call('POST', '/me/passkeys/options', b)).json();
      expect(opts.challenge).toBeTruthy();
      expect(opts.user.id).toBeTruthy();
      expect(opts.user.name).toBe(b.user.username);
      userHandle = opts.user.id;

      const clientDataJSON = Buffer.from(JSON.stringify({ type: 'webauthn.create', challenge: opts.challenge, origin: 'https://lokips.com' }));
      const counter = Buffer.alloc(4);
      const idLen = Buffer.alloc(2);
      idLen.writeUInt16BE(credId.length);
      const authData = Buffer.concat([rpHash, Buffer.from([0x45]), counter, Buffer.alloc(16), idLen, credId, Buffer.from(cosePublicKey())]);
      const attestationObject = isoCBOR.encode(new Map<string, unknown>([['fmt', 'none'], ['attStmt', new Map()], ['authData', new Uint8Array(authData)]]) as never);
      const res = await call('POST', '/me/passkeys', b, {
        id: b64u(credId),
        rawId: b64u(credId),
        type: 'public-key',
        authenticatorAttachment: 'platform',
        clientExtensionResults: {},
        response: { clientDataJSON: b64u(clientDataJSON), attestationObject: b64u(attestationObject) },
      }, { 'user-agent': UA_PHONE });
      expect(res.statusCode).toBe(200);
      expect(res.json().id).toMatch(/^pk_/);
      expect(res.json().name).toBe('iPhone');
      const list = (await call('GET', '/me/passkeys', b)).json();
      expect(list).toHaveLength(1);
      expect(list[0].createdAt).toMatch(ISO);
      expect((await call('GET', '/me/settings', b)).json().summaries.passkeys).toBe(1);
    });

    // flags: 0x01 user present, 0x04 user verified (Face ID / passcode).
    function assertion(challenge: string, signCount: number, flags = 0x05) {
      const clientDataJSON = Buffer.from(JSON.stringify({ type: 'webauthn.get', challenge, origin: 'https://lokips.com' }));
      const counter = Buffer.alloc(4);
      counter.writeUInt32BE(signCount);
      const authData = Buffer.concat([rpHash, Buffer.from([flags]), counter]);
      const signature = edSign('sha256', Buffer.concat([authData, createHash('sha256').update(clientDataJSON).digest()]), privateKey);
      return {
        id: b64u(credId),
        rawId: b64u(credId),
        type: 'public-key',
        authenticatorAttachment: 'platform',
        clientExtensionResults: {},
        response: {
          clientDataJSON: b64u(clientDataJSON),
          authenticatorData: b64u(authData),
          signature: b64u(signature),
          userHandle,
        },
      };
    }

    it('logs in with it (no two-step step), and a challenge works once', async () => {
      const { challenge } = (await call('POST', '/auth/passkey/options')).json();
      const body = assertion(challenge, 1);
      const res = await call('POST', '/auth/passkey', undefined, body);
      expect(res.statusCode).toBe(200);
      expect(res.json().token).toBeTruthy();
      expect(res.json().user.id).toBe(b.user.id);
      expect(res.json().challenge).toBeUndefined();
      const replay = await call('POST', '/auth/passkey', undefined, body);
      expect(replay.statusCode).toBe(401);
    });

    it('refuses a signature from another key', async () => {
      const { challenge } = (await call('POST', '/auth/passkey/options')).json();
      const body = assertion(challenge, 2);
      body.response.signature = b64u(randomBytes(70));
      expect((await call('POST', '/auth/passkey', undefined, body)).statusCode).toBe(401);
    });

    it('refuses a passkey the device did not verify (a tap alone)', async () => {
      const { challenge } = (await call('POST', '/auth/passkey/options')).json();
      expect((await call('POST', '/auth/passkey', undefined, assertion(challenge, 3, 0x01))).statusCode).toBe(401);
    });

    it('deletes it (gated)', async () => {
      const id = (await call('GET', '/me/passkeys', b)).json()[0].id;
      expect((await call('DELETE', `/me/passkeys/${id}`, b)).statusCode).toBe(200);
      expect((await call('GET', '/me/passkeys', b)).json()).toEqual([]);
    });
  });

  describe('account pages', () => {
    it('changes the email with a code, refusing one already taken', async () => {
      const u = await signup(app);
      const gated = await call('POST', '/me/email-change', u, { newEmail: 'x@example.com' });
      expect(gated.json().error).toBe('reauth_required');
      await reauth(u);
      const taken = await call('POST', '/me/email-change', u, { newEmail: (await call('GET', '/auth/me', a)).json().user.email });
      expect(taken.statusCode).toBe(409);
      expect(taken.json().error).toBe('email_taken');
      const newEmail = `new${Date.now()}@example.com`;
      const start = await call('POST', '/me/email-change', u, { newEmail });
      expect(start.statusCode).toBe(200);
      const wrong = await call('POST', '/me/email-change/confirm', u, { code: '000000' === start.json().devCode ? '111111' : '000000' });
      expect(wrong.statusCode).toBe(401);
      expect(wrong.json().error).toBe('wrong_code');
      const ok = await call('POST', '/me/email-change/confirm', u, { code: start.json().devCode });
      expect(ok.statusCode).toBe(200);
      expect((await call('GET', '/auth/me', u)).json().user.email).toBe(newEmail);
    });

    it('prepares a data download once a day, with a signed link that opens without a login', async () => {
      const u = await signup(app);
      expect((await call('GET', '/me/exports/latest', u)).json()).toEqual({ status: 'none' });
      expect((await call('POST', '/me/exports', u)).json().error).toBe('reauth_required');
      await reauth(u);
      expect((await call('POST', '/me/exports', u)).statusCode).toBe(200);
      const again = await call('POST', '/me/exports', u);
      expect(again.statusCode).toBe(429);
      expect(again.json().error).toBe('locked');
      let latest = { status: 'preparing' } as { status: string; expiresAt?: string; emailMasked?: string };
      for (let i = 0; i < 50 && latest.status !== 'ready'; i++) {
        await new Promise((r) => setTimeout(r, 50));
        latest = (await call('GET', '/me/exports/latest', u)).json();
      }
      expect(latest.status).toBe('ready');
      expect(latest.expiresAt).toMatch(ISO);
      expect(latest.emailMasked).toContain('•');
      const link = (await call('POST', '/me/exports/latest/link', u)).json();
      expect(link.expiresAt).toMatch(ISO);
      const url = new URL(link.url);
      const dl = await app.inject({ method: 'GET', url: url.pathname + url.search });
      expect(dl.statusCode).toBe(200);
      expect(dl.headers['content-type']).toBe('application/zip');
      expect(dl.rawPayload.subarray(0, 2).toString()).toBe('PK');
      const tampered = await app.inject({ method: 'GET', url: url.pathname + url.search.replace(/sig=./, 'sig=0') });
      expect(tampered.statusCode).toBe(403);
    });

    it('keeps muted words on the server, de-duplicated, and hides them from the feed', async () => {
      const u = await signup(app);
      const author = await signup(app);
      await call('POST', `/follows/${author.user.id}`, u);
      const post = await call('POST', '/posts', author, { content: 'Big spoilers ahead for the finale' });
      expect(post.statusCode).toBeLessThan(300);
      const postId = post.json().post?.id ?? post.json().id;
      const ids = async (q = '') =>
        ((await call('GET', `/feed/following${q}`, u)).json().posts as { id: string }[]).map((p) => p.id);
      expect(await ids()).toContain(postId);
      // The app's own list, as ?muted= (one per line).
      expect(await ids(`?muted=${encodeURIComponent('finale\nother')}`)).not.toContain(postId);

      const added = await call('POST', '/me/muted-words', u, { text: 'spoilers', duration: 'forever', scope: ['posts'] });
      expect(added.statusCode).toBe(200);
      expect(added.json()).toMatchObject({ text: 'spoilers', expiresAt: null, scope: ['posts'] });
      const dup = await call('POST', '/me/muted-words', u, { text: 'spoilers', duration: '7d', scope: ['posts'] });
      expect(dup.json().id).toBe(added.json().id);
      expect(dup.json().expiresAt).toMatch(ISO);
      expect((await call('GET', '/me/muted-words', u)).json()).toHaveLength(1);
      expect((await call('GET', '/me/settings', u)).json().summaries.muted_words).toBe(1);
      expect(await ids()).not.toContain(postId);
      expect((await call('GET', '/feed', u)).statusCode).toBe(200);
      expect((await call('GET', `/feed?muted=${encodeURIComponent('x')}`, u)).statusCode).toBe(200);

      const patched = await call('PATCH', `/me/muted-words/${added.json().id}`, u, { duration: 'forever', scope: ['message_requests'] });
      expect(patched.json()).toMatchObject({ expiresAt: null, scope: ['message_requests'] });
      expect(await ids()).toContain(postId);
      expect((await call('DELETE', `/me/muted-words/${added.json().id}`, u)).statusCode).toBe(200);
      expect((await call('GET', '/me/muted-words', u)).json()).toEqual([]);
    });

    it('hides a message request that contains a word muted for requests', async () => {
      const u = await signup(app);
      const stranger = await signup(app);
      await call('POST', '/me/muted-words', u, { text: 'crypto', duration: 'forever', scope: ['message_requests'] });
      const cid = (await call('POST', '/conversations', stranger, { targetUserId: u.user.id })).json().conversationId;
      await call('POST', `/conversations/${cid}/messages`, stranger, { body: 'Hey, want some CRYPTO tips?' });
      const inbox = (await call('GET', '/conversations', u)).json().conversations as { id: string }[];
      expect(inbox.map((c) => c.id)).not.toContain(cid);
      // The sender still sees their own chat.
      expect(((await call('GET', '/conversations', stranger)).json().conversations as { id: string }[]).map((c) => c.id)).toContain(cid);
    });

    it('keeps people lists with handle / avatarUrl / isVerified / plan, and counts them', async () => {
      const u = await signup(app);
      expect((await call('PUT', `/me/lists/close_friends/${b.user.id}`, u)).statusCode).toBe(200);
      expect((await call('PUT', `/me/lists/close_friends/${b.user.id}`, u)).statusCode).toBe(200);
      const list = (await call('GET', '/me/lists/close_friends', u)).json();
      expect(list.cursor).toBeNull();
      expect(list.people).toHaveLength(1);
      expect(list.people[0]).toMatchObject({ id: b.user.id, handle: b.user.username, isVerified: false, plan: 'free' });
      expect((await call('GET', '/me/settings', u)).json().summaries.lists.close_friends).toBe(1);
      expect((await call('PUT', `/me/lists/close_friends/${u.user.id}`, u)).statusCode).toBe(400);
      expect((await call('PUT', '/me/lists/everyone/x', u)).statusCode).toBe(400);
      expect((await call('DELETE', `/me/lists/close_friends/${b.user.id}`, u)).statusCode).toBe(200);
      expect((await call('GET', '/me/lists/close_friends', u)).json().people).toEqual([]);
    });

    it('serves the interests catalog with the old titles as ids', async () => {
      const cat = (await call('GET', '/interests', a)).json();
      expect(Array.isArray(cat)).toBe(true);
      const topics = cat.flatMap((g: { topics: { id: string; title: string }[] }) => g.topics);
      expect(topics.map((t: { id: string }) => t.id)).toEqual(expect.arrayContaining(['AI & ML', 'Web Dev', 'Startups', 'News']));
      expect(topics).toHaveLength(20);
      for (const t of topics) expect(t.id).toBe(t.title);
    });

    it('answers the smaller pages', async () => {
      expect((await call('GET', '/legal/grievance-officer', a)).statusCode).toBe(404);
      expect((await call('GET', '/me/identities', a)).json()).toEqual([]);
      const status = (await call('GET', '/me/account-status', a)).json();
      expect(status).toMatchObject({ standing: 'good', items: [] });
      expect((await call('GET', '/me/subscription', a)).json()).toMatchObject({ plan: 'free', status: 'none' });
      expect((await call('GET', '/me/verification', a)).json()).toEqual({ state: 'not_verified' });
      const job = (await call('POST', '/me/posts/remove-location', a)).json();
      expect((await call('GET', `/me/jobs/${job.jobId}`, a)).json()).toEqual({ status: 'done', count: 0 });
      expect((await call('DELETE', '/me/feed/not-interested', a)).statusCode).toBe(200);
      await call('PATCH', '/me/settings', a, { changes: {} });
      expect((await call('DELETE', '/me/contacts', a)).statusCode).toBe(200);
      expect((await call('GET', '/me/settings', a)).json().values['ai.contacts_sync']).toBe(false);
    });

    it('takes a problem report and answers its reference', async () => {
      const ok = await call('POST', '/support/problems', a, {
        category: 'not_working',
        description: 'The feed does not load after I log in.',
        appVersion: '1.0.21 (52)',
        platform: 'ios',
        osVersion: '26.1',
        device: 'iPhone17,3',
      });
      expect(ok.statusCode).toBe(200);
      expect(ok.json().reference).toMatch(/^LKP-\d{5}$/);
      const short = await call('POST', '/support/problems', a, { category: 'other', description: 'short' });
      expect(short.statusCode).toBe(400);
      expect(short.json().error).toBe('invalid_value');
    });

    it('lists the posts the person reported', async () => {
      const author = await signup(app);
      const post = await call('POST', '/posts', author, { content: 'report me' });
      const postId = post.json().post?.id ?? post.json().id;
      const rep = await call('POST', `/posts/${postId}/report`, b, { reason: 'spam' });
      expect(rep.statusCode).toBeLessThan(300);
      const list = (await call('GET', '/me/reports', b)).json();
      const row = list.find((r: { target: string }) => r.target === 'post');
      expect(row).toMatchObject({ status: 'in_review', targetLabel: `A post by @${author.user.username}` });
      expect(row.createdAt).toMatch(ISO);
    });
  });

  describe('profile', () => {
    it('shows the profile as a stranger or a follower would see it', async () => {
      const u = await signup(app);
      await call('PATCH', '/me/settings', u, { changes: { 'privacy.private_account': true } });
      const asPublic = await call('GET', '/users/me/profile?viewAs=public', u);
      expect(asPublic.statusCode).toBe(200);
      expect(asPublic.json()).toMatchObject({ id: u.user.id, username: u.user.username, isLocked: true, dropsRing: 'none' });
      const asFollower = (await call('GET', '/users/me/profile?viewAs=follower', u)).json();
      expect(asFollower.isLocked).toBe(false);
      expect(asFollower.name).toBe(u.user.name);
      expect(asFollower.email).toBeUndefined();
    });

    it('refuses names with tick or badge symbols with the exact text', async () => {
      for (const name of ['Riya ✓', 'Riya ✔️', 'Riya 🔵', 'Riya √']) {
        const res = await call('PATCH', '/users/me', a, { name });
        expect(res.statusCode).toBe(422);
        expect(res.json().message).toBe("Names can't include check marks or badge symbols.");
      }
      expect((await call('PATCH', '/users/me', a, { name: 'Riya S' })).statusCode).toBe(200);
    });

    it('marks posts with the author’s verified badge as a boolean', async () => {
      const post = await call('POST', '/posts', a, { content: 'badge check' });
      const postId = post.json().post?.id ?? post.json().id;
      const one = (await call('GET', `/posts/${postId}`, a)).json();
      expect(one.post?.authorIsVerified ?? one.authorIsVerified).toBe(false);
    });
  });

  describe('hardening', () => {
    it('spends two-step tries before checking, so parallel guesses get five between them', async () => {
      const v = await signup(app);
      await reauth(v);
      await call('POST', '/me/two-step/setup', v);
      await call('POST', '/me/two-step/confirm', v, { code: await currentCodeForTests(v.user.id, Date.now(), true) });
      const ch = (await call('POST', '/auth/login', undefined, { identifier: v.user.username, password: PASSWORD })).json();
      const burst = await Promise.all(
        Array.from({ length: 25 }, () => call('POST', '/auth/login/two-step', undefined, { challengeId: ch.challengeId, code: '000000' })),
      );
      const checked = burst.filter((r) => r.statusCode === 401).length;
      expect(checked).toBeLessThanOrEqual(4);
      const row = (await getDb().prepare('SELECT attempts FROM login_challenges WHERE id = ?').get(ch.challengeId)) as { attempts: number };
      expect(row.attempts).toBe(5);
      // Even the right code can't use that challenge any more.
      const code = await currentCodeForTests(v.user.id, Date.now() + 30_000);
      expect((await call('POST', '/auth/login/two-step', undefined, { challengeId: ch.challengeId, code })).statusCode).toBe(409);
    });

    it('adds the same muted word twice at once without an error', async () => {
      const u = await signup(app);
      const both = await Promise.all([1, 2].map(() => call('POST', '/me/muted-words', u, { text: 'race', duration: 'forever', scope: ['posts'] })));
      expect(both.map((r) => r.statusCode)).toEqual([200, 200]);
      expect(both[0].json().id).toBe(both[1].json().id);
      expect((await call('GET', '/me/muted-words', u)).json()).toHaveLength(1);
    });

    it('deletes a data download once its 7 days are up', async () => {
      const u = await signup(app);
      await reauth(u);
      await call('POST', '/me/exports', u);
      let latest = { status: '' };
      for (let i = 0; i < 50 && latest.status !== 'ready'; i++) {
        await new Promise((r) => setTimeout(r, 50));
        latest = (await call('GET', '/me/exports/latest', u)).json();
      }
      const row = (await getDb().prepare('SELECT id, storage_ref FROM data_exports WHERE user_id = ?').get(u.user.id)) as {
        id: string;
        storage_ref: string;
      };
      const { existsSync } = await import('node:fs');
      const { resolve } = await import('node:path');
      const file = resolve(process.cwd(), env.UPLOAD_DIR, '.private', row.storage_ref.replace(/^private:/, ''));
      expect(existsSync(file)).toBe(true);
      await getDb().prepare('UPDATE data_exports SET expires_at = ? WHERE id = ?').run(Date.now() - 1, row.id);
      expect(await sweepExpiredExports()).toBeGreaterThanOrEqual(1);
      expect(existsSync(file)).toBe(false);
      expect((await call('GET', '/me/exports/latest', u)).json()).toEqual({ status: 'none' });
    });

    it('scrubs the new account data and files when an account is deleted', async () => {
      const u = await signup(app);
      const other = await signup(app);
      await reauth(u);
      await call('POST', '/me/two-step/setup', u);
      await call('POST', '/me/two-step/confirm', u, { code: await currentCodeForTests(u.user.id, Date.now(), true) });
      await call('PATCH', '/me/settings', u, { changes: { 'drops.audience': 'everyone' } });
      await call('POST', '/me/muted-words', u, { text: 'gone', duration: 'forever', scope: ['posts'] });
      await call('PUT', `/me/lists/close_friends/${other.user.id}`, u);
      await call('PUT', `/me/lists/close_friends/${u.user.id}`, other);
      await call('POST', '/me/exports', u);
      for (let i = 0; i < 50; i++) {
        if ((await call('GET', '/me/exports/latest', u)).json().status === 'ready') break;
        await new Promise((r) => setTimeout(r, 50));
      }
      const exp = (await getDb().prepare('SELECT storage_ref FROM data_exports WHERE user_id = ?').get(u.user.id)) as { storage_ref: string };
      const { existsSync } = await import('node:fs');
      const { resolve } = await import('node:path');
      const archive = resolve(process.cwd(), env.UPLOAD_DIR, '.private', exp.storage_ref.replace(/^private:/, ''));
      expect(existsSync(archive)).toBe(true);
      await permanentlyDeleteUser(u.user.id);
      for (const table of ['user_settings', 'user_two_step', 'muted_words', 'data_exports', 'user_lists']) {
        const n = (await getDb().prepare(`SELECT COUNT(*)::int AS n FROM ${table} WHERE user_id = ?`).get(u.user.id)) as { n: number };
        expect(`${table}:${n.n}`).toBe(`${table}:0`);
      }
      const onOthers = (await getDb().prepare('SELECT COUNT(*)::int AS n FROM user_lists WHERE member_id = ?').get(u.user.id)) as { n: number };
      expect(onOthers.n).toBe(0);
      await new Promise((r) => setTimeout(r, 50));
      expect(existsSync(archive)).toBe(false);
    });
  });
});
