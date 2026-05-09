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
} from '@/lib/apiClient';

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
    allowMessages: u.allowMessages,
    company: u.professionalCompany ?? undefined,
    companyLink: u.companyLink ?? undefined,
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

export const useAuth = () => {
  const [user, setUser] = useState<User | null>(() => readCachedUser());
  const [isLoading, setIsLoading] = useState<boolean>(() => Boolean(getAuthToken()));

  // Hydrate from /auth/me whenever a token exists.
  useEffect(() => {
    let cancelled = false;
    const token = getAuthToken();
    if (!token) {
      setIsLoading(false);
      return () => {
        cancelled = true;
      };
    }
    (async () => {
      try {
        const apiUser = await fetchMe();
        if (cancelled) return;
        const adapted = adaptApiUser(apiUser);
        setUser(adapted);
        writeCachedUser(adapted);
      } catch (err) {
        if (cancelled) return;
        if (err instanceof ApiError && err.status === 401) {
          // apiClient already cleared the token; just drop the cached user.
          setUser(null);
          writeCachedUser(null);
        } else {
          console.warn('[useAuth] failed to refresh /auth/me:', err);
        }
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // Cross-tab sync: react to logout / unauthorized events.
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === 'lokips_token' && !e.newValue) {
        setUser(null);
        writeCachedUser(null);
      }
      if (e.key === USER_CACHE_KEY) {
        setUser(e.newValue ? (JSON.parse(e.newValue) as User) : null);
      }
    };
    const onUnauth = () => {
      setUser(null);
      writeCachedUser(null);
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
      const { user: apiUser } = await apiLogin(payload);
      const adapted = adaptApiUser(apiUser);
      setUser(adapted);
      writeCachedUser(adapted);
      return adapted;
    } finally {
      setIsLoading(false);
    }
  }, []);

  const signUp = useCallback(async (payload: SignupPayload): Promise<User> => {
    setIsLoading(true);
    try {
      const { user: apiUser } = await apiSignup(payload);
      const adapted = adaptApiUser(apiUser);
      setUser(adapted);
      writeCachedUser(adapted);
      return adapted;
    } finally {
      setIsLoading(false);
    }
  }, []);

  /**
   * Compatibility shim — older code paths set the user directly (e.g. after running
   * their own signup). The JWT must already be set by the caller via the API helpers.
   */
  const login = useCallback(async (userData: User) => {
    setUser(userData);
    writeCachedUser(userData);
  }, []);

  const logout = useCallback(async () => {
    try {
      await apiLogout();
    } finally {
      clearAuthState();
      setUser(null);
    }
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
    if (updates.allowMessages !== undefined) body.allowMessages = updates.allowMessages;
    if (updates.company !== undefined) body.professionalCompany = updates.company || null;
    if (updates.companyLink !== undefined) body.companyLink = updates.companyLink || null;
    // isPrivate isn't supported by the Fastify backend yet — Phase 4 deferred item.
    const { user: apiUser } = await apiPatch<{ user: ApiUser }>('/users/me', body);
    const adapted = adaptApiUser(apiUser);
    setUser(adapted);
    writeCachedUser(adapted);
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
    updateProfile,
    isOwner,
    platformVersion: '2026.2.6-stable',
  };
};
