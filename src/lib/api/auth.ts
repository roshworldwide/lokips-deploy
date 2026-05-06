import { supabase } from '@/lib/supabaseClient';

/**
 * Backend user shape — preserved verbatim from the previous Fastify backend so
 * UI consumers don't have to change. Populated by joining public.users with
 * follower/following counts and user_interests.
 */
export interface ApiUser {
  id: string;
  name: string;
  username: string;
  email: string;
  bio: string;
  avatar: string | null;
  banner: string | null;
  type: 'individual' | 'company' | 'club';
  isVerified: boolean;
  verifiedAt: number | null;
  isOnboarded: boolean;
  allowMessages: boolean;
  emailVerified: boolean;
  emailVerifiedAt: number | null;
  phone: string | null;
  phoneVerified: boolean;
  joinedDate: string;
  createdAt: number;
  tagline: string | null;
  industry: string | null;
  companySize: string | null;
  country: string | null;
  city: string | null;
  description: string | null;
  currentRole: string | null;
  professionalCompany: string | null;
  companyLink: string | null;
  website: string | null;
  location: string | null;
  openToWork: boolean;
  isHiring: boolean;
  subscriptionTier: 'free' | 'portfolio' | 'bureaucrat';
  subscriptionStartedAt: number | null;
  isPrivate: boolean;
  followers: number;
  following: number;
  interests: string[];
  followingList: string[];
}

/** Internal: row shape from `public.users` (snake_case columns). */
interface UserRow {
  id: string;
  name: string;
  username: string;
  email: string;
  bio: string;
  avatar_url: string | null;
  banner_url: string | null;
  type: 'individual' | 'company' | 'club';
  is_verified: boolean;
  verified_at: number | null;
  is_onboarded: boolean;
  allow_messages: boolean;
  phone: string | null;
  phone_verified: boolean;
  joined_date: string;
  created_at: number;
  tagline: string | null;
  industry: string | null;
  company_size: string | null;
  country: string | null;
  city: string | null;
  description: string | null;
  current_role_title: string | null;
  professional_company: string | null;
  company_link: string | null;
  website: string | null;
  location: string | null;
  open_to_work: boolean;
  is_hiring: boolean;
  subscription_tier: 'free' | 'portfolio' | 'bureaucrat';
  subscription_started_at: number | null;
  is_private: boolean | null;
}

/** Decorate a raw users row with computed counts and interests. */
async function decorateUser(row: UserRow): Promise<ApiUser> {
  const [followersRes, followingListRes, interestsRes] = await Promise.all([
    supabase.from('follows').select('*', { count: 'exact', head: true }).eq('followed_id', row.id),
    supabase.from('follows').select('followed_id').eq('follower_id', row.id),
    supabase.from('user_interests').select('interest').eq('user_id', row.id),
  ]);

  const followingList = (followingListRes.data ?? []).map((r: { followed_id: string }) => r.followed_id);
  const interests = (interestsRes.data ?? []).map((r: { interest: string }) => r.interest);

  return {
    id: row.id,
    name: row.name,
    username: row.username,
    email: row.email,
    bio: row.bio,
    avatar: row.avatar_url,
    banner: row.banner_url,
    type: row.type,
    isVerified: row.is_verified,
    verifiedAt: row.verified_at,
    isOnboarded: row.is_onboarded,
    allowMessages: row.allow_messages,
    // Email confirmation is disabled in Supabase Auth settings, so any logged-in user is "verified".
    emailVerified: true,
    emailVerifiedAt: row.created_at,
    phone: row.phone,
    phoneVerified: row.phone_verified,
    joinedDate: row.joined_date,
    createdAt: row.created_at,
    tagline: row.tagline,
    industry: row.industry,
    companySize: row.company_size,
    country: row.country,
    city: row.city,
    description: row.description,
    currentRole: row.current_role_title,
    professionalCompany: row.professional_company,
    companyLink: row.company_link,
    website: row.website,
    location: row.location,
    openToWork: row.open_to_work,
    isHiring: row.is_hiring,
    subscriptionTier: row.subscription_tier,
    subscriptionStartedAt: row.subscription_started_at,
    isPrivate: row.is_private ?? false,
    followers: followersRes.count ?? 0,
    following: followingList.length,
    interests,
    followingList,
  };
}

export interface AuthResponse {
  token: string;
  user: ApiUser;
}

export interface SignupPayload {
  name: string;
  username: string;
  email: string;
  password: string;
  type?: 'individual' | 'company' | 'club';
  interests?: string[];
}

export interface LoginPayload {
  /** Email (the previous backend also accepted username; Supabase requires email). */
  identifier: string;
  password: string;
}

/**
 * Wait for the on_auth_user_created trigger to populate public.users.
 * Polls up to ~1.5s; if the row never appears (trigger silently failed,
 * trigger missing, or row creation deferred), the caller should fall back
 * to inserting it directly.
 */
async function waitForUsersRow(authId: string, maxAttempts = 8): Promise<UserRow | null> {
  for (let i = 0; i < maxAttempts; i++) {
    const { data, error } = await supabase
      .from('users')
      .select('*')
      .eq('auth_id', authId)
      .maybeSingle();
    if (data) return data as UserRow;
    if (error && error.code !== 'PGRST116') throw error;
    await new Promise((r) => setTimeout(r, 200));
  }
  return null;
}

export async function signup(payload: SignupPayload): Promise<AuthResponse> {
  const { data, error } = await supabase.auth.signUp({
    email: payload.email,
    password: payload.password,
    options: {
      data: {
        name: payload.name,
        username: payload.username,
        type: payload.type ?? 'individual',
      },
    },
  });
  if (error) throw error;
  if (!data.user || !data.session) throw new Error('Signup did not return a session');

  // Try to read the row created by the on_auth_user_created trigger.
  // If the trigger silently failed (RAISE WARNING in our schema), insert directly.
  let row = await waitForUsersRow(data.user.id);
  if (!row) {
    const newId = `usr_${Date.now().toString(36)}_${Math.random().toString(16).slice(2, 14)}`;
    const { data: inserted, error: insErr } = await supabase
      .from('users')
      .insert({
        id: newId,
        auth_id: data.user.id,
        name: payload.name,
        username: payload.username,
        email: payload.email,
        type: payload.type ?? 'individual',
        joined_date: new Date().toISOString().split('T')[0],
        created_at: Date.now(),
        updated_at: Date.now(),
      })
      .select('*')
      .single();
    if (insErr) throw insErr;
    row = inserted as UserRow;
  }

  // Bulk insert interests if provided.
  if (payload.interests?.length) {
    await supabase.from('user_interests').insert(
      payload.interests.map((interest) => ({ user_id: row.id, interest })),
    );
  }

  const user = await decorateUser(row);
  return { token: data.session.access_token, user };
}

export async function login(payload: LoginPayload): Promise<AuthResponse> {
  const { data, error } = await supabase.auth.signInWithPassword({
    email: payload.identifier,
    password: payload.password,
  });
  if (error) throw error;
  if (!data.user || !data.session) throw new Error('Login did not return a session');

  const { data: row, error: rowErr } = await supabase
    .from('users')
    .select('*')
    .eq('auth_id', data.user.id)
    .single();
  if (rowErr) throw rowErr;

  const user = await decorateUser(row as UserRow);
  return { token: data.session.access_token, user };
}

export async function logout(): Promise<void> {
  await supabase.auth.signOut();
}

export async function fetchMe(): Promise<ApiUser> {
  const { data: sess } = await supabase.auth.getUser();
  if (!sess.user) throw new Error('Not authenticated');

  const { data: row, error } = await supabase
    .from('users')
    .select('*')
    .eq('auth_id', sess.user.id)
    .single();
  if (error) throw error;

  return decorateUser(row as UserRow);
}

export async function completeOnboarding(payload: {
  interests: string[];
  follow?: string[];
}): Promise<ApiUser> {
  const { data: sess } = await supabase.auth.getUser();
  if (!sess.user) throw new Error('Not authenticated');

  const { data: row, error } = await supabase
    .from('users')
    .select('*')
    .eq('auth_id', sess.user.id)
    .single();
  if (error) throw error;
  const userId = (row as UserRow).id;

  // Replace interests in one batch
  await supabase.from('user_interests').delete().eq('user_id', userId);
  if (payload.interests.length) {
    await supabase.from('user_interests').insert(
      payload.interests.map((interest) => ({ user_id: userId, interest })),
    );
  }

  // Add follows
  if (payload.follow?.length) {
    await supabase.from('follows').upsert(
      payload.follow.filter((id) => id !== userId).map((followed_id) => ({
        follower_id: userId,
        followed_id,
        created_at: Date.now(),
      })),
      { onConflict: 'follower_id,followed_id' },
    );
  }

  // Mark onboarded
  await supabase.from('users').update({ is_onboarded: true, updated_at: Date.now() }).eq('id', userId);

  const { data: updated } = await supabase.from('users').select('*').eq('id', userId).single();
  return decorateUser(updated as UserRow);
}

export async function requestPasswordReset(identifier: string): Promise<{ ok: true }> {
  const { error } = await supabase.auth.resetPasswordForEmail(identifier, {
    redirectTo: `${window.location.origin}/#/auth?reset=1`,
  });
  if (error) throw error;
  return { ok: true };
}

export async function confirmPasswordReset(_token: string, password: string): Promise<{ ok: true }> {
  // Supabase delivers the recovery session via the redirect URL; the user is already
  // signed in by the time they land on the reset page. We just update the password.
  const { error } = await supabase.auth.updateUser({ password });
  if (error) throw error;
  return { ok: true };
}
