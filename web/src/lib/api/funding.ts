import { apiDelete, apiGet, apiPatch, apiPost } from '@/lib/apiClient';

export interface ApiFundingListing {
  id: string;
  companyName: string;
  tagline: string | null;
  description: string;
  fundingType: string;
  fundingStage: string | null;
  fundingAmount: string;
  businessStage: string;
  industry: string | null;
  revenue: string | null;
  ebitda: string | null;
  valuation: string | null;
  numberOfDirectors: string | null;
  teamSize: string | null;
  foundedYear: string | null;
  website: string | null;
  pitchDeck: string | null;
  address: string | null;
  contactEmail: string | null;
  contactPhone: string | null;
  tags: string[];
  views: number;
  status: 'active' | 'inactive';
  createdAt: number;
  publisherId: string;
  publisherName: string | null;
  publisherHandle: string | null;
  publisherAvatar: string | null;
  interestedCount: number;
  isInterested: boolean;
}

export type CreateFundingPayload = Partial<Omit<ApiFundingListing, 'id' | 'views' | 'status' | 'createdAt' | 'publisherId' | 'publisherName' | 'publisherHandle' | 'publisherAvatar' | 'interestedCount' | 'isInterested'>> & {
  companyName: string;
  fundingType: string;
};

export interface FundingListQuery {
  q?: string;
  fundingType?: string;
  publisherId?: string;
  limit?: number;
}

function qs(params: Record<string, string | number | undefined>): string {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null && v !== '') sp.set(k, String(v));
  const s = sp.toString();
  return s ? `?${s}` : '';
}

export async function fetchFundingListings(query: FundingListQuery = {}): Promise<ApiFundingListing[]> {
  const r = await apiGet<{ listings: ApiFundingListing[] }>(`/funding${qs(query as Record<string, string | number | undefined>)}`);
  return r.listings;
}

export async function fetchFundingListing(id: string): Promise<ApiFundingListing> {
  const r = await apiGet<{ listing: ApiFundingListing }>(`/funding/${encodeURIComponent(id)}`);
  return r.listing;
}

export async function createFundingListing(payload: CreateFundingPayload): Promise<ApiFundingListing> {
  const r = await apiPost<{ listing: ApiFundingListing }>('/funding', payload);
  return r.listing;
}

export async function updateFundingListing(id: string, payload: Partial<CreateFundingPayload>): Promise<ApiFundingListing> {
  const r = await apiPatch<{ listing: ApiFundingListing }>(`/funding/${encodeURIComponent(id)}`, payload);
  return r.listing;
}

export async function deleteFundingListing(id: string): Promise<void> {
  await apiDelete(`/funding/${encodeURIComponent(id)}`);
}

/** Express interest — records the viewer and opens a DM with the publisher. */
export async function markInterestInFunding(id: string, message?: string): Promise<{ conversationId: string; created: boolean }> {
  return apiPost(`/funding/${encodeURIComponent(id)}/interest`, { message });
}
