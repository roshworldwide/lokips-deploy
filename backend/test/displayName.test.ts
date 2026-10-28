import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { nameHasBadgeSymbols, NAME_RULE_MESSAGE } from '../src/lib/displayName.js';
import { makeApp, signup, uniqueSuffix } from './helpers.js';

const BASE = '/api/v1';

/** The same list the iOS profile editor refuses (DisplayNameRules). */
describe('nameHasBadgeSymbols', () => {
  it('refuses ticks and the old badge shapes', () => {
    for (const s of ['✓', '✔', '✅', '☑', '🗸', '🗹', '√', '🔵', '💠']) {
      expect(nameHasBadgeSymbols(`Raj ${s}`), s).toBe(true);
    }
  });

  it('refuses crowns, chess royalty, a shield, medals and a gem', () => {
    for (const s of ['👑', '♔', '♕', '♚', '♛', '🛡', '🏅', '🎖', '💎']) {
      expect(nameHasBadgeSymbols(`Raj ${s}`), s).toBe(true);
    }
  });

  it('catches the emoji forms with a variation selector', () => {
    expect(nameHasBadgeSymbols('Raj ✔️')).toBe(true);
    expect(nameHasBadgeSymbols('Raj 🛡️')).toBe(true);
    expect(nameHasBadgeSymbols('Raj 🎖️')).toBe(true);
  });

  it('allows ordinary names and other emoji', () => {
    for (const name of ['Raj Kumar', 'राज', 'Anaïs', 'Raj 🙂', 'Raj ♟', 'Raj ⭐']) {
      expect(nameHasBadgeSymbols(name), name).toBe(false);
    }
  });
});

describe('the name rule on sign-up and profile edit', () => {
  let app: FastifyInstance;
  beforeAll(async () => {
    app = await makeApp();
  });
  afterAll(async () => {
    await app.close();
  });

  it('refuses a crown at sign-up', async () => {
    const s = uniqueSuffix();
    const res = await app.inject({
      method: 'POST',
      url: `${BASE}/auth/signup`,
      payload: {
        name: 'Raj 👑',
        username: `u${s}`.replace(/[^a-z0-9_]/g, '').slice(0, 18),
        email: `e${s}@example.com`,
        password: 'Lokips#Test7',
        interests: [],
      },
    });
    expect(res.statusCode).toBe(422);
    expect(res.json()).toMatchObject({ code: 'NameNotAllowed', message: NAME_RULE_MESSAGE });
  });

  it('refuses a shield on PATCH /users/me', async () => {
    const u = await signup(app);
    const res = await app.inject({ method: 'PATCH', url: `${BASE}/users/me`, headers: u.auth, payload: { name: 'Raj 🛡️' } });
    expect(res.statusCode).toBe(422);
    expect(res.json().code).toBe('NameNotAllowed');

    const ok = await app.inject({ method: 'PATCH', url: `${BASE}/users/me`, headers: u.auth, payload: { name: 'Raj 🙂' } });
    expect(ok.statusCode).toBe(200);
  });
});
