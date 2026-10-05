import { useCallback, useEffect, useState } from 'react';
import { User } from '@/lib/index';
import {
  ApiUser,
  fetchMe,
  login as apiLogin,
  logout as apiLogout,
  signup as apiSignup,
  type LoginPayload,
  type SignupPayload,
  type SignupPendingResponse,
} from '@/lib/api/auth';
import {
  ApiError,
  apiPatch,
  clearAuthState,
  getAuthToken,
  setAuthToken,
} from '@/lib/apiClient';
import {
  getAccountToken,
  isSessionLive,
  patchAccountProfile,
  listAccounts,
  removeAccount,
  upsertAccount,
} from '@/lib/multiAccountStore';

/**
 * Auth hook backed by the local Fastify backend.
 *
 * - JWT lives in localStorage under `lokips_token` (managed by apiClient).
 * - The cached profile lives under `lokips_current_user` for instant first paint.
 * - On mount: if a token is present, hydrate via GET /auth/me. On 401, clear.
 * - Cross-tab sync via the `storage` event + the `lokips-unauthorized` event
 *   that apiClient fires when any request gets a 401.
 */

const USER_CACHE_KEY = 'lokips_current_user';

/** Adapt the API's `publicUser` shape to the legacy `User` interface used across the UI. */
export function adaptApiUser(u: ApiUser): User {
  return {
    id: u.id,
    name: u.name,
    username: u.username,
    avatar: u.avatar ?? '',
    banner: u.banner ?? undefined,
    bio: u.bio ?? '',
    // Backend has 'individual' | 'company' | 'club'; legacy UserType is 'user' | 'company'.
    type: u.type === 'company' ? 'company' : 'user',
    followers: u.followers,
    following: u.following,
    isVerified: u.isVerified,
    isPrivate: u.isPrivate,
    whoCanMessage: (u as any).whoCanMessage,
    joinedDate: u.joinedDate,
    location: u.location ?? undefined,
    website: u.website ?? undefined,
    email: u.email,
    phone: u.phone ?? undefined,
    phoneVerified: u.phoneVerified,
    allowMessages: u.allowMessages,
    company: u.professionalCompany ?? undefined,
    companyLink: u.companyLink ?? undefined,
    currentRole: u.currentRole ?? undefined,
    professionalCompany: u.professionalCompany ?? undefined,
    tagline: u.tagline ?? undefined,
    industry: u.industry ?? undefined,
    companySize: u.companySize ?? undefined,
    country: u.country ?? undefined,
    city: u.city ?? undefined,
    address: (u as { address?: string | null }).address ?? undefined,
    description: u.description ?? undefined,
    // Subscription tier — drives the badge next to the name everywhere. (Issue 9.)
    subscriptionTier: u.subscriptionTier,
    subscriptionStartedAt: u.subscriptionStartedAt,
    isOnboarded: u.isOnboarded,
    interests: u.interests,
    followingList: u.followingList,
  };
}

function readCachedUser(): User | null {
  try {
    const raw = localStorage.getItem(USER_CACHE_KEY);
    if (!raw) return null;
    const obj = JSON.parse(raw);
    if (obj && typeof obj === 'object' && obj.id) return obj as User;
    return null;
  } catch {
    return null;
  }
}

function writeCachedUser(u: User | null): void {
  try {
    if (u) localStorage.setItem(USER_CACHE_KEY, JSON.stringify(u));
    else localStorage.removeItem(USER_CACHE_KEY);
  } catch {
    /* private mode / quota */
  }
}

// ─── Module-level hydrate dedupe ─────────────────────────────────────────────
// useAuth is called from 100+ components. Without coordination, each one fires
// its own /auth/me on mount, flooding the backend on every page load. The
// helpers below ensure exactly ONE in-flight /auth/me at a time, with a 30 s
// time-window between successful refreshes — and a single subscriber pool so
// every hook instance updates from the same source of truth.

let hydrateInflight: Promise<User | null> | null = null;
let hydrateLastSuccessAt = 0;
const HYDRATE_DEBOUNCE_MS = 30_000;
const subscribers = new Set<(u: User | null) => void>();
let sharedUser: User | null = readCachedUser();
// Single-shot guard so a genuinely-expired token doesn't loop forever through
// the 401 → restore-parked-token → 401 recovery path (see the unauthorized
// handler below). Reset to false on every successful hydrate.
let unauthRecoveryTried = false;

function broadcast(u: User | null) {
  sharedUser = u;
  for (const fn of subscribers) fn(u);
}

async function hydrateOnce(): Promise<User | null> {
  if (hydrateInflight) return hydrateInflight;
  if (Date.now() - hydrateLastSuccessAt < HYDRATE_DEBOUNCE_MS) {
    return sharedUser;
  }
  hydrateInflight = (async () => {
    try {
      const apiUser = await fetchMe();
      const adapted = adaptApiUser(apiUser);
      writeCachedUser(adapted);
      hydrateLastSuccessAt = Date.now();
      unauthRecoveryTried = false;
      broadcast(adapted);
      return adapted;
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        // Expired/revoked token: clear it AND the saved-account row, so the next
        // login isn't blocked by a row claiming this account is still live here.
        const deadId = sharedUser?.id;
        if (deadId) removeAccount(deadId);
        clearAuthState();
        writeCachedUser(null);
        broadcast(null);
        return null;
      }
      console.warn('[useAuth] failed to refresh /auth/me:', err);
      return sharedUser;
    } finally {
      hydrateInflight = null;
    }
  })();
  return hydrateInflight;
}

/**
 * A follow / unfollow just succeeded (announced by lib/api/follows.ts from any
 * screen): patch the signed-in user's cached `followingList` and `following`
 * count and tell every mounted `useAuth`, instead of waiting for the next
 * /auth/me — which is debounced, so a profile opened or refreshed meanwhile
 * read "Follow" for someone already followed (B7). No-op when the list already
 * agrees, so an echo can't double the count.
 */
export function applyFollowChange(targetId: string, following: boolean): void {
  const u = sharedUser;
  if (!u || !targetId || targetId === u.id) return;
  const list = u.followingList ?? [];
  if (list.includes(targetId) === following) return;
  const next: User = {
    ...u,
    followingList: following ? [...list, targetId] : list.filter((id) => id !== targetId),
    following: Math.max(0, (u.following ?? 0) + (following ? 1 : -1)),
  };
  writeCachedUser(next);
  broadcast(next);
}

if (typeof window !== 'undefined') {
  window.addEventListener('lokips-follow-changed', (e) => {
    const detail = (e as CustomEvent<{ userId?: string; following?: boolean }>).detail;
    if (detail?.userId && typeof detail.following === 'boolean') applyFollowChange(detail.userId, detail.following);
  });
}

/** Imperatively force a re-hydrate from /auth/me, bypassing the debounce. */
export function refreshAuthUser(): Promise<User | null> {
  hydrateLastSuccessAt = 0;
  return hydrateOnce();
}

/**
 * Promote a freshly-issued `{ token, user }` pair into the ACTIVE session.
 *
 * This is the single place a session is born, shared by login and by
 * email-verify/confirm — which, since signup no longer creates the account,
 * is where a brand-new user first gets a token. It installs the JWT, caches
 * the profile, remembers the account for "Switch Account", and broadcasts so
 * every mounted `useAuth` sees the new user immediately.
 *
 * Exported as a plain function (not a hook method) so non-hook call sites and
 * the API layer's callers can use it without a circular import.
 */
export function establishSession(token: string, apiUser: ApiUser): User {
  const adapted = adaptApiUser(apiUser);
  setAuthToken(token);
  writeCachedUser(adapted);
  // Remember this account so it shows up in "Switch Account" later.
  upsertAccount({
    id: adapted.id,
    name: adapted.name,
    username: adapted.username,
    avatar: adapted.avatar || null,
    token,
  });
  hydrateLastSuccessAt = Date.now(); // fresh data — debounce the next /auth/me
  unauthRecoveryTried = false;
  broadcast(adapted);
  return adapted;
}

/**
 * Enter the "add another account while signed in" flow.
 *
 * Adding an account must NOT mutate the currently-active session in place —
 * doing so is the shared root cause of the account-isolation bugs (a stray 401
 * wiping everything, the new account inheriting the old one's follows/OTP, the
 * back button dropping to the landing page).
 *
 * So we:
 *   1. Park the current account (token + profile) into the multi-account store
 *      so it can be switched back to without a re-login.
 *   2. Clear the ACTIVE session only — the JWT, the cached user, and the
 *      module-level hydrate singletons — so `/auth` renders on a clean,
 *      unauthenticated slate. The `lokips_accounts` store is deliberately left
 *      intact.
 *   3. Set an explicit flag so the /auth redirect effect knows not to bounce
 *      back to the feed mid-flow.
 */
export function beginAddAccount(): void {
  const token = getAuthToken();
  if (token && sharedUser) {
    upsertAccount({
      id: sharedUser.id,
      name: sharedUser.name,
      username: sharedUser.username,
      avatar: sharedUser.avatar || null,
      token,
    });
  }
  try {
    sessionStorage.setItem('lokips_adding_account', '1');
    // Remember which account we parked, so cancelling the flow can restore it.
    if (sharedUser?.id) sessionStorage.setItem('lokips_adding_account_from', sharedUser.id);
    else sessionStorage.removeItem('lokips_adding_account_from');
  } catch {
    /* private mode */
  }
  // Clear active session + reset the shared singletons.
  clearAuthState();
  sharedUser = null;
  hydrateLastSuccessAt = 0;
  hydrateInflight = null;
  broadcast(null);
}

/**
 * Abort the add-account flow and restore the previously-active account (A).
 * Returns true if a parked account was restored (caller should let the ensuing
 * reload take over), false if there was nothing to restore.
 */
export function cancelAddAccount(): boolean {
  let fromId: string | null = null;
  try {
    fromId = sessionStorage.getItem('lokips_adding_account_from');
    sessionStorage.removeItem('lokips_adding_account');
    sessionStorage.removeItem('lokips_adding_account_from');
  } catch {
    /* ignore */
  }
  const token = fromId ? getAccountToken(fromId) : null;
  if (!token) return false;
  setAuthToken(token);
  writeCachedUser(null);
  hydrateLastSuccessAt = 0;
  hydrateInflight = null;
  if (typeof window !== 'undefined') {
    window.location.assign(window.location.origin + '/social');
    window.location.reload();
  }
  return true;
}

export const useAuth = () => {
  const [user, setUser] = useState<User | null>(() => sharedUser);
  const [isLoading, setIsLoading] = useState<boolean>(() => Boolean(getAuthToken()) && !sharedUser);

  // Subscribe to shared user state. Every hook instance gets the same value.
  useEffect(() => {
    subscribers.add(setUser);
    setUser(sharedUser);
    return () => {
      subscribers.delete(setUser);
    };
  }, []);

  // First mount across the app triggers a single shared hydrate.
  useEffect(() => {
    let cancelled = false;
    const token = getAuthToken();
    if (!token) {
      setIsLoading(false);
      return () => {
        cancelled = true;
      };
    }
    void hydrateOnce().finally(() => {
      if (!cancelled) setIsLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  // Cross-tab sync: react to logout / unauthorized events.
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === 'lokips_token' && !e.newValue) {
        writeCachedUser(null);
        broadcast(null);
      }
      if (e.key === USER_CACHE_KEY) {
        broadcast(e.newValue ? (JSON.parse(e.newValue) as User) : null);
      }
    };
    const onUnauth = () => {
      // Don't disturb the deliberately-cleared session while adding an account.
      let addingAccount = false;
      try {
        addingAccount = sessionStorage.getItem('lokips_adding_account') === '1';
      } catch {
        /* ignore */
      }
      // A stray/transient 401 (e.g. during an A→B account transition) clears the
      // active token via apiClient.clearAuthState — but NOT the multi-account
      // store. Prefer restoring the active account's parked token over forcing a
      // full re-login. Guarded to a single attempt so a real expiry still lands
      // on /auth instead of looping.
      const prevId = sharedUser?.id;
      const parked = prevId ? getAccountToken(prevId) : null;
      // An EXPIRED parked token cannot be recovered — replaying it just 401s
      // again. Treat that account as logged out and drop its row, so the next
      // login isn't refused with "already logged in on this device" (the
      // ~12–14 day lockout). A live token is still worth restoring.
      if (parked && !isSessionLive(parked)) {
        if (prevId) removeAccount(prevId);
        writeCachedUser(null);
        broadcast(null);
        return;
      }
      if (!addingAccount && parked && !unauthRecoveryTried) {
        unauthRecoveryTried = true;
        setAuthToken(parked);
        hydrateLastSuccessAt = 0;
        void hydrateOnce();
        return;
      }
      // The session is genuinely gone (expired / revoked — the ~12-14 day silent
      // logout). Drop this account's saved row as well: a row left behind still
      // reads as "signed in on this device", which is what blocked the owner from
      // logging back in until they cleared site data.
      if (prevId) removeAccount(prevId);
      writeCachedUser(null);
      broadcast(null);
    };
    window.addEventListener('storage', onStorage);
    window.addEventListener('lokips-unauthorized', onUnauth);
    return () => {
      window.removeEventListener('storage', onStorage);
      window.removeEventListener('lokips-unauthorized', onUnauth);
    };
  }, []);

  const signIn = useCallback(async (payload: LoginPayload): Promise<User> => {
    setIsLoading(true);
    try {
      const { user: apiUser, token } = await apiLogin(payload);
      return establishSession(token, apiUser);
    } finally {
      setIsLoading(false);
    }
  }, []);

  /**
   * Start a signup. NOTE: this no longer signs anyone in — the backend only
   * reserves the username/email and emails a code; the account is created (and
   * the session issued) by /auth/email-verify/confirm. Callers must drive the
   * OTP step and then hand the confirm response to `establishSession`.
   */
  const signUp = useCallback(async (payload: SignupPayload): Promise<SignupPendingResponse> => {
    setIsLoading(true);
    try {
      return await apiSignup(payload);
    } finally {
      setIsLoading(false);
    }
  }, []);

  /** Compatibility shim — caller must already have set the JWT via API helpers. */
  const login = useCallback(async (userData: User) => {
    writeCachedUser(userData);
    hydrateLastSuccessAt = Date.now();
    broadcast(userData);
  }, []);

  const logout = useCallback(async () => {
    // Capture the id BEFORE we clear shared state — once we broadcast(null)
    // the closure's `user` won't change but `sharedUser` will.
    const leavingId = sharedUser?.id;
    try {
      await apiLogout();
    } finally {
      if (leavingId) removeAccount(leavingId);
      clearAuthState();
      hydrateLastSuccessAt = 0;
      broadcast(null);
      // Multi-account: logging out of ONE account hands the session to the
      // account that signed in EARLIEST on this device (A → B → C: A logs
      // out, B takes over). Only when no other account remains do we land on
      // the auth page. Signing A back in later goes through "Add existing
      // account".
      const remaining = listAccounts()
        .filter((a) => a.id !== leavingId && !!a.token)
        .sort((a, b) => a.addedAt - b.addedAt);
      const next = remaining[0];
      if (next) {
        setAuthToken(next.token);
        writeCachedUser(null);
        if (typeof window !== 'undefined') {
          window.location.assign(window.location.origin + '/');
          window.location.reload();
        }
        return;
      }
      // A full reload to /auth resets every context, modal, and portal in
      // one shot. Without this, lingering state (open dropdowns, mid-flight
      // useEffect chains, route guards racing the broadcast) sometimes leaves
      // /auth rendering blank until the next manual reload.
      if (typeof window !== 'undefined') {
        window.location.assign(window.location.origin + '/auth');
        window.location.reload();
      }
    }
  }, []);

  /**
   * Switch the active session to another previously-logged-in account.
   * The full page reload that follows is the simplest way to reset every
   * polling hook (inbox, chat, notifications), in-memory cache, and route
   * state to that of the new user — see Issue 11.
   */
  const switchAccount = useCallback(async (targetUserId: string): Promise<boolean> => {
    if (!targetUserId || sharedUser?.id === targetUserId) return false;
    const token = getAccountToken(targetUserId);
    if (!token) return false;
    setAuthToken(token);
    writeCachedUser(null);
    hydrateLastSuccessAt = 0;
    broadcast(null);
    if (typeof window !== 'undefined') {
      window.location.assign(window.location.origin + '/');
      window.location.reload();
    }
    return true;
  }, []);

  const updateProfile = useCallback(async (updates: Partial<User>) => {
    const body: Record<string, unknown> = {};
    if (updates.name !== undefined) body.name = updates.name;
    if (updates.bio !== undefined) body.bio = updates.bio;
    if (updates.avatar !== undefined) body.avatar = updates.avatar || null;
    if (updates.banner !== undefined) body.banner = updates.banner || null;
    if (updates.location !== undefined) body.location = updates.location || null;
    if (updates.website !== undefined) body.website = updates.website || null;
    if (updates.phone !== undefined) body.phone = updates.phone || null;
    if ((updates as { phoneVerified?: boolean }).phoneVerified !== undefined) {
      body.phoneVerified = (updates as { phoneVerified?: boolean }).phoneVerified;
    }
    if (updates.allowMessages !== undefined) body.allowMessages = updates.allowMessages;
    if ((updates as any).whoCanMessage !== undefined) body.whoCanMessage = (updates as any).whoCanMessage;
    if (updates.company !== undefined) body.professionalCompany = updates.company || null;
    if (updates.companyLink !== undefined) body.companyLink = updates.companyLink || null;
    // These fields are sent by EditProfile (cast to any) and accepted by the
    // backend PATCH /users/me. Open-to-Work / Hiring are deliberately absent:
    // the toggles were removed with the Work section, and the backend no
    // longer accepts them either.
    const extra = updates as Record<string, unknown>;
    if (extra.currentRole !== undefined) body.currentRole = extra.currentRole || null;
    if (extra.professionalCompany !== undefined) body.professionalCompany = extra.professionalCompany || null;
    if (extra.tagline !== undefined) body.tagline = extra.tagline || null;
    if (extra.description !== undefined) body.description = extra.description || null;
    if (extra.industry !== undefined) body.industry = extra.industry || null;
    if (extra.companySize !== undefined) body.companySize = extra.companySize || null;
    if (extra.country !== undefined) body.country = extra.country || null;
    if (extra.city !== undefined) body.city = extra.city || null;
    if (extra.address !== undefined) body.address = extra.address || null;
    if (extra.birthday !== undefined) body.birthday = extra.birthday || null;
    if (Array.isArray(extra.skills)) body.skills = extra.skills;
    // isPrivate isn't supported by the Fastify backend yet — Phase 4 deferred item.
    const { user: apiUser } = await apiPatch<{ user: ApiUser }>('/users/me', body);
    const adapted = adaptApiUser(apiUser);
    writeCachedUser(adapted);
    // Keep the multi-account row in sync so the Switch Account list shows
    // the new avatar / name immediately, without waiting for the next login.
    patchAccountProfile(adapted.id, {
      name: adapted.name,
      username: adapted.username,
      avatar: adapted.avatar || null,
    });
    hydrateLastSuccessAt = Date.now();
    broadcast(adapted);
  }, []);

  const isOwner = useCallback(
    (resourceUserId: string) => user?.id === resourceUserId,
    [user],
  );

  return {
    user,
    isAuthenticated: !!user,
    isLoading,
    signIn,
    signUp,
    login,
    logout,
    switchAccount,
    updateProfile,
    isOwner,
    platformVersion: '2026.2.6-stable',
  };
};
