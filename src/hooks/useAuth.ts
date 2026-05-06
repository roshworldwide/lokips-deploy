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
import { supabase } from '@/lib/supabaseClient';

/**
 * Authentication hook backed by Supabase Auth.
 *
 * Session storage and token refresh are handled by the Supabase client itself
 * (see supabaseClient.ts — `persistSession: true`, `autoRefreshToken: true`).
 * This hook listens to onAuthStateChange and keeps a UI-shaped User in state.
 */

const USER_CACHE_KEY = 'lokips_current_user';

/** Adapt the API user shape to the legacy `User` interface used across the UI. */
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
  const [isLoading, setIsLoading] = useState<boolean>(true);

  // Subscribe to Supabase auth state. Initial session arrives as `INITIAL_SESSION`.
  useEffect(() => {
    let cancelled = false;

    const hydrate = async () => {
      try {
        const apiUser = await fetchMe();
        if (cancelled) return;
        const adapted = adaptApiUser(apiUser);
        setUser(adapted);
        writeCachedUser(adapted);
      } catch (err) {
        if (cancelled) return;
        console.warn('[useAuth] failed to hydrate profile:', err);
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    };

    const { data: subscription } = supabase.auth.onAuthStateChange((event, session) => {
      if (cancelled) return;
      if (event === 'SIGNED_OUT' || !session) {
        setUser(null);
        writeCachedUser(null);
        setIsLoading(false);
        return;
      }
      if (event === 'INITIAL_SESSION' || event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED' || event === 'USER_UPDATED') {
        void hydrate();
      }
    });

    return () => {
      cancelled = true;
      subscription.subscription.unsubscribe();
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
   * Compatibility shim — older code paths set the user directly after running
   * their own signup. The Supabase session is already attached by the caller.
   */
  const login = useCallback(async (userData: User) => {
    setUser(userData);
    writeCachedUser(userData);
  }, []);

  const logout = useCallback(async () => {
    try {
      await apiLogout();
    } finally {
      writeCachedUser(null);
      setUser(null);
    }
  }, []);

  const updateProfile = useCallback(async (updates: Partial<User>) => {
    const current = await supabase.auth.getUser();
    if (!current.data.user) throw new Error('Not authenticated');

    const body: Record<string, unknown> = { updated_at: Date.now() };
    if (updates.name !== undefined) body.name = updates.name;
    if (updates.bio !== undefined) body.bio = updates.bio;
    if (updates.avatar !== undefined) body.avatar_url = updates.avatar || null;
    if (updates.banner !== undefined) body.banner_url = updates.banner || null;
    if (updates.location !== undefined) body.location = updates.location || null;
    if (updates.website !== undefined) body.website = updates.website || null;
    if (updates.phone !== undefined) body.phone = updates.phone || null;
    if (updates.allowMessages !== undefined) body.allow_messages = updates.allowMessages;
    if (updates.company !== undefined) body.professional_company = updates.company || null;
    if (updates.companyLink !== undefined) body.company_link = updates.companyLink || null;
    if (updates.isPrivate !== undefined) body.is_private = updates.isPrivate;

    const { error } = await supabase
      .from('users')
      .update(body)
      .eq('auth_id', current.data.user.id);
    if (error) throw error;

    const refreshed = await fetchMe();
    const adapted = adaptApiUser(refreshed);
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
