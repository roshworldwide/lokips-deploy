/**
 * Multi-account store
 * --------------------
 * Persists every account that has been logged in on this device, so the
 * "Switch Account" UI in the side drawer can list them with the right
 * avatar / name / @handle and swap the active JWT without a full logout.
 *
 * Shape (in localStorage under `lokips_accounts`):
 *   [
 *     { id, name, username, avatar, token, addedAt },
 *     ...
 *   ]
 *
 * The currently active account is whichever one's token matches
 * `lokips_token`. We never log the user out of inactive accounts — they
 * stay in the list so a tap is enough to switch back.
 */

const ACCOUNTS_KEY = 'lokips_accounts';

/**
 * A token this close to its expiry is treated as already dead. The bias is
 * deliberate: being wrong here must let someone log in again, never lock them
 * out.
 */
const CLOCK_SKEW_MS = 60_000;

export interface StoredAccount {
  id: string;
  name: string;
  username: string;
  avatar: string | null;
  token: string;
  addedAt: number;
}

/** `exp` (ms) out of a JWT payload, or null when the token isn't a readable JWT. */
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

/**
 * Is this token a LIVE session on this device?
 *
 * Only a readable, unexpired JWT counts. An expired one — the 12–14 day
 * auto-logout — is a logged-OUT account, and so is a token we cannot read.
 * Callers use this instead of "is the account in the list?", which was the
 * bug: the row outlived the token and "already logged in on this device"
 * then blocked the owner from signing back in.
 */
export function isSessionLive(token: string | null | undefined): boolean {
  if (!token) return false;
  const exp = jwtExpiryMs(token);
  if (exp === null) return false;
  return exp - CLOCK_SKEW_MS > Date.now();
}

/** True when `userId` has a stored session on this device that is still live. */
export function hasLiveSession(userId: string | null | undefined): boolean {
  if (!userId) return false;
  return readAll().some((a) => a.id === userId && isSessionLive(a.token));
}

/** Known-dead: a JWT we can read whose expiry has passed. */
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
    // Self-healing: an expired token can never be revived, so its row is not a
    // session any more — drop it here rather than leave it to block a later
    // login. Unreadable tokens are KEPT (we cannot prove they are dead) but
    // never count as live, so they can't lock anyone out either.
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
    /* quota / private mode — silently degrade */
  }
  // The `storage` event only fires in OTHER tabs. Dispatch a same-tab event so
  // the account switcher UI in this tab re-reads the list immediately (e.g.
  // after a profile edit updates the avatar/name).
  try {
    window.dispatchEvent(new Event('lokips-accounts-changed'));
  } catch {
    /* SSR / no window */
  }
}

/** Return every stored account, most-recently-added first. */
export function listAccounts(): StoredAccount[] {
  return readAll().sort((a, b) => b.addedAt - a.addedAt);
}

/**
 * Add or update an account. Called after a successful login/signup —
 * pass the JWT plus enough profile info to render the row.
 *
 * If the account is already in the list, we refresh its display fields
 * and bump `addedAt` so it floats to the top of the list.
 */
export function upsertAccount(account: Omit<StoredAccount, 'addedAt'>): void {
  const all = readAll();
  const others = all.filter((a) => a.id !== account.id);
  others.push({ ...account, addedAt: Date.now() });
  writeAll(others);
}

/** Update only the display fields on the account that matches `userId`. */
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

/** Remove an account from the list. Used when logging out of a single one. */
export function removeAccount(userId: string): void {
  writeAll(readAll().filter((a) => a.id !== userId));
}

/** Look up the JWT we have stored for `userId`, if any. */
export function getAccountToken(userId: string): string | null {
  return readAll().find((a) => a.id === userId)?.token ?? null;
}

/** Wipe every account from the device (used when no token is left). */
export function clearAllAccounts(): void {
  try {
    localStorage.removeItem(ACCOUNTS_KEY);
  } catch {
    /* ignore */
  }
}
