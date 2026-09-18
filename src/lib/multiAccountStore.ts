const ACCOUNTS_KEY = 'lokips_accounts';

const CLOCK_SKEW_MS = 60_000;

export interface StoredAccount {
  id: string;
  name: string;
  username: string;
  avatar: string | null;
  token: string;
  addedAt: number;
}

function jwtExpiryMs(token: string): number | null {
  const payload = token.split('.')[1];
  if (!payload) return null;
  try {
    const json = atob(payload.replace(/-/g, '+').replace(/_/g, '/'));
    const exp = (JSON.parse(json) as { exp?: unknown }).exp;
    return typeof exp === 'number' && Number.isFinite(exp) ? exp * 1000 : null;
  } catch {
    return null;
  }
}

export function isSessionLive(token: string | null | undefined): boolean {
  if (!token) return false;
  const exp = jwtExpiryMs(token);
  if (exp === null) return false;
  return exp - CLOCK_SKEW_MS > Date.now();
}

export function hasLiveSession(userId: string | null | undefined): boolean {
  if (!userId) return false;
  return readAll().some((a) => a.id === userId && isSessionLive(a.token));
}

function isKnownExpired(token: string): boolean {
  const exp = jwtExpiryMs(token);
  return exp !== null && exp - CLOCK_SKEW_MS <= Date.now();
}

function readAll(): StoredAccount[] {
  try {
    const raw = localStorage.getItem(ACCOUNTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const rows = parsed.filter(
      (a: any): a is StoredAccount =>
        a && typeof a === 'object' && typeof a.id === 'string' && typeof a.token === 'string',
    );
    const live = rows.filter((a) => !isKnownExpired(a.token));
    if (live.length !== rows.length) writeAll(live);
    return live;
  } catch {
    return [];
  }
}

function writeAll(accounts: StoredAccount[]): void {
  try {
    localStorage.setItem(ACCOUNTS_KEY, JSON.stringify(accounts));
  } catch {
  }
  try {
    window.dispatchEvent(new Event('lokips-accounts-changed'));
  } catch {
  }
}

export function listAccounts(): StoredAccount[] {
  return readAll().sort((a, b) => b.addedAt - a.addedAt);
}

export function upsertAccount(account: Omit<StoredAccount, 'addedAt'>): void {
  const all = readAll();
  const others = all.filter((a) => a.id !== account.id);
  others.push({ ...account, addedAt: Date.now() });
  writeAll(others);
}

export function patchAccountProfile(
  userId: string,
  patch: Partial<Pick<StoredAccount, 'name' | 'username' | 'avatar'>>,
): void {
  const all = readAll();
  let touched = false;
  const next = all.map((a) => {
    if (a.id !== userId) return a;
    touched = true;
    return { ...a, ...patch };
  });
  if (touched) writeAll(next);
}

export function removeAccount(userId: string): void {
  writeAll(readAll().filter((a) => a.id !== userId));
}

export function getAccountToken(userId: string): string | null {
  return readAll().find((a) => a.id === userId)?.token ?? null;
}

export function clearAllAccounts(): void {
  try {
    localStorage.removeItem(ACCOUNTS_KEY);
  } catch {
  }
}
