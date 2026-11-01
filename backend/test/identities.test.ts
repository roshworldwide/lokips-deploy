import { describe, it, expect, afterAll } from 'vitest';
import { env } from '../src/env.js';
import { checkClaims, identitiesEnabled, isProvider } from '../src/lib/identities.js';

const was = env.GOOGLE_CLIENT_IDS;
afterAll(() => {
  env.GOOGLE_CLIENT_IDS = was;
});

const now = Date.parse('2026-11-02T10:00:00Z');
const claims = (over: Record<string, unknown> = {}) => ({
  iss: 'https://accounts.google.com',
  aud: 'web-client-1',
  sub: '1234567890',
  email: 'a@example.com',
  email_verified: true,
  exp: now / 1000 + 600,
  ...over,
});

describe('linked sign-in claims', () => {
  it('is off until a client id is configured', () => {
    env.GOOGLE_CLIENT_IDS = '';
    expect(identitiesEnabled()).toBe(false);
    env.GOOGLE_CLIENT_IDS = 'web-client-1, web-client-2';
    expect(identitiesEnabled()).toBe(true);
  });

  it('accepts a current token for one of our client ids', () => {
    env.GOOGLE_CLIENT_IDS = 'web-client-1';
    expect(checkClaims('google', claims(), now)).toEqual({ subject: '1234567890', email: 'a@example.com' });
  });

  it('rejects a wrong audience, issuer or an expired token', () => {
    env.GOOGLE_CLIENT_IDS = 'web-client-1';
    expect(checkClaims('google', claims({ aud: 'someone-elses' }), now)).toBeNull();
    expect(checkClaims('google', claims({ iss: 'https://evil.example' }), now)).toBeNull();
    expect(checkClaims('google', claims({ exp: now / 1000 - 1 }), now)).toBeNull();
    expect(checkClaims('google', claims({ sub: '' }), now)).toBeNull();
  });

  it('ignores an unverified email', () => {
    env.GOOGLE_CLIENT_IDS = 'web-client-1';
    expect(checkClaims('google', claims({ email_verified: false }), now)?.email).toBeNull();
  });

  it('knows only google and apple', () => {
    expect(isProvider('google')).toBe(true);
    expect(isProvider('apple')).toBe(true);
    expect(isProvider('facebook')).toBe(false);
  });
});
