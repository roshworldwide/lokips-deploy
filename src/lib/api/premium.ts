import { track } from '@/lib/analytics/analytics';
import { apiGet, apiPost } from '@/lib/apiClient';
import type { OrderResponse } from '@/lib/payments';

export interface PremiumStatus {
  tier: 'free' | 'portfolio' | 'bureaucrat';
  startedAt: number | null;
  renewsAt: number | null;
}

export async function fetchPremiumStatus(): Promise<PremiumStatus> {
  return apiGet<PremiumStatus>('/premium/me');
}

/** Creates a premium order (paid via Razorpay; dev auto-settles). The tier is
 * granted only once the order is paid — complete it with completePayment(). */
export async function subscribeTier(
  tier: 'portfolio' | 'bureaucrat',
  plan?: 'individual' | 'group',
  period?: 'monthly' | 'yearly',
): Promise<OrderResponse> {
  return apiPost<OrderResponse>('/premium/subscribe', { tier, plan, period });
}

export async function cancelSubscription(): Promise<{ ok: boolean; tier: string }> {
  const res = await apiPost<{ ok: boolean; tier: string }>('/premium/cancel', {});
  // The plan that was cancelled comes back in the response.
  track('subscription_cancelled', { plan: res.tier });
  return res;
}
