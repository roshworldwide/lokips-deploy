import { supabase } from '@/lib/supabaseClient';

export interface ApiCompany {
  id: string;
  ownerId: string;
  name: string;
  industry: string | null;
  size: string | null;
  website: string | null;
  country: string | null;
  city: string | null;
  address: string | null;
  description: string;
  tagline: string | null;
  avatar: string | null;
  banner: string | null;
  verified: boolean;
  createdAt: number;
}

export interface CreateCompanyPayload {
  name: string;
  industry?: string;
  size?: string;
  website?: string | null;
  country?: string;
  city?: string;
  address?: string;
  description?: string;
  tagline?: string;
  avatar?: string | null;
  banner?: string | null;
}

export type UpdateCompanyPayload = Partial<CreateCompanyPayload>;

interface CompanyRow {
  id: string;
  owner_id: string;
  name: string;
  industry: string | null;
  size: string | null;
  website: string | null;
  country: string | null;
  city: string | null;
  address: string | null;
  description: string;
  tagline: string | null;
  avatar_url: string | null;
  banner_url: string | null;
  verified: boolean;
  created_at: number;
}

function decorate(r: CompanyRow): ApiCompany {
  return {
    id: r.id,
    ownerId: r.owner_id,
    name: r.name,
    industry: r.industry,
    size: r.size,
    website: r.website,
    country: r.country,
    city: r.city,
    address: r.address,
    description: r.description,
    tagline: r.tagline,
    avatar: r.avatar_url,
    banner: r.banner_url,
    verified: r.verified,
    createdAt: r.created_at,
  };
}

async function getCurrentUserId(): Promise<string | null> {
  const { data } = await supabase.auth.getUser();
  if (!data.user) return null;
  const { data: row } = await supabase.from('users').select('id').eq('auth_id', data.user.id).maybeSingle();
  return (row as { id: string } | null)?.id ?? null;
}

export async function createCompany(payload: CreateCompanyPayload): Promise<ApiCompany> {
  const me = await getCurrentUserId();
  if (!me) throw new Error('Not authenticated');
  const id = `cmp_${Date.now().toString(36)}_${Math.random().toString(16).slice(2, 14)}`;
  const { data, error } = await supabase.from('companies').insert({
    id,
    owner_id: me,
    name: payload.name,
    industry: payload.industry ?? null,
    size: payload.size ?? null,
    website: payload.website ?? null,
    country: payload.country ?? null,
    city: payload.city ?? null,
    address: payload.address ?? null,
    description: payload.description ?? '',
    tagline: payload.tagline ?? null,
    avatar_url: payload.avatar ?? null,
    banner_url: payload.banner ?? null,
    created_at: Date.now(),
  }).select('*').single();
  if (error) throw error;
  return decorate(data as CompanyRow);
}

export async function fetchCompany(id: string): Promise<ApiCompany> {
  const { data, error } = await supabase.from('companies').select('*').eq('id', id).single();
  if (error) throw error;
  return decorate(data as CompanyRow);
}

export async function updateCompany(id: string, payload: UpdateCompanyPayload): Promise<ApiCompany> {
  const updates: Record<string, unknown> = {};
  if (payload.name !== undefined) updates.name = payload.name;
  if (payload.industry !== undefined) updates.industry = payload.industry;
  if (payload.size !== undefined) updates.size = payload.size;
  if (payload.website !== undefined) updates.website = payload.website;
  if (payload.country !== undefined) updates.country = payload.country;
  if (payload.city !== undefined) updates.city = payload.city;
  if (payload.address !== undefined) updates.address = payload.address;
  if (payload.description !== undefined) updates.description = payload.description;
  if (payload.tagline !== undefined) updates.tagline = payload.tagline;
  if (payload.avatar !== undefined) updates.avatar_url = payload.avatar;
  if (payload.banner !== undefined) updates.banner_url = payload.banner;
  const { data, error } = await supabase.from('companies').update(updates).eq('id', id).select('*').single();
  if (error) throw error;
  return decorate(data as CompanyRow);
}
