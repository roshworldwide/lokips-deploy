import { apiGet, apiPatch, apiPost } from '@/lib/apiClient';

export interface ApiCampaign {
  id: string;
  ownerId: string;
  type: string;
  subType: string | null;
  contentId: string | null;
  amount: number;
  durationDays: number;
  goal: string | null;
  websiteUrl: string | null;
  billing: { name?: string; email?: string; gst?: string };
  status: 'active' | 'paused' | 'completed' | 'draft';
  createdAt: number;
}

export interface CreateCampaignPayload {
  type: 'social_feed' | 'web_network' | 'videos' | 'clubs' | 'finance_office' | 'profile';
  subType?: 'hotspots' | 'spring_boost' | 'recommendation';
  contentId?: string;
  amount: number;
  durationDays: number;
  goal?: 'profile_visit' | 'website_visit' | 'message';
  websiteUrl?: string | null;
  billing?: { name?: string; email?: string; gst?: string };
  status?: 'active' | 'paused' | 'draft';
}

export async function createCampaign(payload: CreateCampaignPayload): Promise<ApiCampaign> {
  const r = await apiPost<{ campaign: ApiCampaign }>('/ads/campaigns', payload);
  return r.campaign;
}

export async function fetchCampaigns(): Promise<ApiCampaign[]> {
  const r = await apiGet<{ campaigns: ApiCampaign[] }>('/ads/campaigns');
  return r.campaigns;
}

export async function updateCampaign(
  id: string,
  updates: { status?: string; amount?: number; durationDays?: number; websiteUrl?: string | null },
): Promise<ApiCampaign> {
  const r = await apiPatch<{ campaign: ApiCampaign }>(`/ads/campaigns/${encodeURIComponent(id)}`, updates);
  return r.campaign;
}

export async function fetchCampaignSummary(id: string): Promise<{ impressions: number; clicks: number; ctr: number }> {
  return apiGet(`/ads/campaigns/${encodeURIComponent(id)}/summary`);
}

export async function recordAdEvents(
  events: Array<{ campaignId: string; contentId?: string; kind: 'impression' | 'click'; action?: string; ts?: number }>,
): Promise<void> {
  await apiPost('/ads/events', { events });
}
