import { describe, it, expect, beforeEach, beforeAll } from 'vitest';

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

function jwt(expSecondsFromNow: number): string {
  const payload = { sub: 'usr_1', exp: Math.floor(Date.now() / 1000) + expSecondsFromNow };
  const b64 = btoa(JSON.stringify(payload)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  return `header.${b64}.signature`;
}

function remember(id: string, token: string) {
  upsertAccount({ id, name: 'A', username: 'a', avatar: null, token });
}

describe('multiAccountStore: session liveness', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('counts an unexpired JWT as live and an expired one as logged out', () => {
    expect(isSessionLive(jwt(60 * 60))).toBe(true);
    expect(isSessionLive(jwt(-1))).toBe(false);
    expect(isSessionLive(jwt(30))).toBe(false);
    expect(isSessionLive(null)).toBe(false);
    expect(isSessionLive('not-a-jwt')).toBe(false);
  });

  it('blocks a second login only while the stored session is still live', () => {
    remember('usr_live', jwt(7 * 24 * 60 * 60));
    expect(hasLiveSession('usr_live')).toBe(true);

    remember('usr_expired', jwt(-1));
    expect(hasLiveSession('usr_expired')).toBe(false);
    expect(hasLiveSession('usr_never_seen')).toBe(false);
  });

  it('drops the expired row on read, so the switcher stops offering a dead session', () => {
    remember('usr_live', jwt(3600));
    remember('usr_expired', jwt(-5));
    expect(listAccounts().map((a) => a.id)).toEqual(['usr_live']);
    expect(getAccountToken('usr_expired')).toBeNull();
    expect(JSON.parse(localStorage.getItem('lokips_accounts') ?? '[]')).toHaveLength(1);
  });

  it('keeps an unreadable token in the list but never treats it as a live session', () => {
    remember('usr_opaque', 'opaque-token');
    expect(listAccounts().map((a) => a.id)).toEqual(['usr_opaque']);
    expect(hasLiveSession('usr_opaque')).toBe(false);
  });
});
