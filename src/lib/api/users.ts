import { ApiUser } from '@/lib/api/auth';
import { supabase } from '@/lib/supabaseClient';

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

async function decorateUser(row: UserRow): Promise<ApiUser> {
  const [followersRes, followingRes, interestsRes] = await Promise.all([
    supabase.from('follows').select('*', { count: 'exact', head: true }).eq('followed_id', row.id),
    supabase.from('follows').select('followed_id').eq('follower_id', row.id),
    supabase.from('user_interests').select('interest').eq('user_id', row.id),
  ]);

  const followingList = (followingRes.data ?? []).map((r: { followed_id: string }) => r.followed_id);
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

export async function fetchUserByUsername(username: string): Promise<ApiUser> {
  const { data, error } = await supabase.from('users').select('*').eq('username', username).single();
  if (error) throw error;
  return decorateUser(data as UserRow);
}

export async function searchUsers(q: string, limit = 20): Promise<ApiUser[]> {
  const pattern = `%${q.replace(/[%_]/g, '')}%`;
  const { data, error } = await supabase
    .from('users')
    .select('*')
    .or(`name.ilike.${pattern},username.ilike.${pattern}`)
    .limit(limit);
  if (error) throw error;
  const rows = (data ?? []) as UserRow[];
  return Promise.all(rows.map(decorateUser));
}

/**
 * Upload a file to the avatars Storage bucket. Returns the public URL.
 * Path is namespaced under the current user's public.users.id so the per-user
 * RLS policies on storage.objects allow the write.
 */
export async function uploadFile(file: File): Promise<string> {
  const { data: authData } = await supabase.auth.getUser();
  if (!authData.user) throw new Error('Not authenticated');
  const { data: row } = await supabase.from('users').select('id').eq('auth_id', authData.user.id).maybeSingle();
  const userId = (row as { id: string } | null)?.id;
  if (!userId) throw new Error('User row not found');

  const ext = file.name.split('.').pop() ?? 'bin';
  const path = `${userId}/${Date.now()}-${Math.random().toString(16).slice(2, 10)}.${ext}`;

  const { error: uploadErr } = await supabase.storage
    .from('avatars')
    .upload(path, file, { upsert: true, contentType: file.type });
  if (uploadErr) throw uploadErr;

  const { data: pub } = supabase.storage.from('avatars').getPublicUrl(path);
  return pub.publicUrl;
}
