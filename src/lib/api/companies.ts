import { apiGet, apiPatch, apiPost } from '@/lib/apiClient';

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
  contactEmail: string | null;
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
  contactEmail?: string | null;
  description?: string;
  tagline?: string;
  avatar?: string | null;
  banner?: string | null;
}

export type UpdateCompanyPayload = Partial<CreateCompanyPayload>;

export async function createCompany(payload: CreateCompanyPayload): Promise<ApiCompany> {
  const r = await apiPost<{ company: ApiCompany }>('/companies', payload);
  return r.company;
}

export async function fetchMyCompanies(): Promise<ApiCompany[]> {
  const r = await apiGet<{ companies: ApiCompany[] }>('/companies/mine');
  return r.companies;
}

export async function fetchCompany(id: string): Promise<ApiCompany> {
  const r = await apiGet<{ company: ApiCompany }>(`/companies/${encodeURIComponent(id)}`);
  return r.company;
}

export async function updateCompany(id: string, payload: UpdateCompanyPayload): Promise<ApiCompany> {
  const r = await apiPatch<{ company: ApiCompany }>(`/companies/${encodeURIComponent(id)}`, payload);
  return r.company;
}
