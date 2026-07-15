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
  patchAccountProfile,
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
    joinedDate: u.joinedDate,
    location: u.location ?? undefined,
    website: u.website ?? undefined,
    email: u.email,
    phone: u.phone ?? undefined,
    phoneVerified: u.phoneVerified,
    allowMessages: u.allowMessages,
    company: u.professionalCompany ?? undefined,
    companyLink: u.companyLink ?? undefined,
    // Professional / open-to-work — previously dropped here, so the Open-to-Work /
    // Hiring toggles never reflected in the profile even after a successful save. (Issue 7.)
    currentRole: u.currentRole ?? undefined,
    professionalCompany: u.professionalCompany ?? undefined,
    openToWork: u.openToWork,
    isHiring: u.isHiring,
    tagline: u.tagline ?? undefined,
    industry: u.industry ?? undefined,
    companySize: u.companySize ?? undefined,
    country: u.country ?? undefined,
    city: u.city ?? undefined,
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
      broadcast(adapted);
      return adapted;
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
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

/** Imperatively force a re-hydrate from /auth/me, bypassing the debounce. */
export function refreshAuthUser(): Promise<User | null> {
  hydrateLastSuccessAt = 0;
  return hydrateOnce();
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
      const adapted = adaptApiUser(apiUser);
      writeCachedUser(adapted);
      // Remember this account so it shows up in "Switch Account" later.
      upsertAccount({
        id: adapted.id,
        name: adapted.name,
        username: adapted.username,
        avatar: adapted.avatar || null,
        token,
      });
      hydrateLastSuccessAt = Date.now(); // we just got fresh data, debounce future hydrates
      broadcast(adapted);
      return adapted;
    } finally {
      setIsLoading(false);
    }
  }, []);

  const signUp = useCallback(async (payload: SignupPayload): Promise<User> => {
    setIsLoading(true);
    try {
      const { user: apiUser, token } = await apiSignup(payload);
      const adapted = adaptApiUser(apiUser);
      writeCachedUser(adapted);
      upsertAccount({
        id: adapted.id,
        name: adapted.name,
        username: adapted.username,
        avatar: adapted.avatar || null,
        token,
      });
      hydrateLastSuccessAt = Date.now();
      broadcast(adapted);
      return adapted;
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
      // A full reload to /#/auth resets every context, modal, and portal in
      // one shot. Without this, lingering state (open dropdowns, mid-flight
      // useEffect chains, route guards racing the broadcast) sometimes leaves
      // /#/auth rendering blank until the next manual reload.
      if (typeof window !== 'undefined') {
        window.location.assign(window.location.origin + window.location.pathname + '#/auth');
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
      window.location.assign(window.location.origin + window.location.pathname + '#/');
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
    if (updates.company !== undefined) body.professionalCompany = updates.company || null;
    if (updates.companyLink !== undefined) body.companyLink = updates.companyLink || null;
    // These fields are sent by EditProfile (cast to any) and accepted by the
    // backend PATCH /users/me, but were previously not forwarded here — so the
    // Open-to-Work / Hiring toggles and the other professional/company fields
    // silently never persisted. (Issue 7.)
    const extra = updates as Record<string, unknown>;
    if (extra.openToWork !== undefined) body.openToWork = extra.openToWork;
    if (extra.isHiring !== undefined) body.isHiring = extra.isHiring;
    if (extra.currentRole !== undefined) body.currentRole = extra.currentRole || null;
    if (extra.professionalCompany !== undefined) body.professionalCompany = extra.professionalCompany || null;
    if (extra.tagline !== undefined) body.tagline = extra.tagline || null;
    if (extra.description !== undefined) body.description = extra.description || null;
    if (extra.industry !== undefined) body.industry = extra.industry || null;
    if (extra.companySize !== undefined) body.companySize = extra.companySize || null;
    if (extra.country !== undefined) body.country = extra.country || null;
    if (extra.city !== undefined) body.city = extra.city || null;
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
