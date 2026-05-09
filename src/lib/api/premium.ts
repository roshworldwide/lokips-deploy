import { apiGet, apiPost } from '@/lib/apiClient';

export interface PremiumStatus {
  tier: 'free' | 'portfolio' | 'bureaucrat';
  startedAt: number | null;
  renewsAt: number | null;
}

export async function fetchPremiumStatus(): Promise<PremiumStatus> {
  return apiGet<PremiumStatus>('/premium/me');
}

export async function subscribeTier(tier: 'portfolio' | 'bureaucrat'): Promise<{ ok: boolean; tier: string }> {
  return apiPost<{ ok: boolean; tier: string }>('/premium/subscribe', { tier });
}

export async function cancelSubscription(): Promise<{ ok: boolean; tier: string }> {
  return apiPost<{ ok: boolean; tier: string }>('/premium/cancel', {});
}
