import { useCallback, useEffect, useState } from 'react';
import { identify, isInternalAccount } from '@/lib/analytics/analytics';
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

const USER_CACHE_KEY = 'lokips_current_user';

export function adaptApiUser(u: ApiUser): User {
  return {
    id: u.id,
    name: u.name,
    username: u.username,
    avatar: u.avatar ?? '',
    banner: u.banner ?? undefined,
    bio: u.bio ?? '',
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
    cvPublished: u.cvPublished,
    tagline: u.tagline ?? undefined,
    industry: u.industry ?? undefined,
    companySize: u.companySize ?? undefined,
    country: u.country ?? undefined,
    city: u.city ?? undefined,
    address: (u as { address?: string | null }).address ?? undefined,
    description: u.description ?? undefined,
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
  }
}

let hydrateInflight: Promise<User | null> | null = null;
let hydrateLastSuccessAt = 0;
const HYDRATE_DEBOUNCE_MS = 30_000;
const subscribers = new Set<(u: User | null) => void>();
let sharedUser: User | null = readCachedUser();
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

export function refreshAuthUser(): Promise<User | null> {
  hydrateLastSuccessAt = 0;
  return hydrateOnce();
}

export function establishSession(token: string, apiUser: ApiUser): User {
  const adapted = adaptApiUser(apiUser);
  setAuthToken(token);
  writeCachedUser(adapted);
  upsertAccount({
    id: adapted.id,
    name: adapted.name,
    username: adapted.username,
    avatar: adapted.avatar || null,
    token,
  });
  hydrateLastSuccessAt = Date.now();
  unauthRecoveryTried = false;
  identify({
    userId: adapted.id,
    accountType: apiUser.type === 'company' ? 'company' : 'individual',
    plan: !apiUser.subscriptionTier || apiUser.subscriptionTier === 'free'
      ? 'basic'
      : apiUser.subscriptionTier,
    isInternal: isInternalAccount(apiUser.email, apiUser.username),
  });
  broadcast(adapted);
  return adapted;
}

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
    if (sharedUser?.id) sessionStorage.setItem('lokips_adding_account_from', sharedUser.id);
    else sessionStorage.removeItem('lokips_adding_account_from');
  } catch {
  }
  clearAuthState();
  sharedUser = null;
  hydrateLastSuccessAt = 0;
  hydrateInflight = null;
  broadcast(null);
}

export function cancelAddAccount(): boolean {
  let fromId: string | null = null;
  try {
    fromId = sessionStorage.getItem('lokips_adding_account_from');
    sessionStorage.removeItem('lokips_adding_account');
    sessionStorage.removeItem('lokips_adding_account_from');
  } catch {
  }
  const token = fromId ? getAccountToken(fromId) : null;
  if (!token) return false;
  setAuthToken(token);
  writeCachedUser(null);
  hydrateLastSuccessAt = 0;
  hydrateInflight = null;
  if (typeof window !== 'undefined') {
    window.location.assign(window.location.origin + window.location.pathname + '#/social');
    window.location.reload();
  }
  return true;
}

export const useAuth = () => {
  const [user, setUser] = useState<User | null>(() => sharedUser);
  const [isLoading, setIsLoading] = useState<boolean>(() => Boolean(getAuthToken()) && !sharedUser);

  useEffect(() => {
    subscribers.add(setUser);
    setUser(sharedUser);
    return () => {
      subscribers.delete(setUser);
    };
  }, []);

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
      let addingAccount = false;
      try {
        addingAccount = sessionStorage.getItem('lokips_adding_account') === '1';
      } catch {
      }
      const prevId = sharedUser?.id;
      const parked = prevId ? getAccountToken(prevId) : null;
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

  const signUp = useCallback(async (payload: SignupPayload): Promise<SignupPendingResponse> => {
    setIsLoading(true);
    try {
      return await apiSignup(payload);
    } finally {
      setIsLoading(false);
    }
  }, []);

  const login = useCallback(async (userData: User) => {
    writeCachedUser(userData);
    hydrateLastSuccessAt = Date.now();
    broadcast(userData);
  }, []);

  const logout = useCallback(async () => {
    const leavingId = sharedUser?.id;
    try {
      await apiLogout();
    } finally {
      if (leavingId) removeAccount(leavingId);
      clearAuthState();
      hydrateLastSuccessAt = 0;
      broadcast(null);
      const remaining = listAccounts()
        .filter((a) => a.id !== leavingId && !!a.token)
        .sort((a, b) => a.addedAt - b.addedAt);
      const next = remaining[0];
      if (next) {
        setAuthToken(next.token);
        writeCachedUser(null);
        if (typeof window !== 'undefined') {
          window.location.assign(window.location.origin + window.location.pathname + '#/');
          window.location.reload();
        }
        return;
      }
      if (typeof window !== 'undefined') {
        window.location.assign(window.location.origin + window.location.pathname + '#/auth');
        window.location.reload();
      }
    }
  }, []);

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
    if ((updates as any).whoCanMessage !== undefined) body.whoCanMessage = (updates as any).whoCanMessage;
    if (updates.company !== undefined) body.professionalCompany = updates.company || null;
    if (updates.companyLink !== undefined) body.companyLink = updates.companyLink || null;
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
    const { user: apiUser } = await apiPatch<{ user: ApiUser }>('/users/me', body);
    const adapted = adaptApiUser(apiUser);
    writeCachedUser(adapted);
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
