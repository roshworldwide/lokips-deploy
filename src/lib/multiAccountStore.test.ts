import { describe, it, expect, beforeEach, beforeAll } from 'vitest';

// This jsdom build ships without localStorage, and the store is built on it.
beforeAll(() => {
  if (typeof globalThis.localStorage !== 'undefined') return;
  const mem = new Map<string, string>();
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: (k: string) => mem.get(k) ?? null,
      setItem: (k: string, v: string): void => void mem.set(k, String(v)),
      removeItem: (k: string): void => void mem.delete(k),
      clear: (): void => mem.clear(),
      key: (i: number) => [...mem.keys()][i] ?? null,
      get length() {
        return mem.size;
      },
    },
  });
});

const {
  hasLiveSession,
  isSessionLive,
  listAccounts,
  upsertAccount,
  getAccountToken,
} = await import('./multiAccountStore');

/** A JWT whose payload carries `exp`, seconds since epoch. Signature is irrelevant here. */
function jwt(expSecondsFromNow: number): string {
  const payload = { sub: 'usr_1', exp: Math.floor(Date.now() / 1000) + expSecondsFromNow };
  const b64 = btoa(JSON.stringify(payload)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  return `header.${b64}.signature`;
}

function remember(id: string, token: string) {
  upsertAccount({ id, name: 'A', username: 'a', avatar: null, token });
}

/**
 * The 12–14 day lockout: the login screen used to refuse an account merely
 * because it was in this list, so once its token expired the owner was told
 * "already logged in on this device" and could not get back in without
 * clearing site data. A remembered row is only a session while its token
 * lives.
 */
describe('multiAccountStore: session liveness', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('counts an unexpired JWT as live and an expired one as logged out', () => {
    expect(isSessionLive(jwt(60 * 60))).toBe(true);
    expect(isSessionLive(jwt(-1))).toBe(false);
    // Within the clock-skew window the token is treated as already dead: the
    // bias must always be "let them log in".
    expect(isSessionLive(jwt(30))).toBe(false);
    expect(isSessionLive(null)).toBe(false);
    expect(isSessionLive('not-a-jwt')).toBe(false);
  });

  it('blocks a second login only while the stored session is still live', () => {
    remember('usr_live', jwt(7 * 24 * 60 * 60));
    expect(hasLiveSession('usr_live')).toBe(true);

    // …and after the ~12–14 days that killed the token, it does not.
    remember('usr_expired', jwt(-1));
    expect(hasLiveSession('usr_expired')).toBe(false);
    expect(hasLiveSession('usr_never_seen')).toBe(false);
  });

  it('drops the expired row on read, so the switcher stops offering a dead session', () => {
    remember('usr_live', jwt(3600));
    remember('usr_expired', jwt(-5));
    expect(listAccounts().map((a) => a.id)).toEqual(['usr_live']);
    expect(getAccountToken('usr_expired')).toBeNull();
    // The prune is persisted, not just filtered in memory.
    expect(JSON.parse(localStorage.getItem('lokips_accounts') ?? '[]')).toHaveLength(1);
  });

  it('keeps an unreadable token in the list but never treats it as a live session', () => {
    remember('usr_opaque', 'opaque-token');
    expect(listAccounts().map((a) => a.id)).toEqual(['usr_opaque']);
    expect(hasLiveSession('usr_opaque')).toBe(false);
  });
});
