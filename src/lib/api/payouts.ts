import { track } from '@/lib/analytics/analytics';
import { apiGet, apiPost } from '@/lib/apiClient';

export interface ApiPayout {
  id: string;
  amount: number;
  status: 'processing' | 'completed' | 'failed';
  requestedAt: number;
  completedAt: number | null;
  bankName: string | null;
  accountLast4: string | null;
}

export interface ApiBankingDetails {
  holderName: string;
  accountNumber: string;
  accountLast4: string;
  ifsc: string;
  bankName: string;
  pan: string | null;
  upiId: string | null;
  verified: boolean;
}

export async function fetchPayouts(): Promise<ApiPayout[]> {
  const r = await apiGet<{ payouts: ApiPayout[] }>('/payouts/me');
  return r.payouts;
}

export async function requestPayout(amount: number): Promise<ApiPayout> {
  const r = await apiPost<{ payout: ApiPayout }>('/payouts/request', { amount });
  track('payout_requested', { amount });
  return r.payout;
}

export async function fetchBankingDetails(): Promise<ApiBankingDetails | null> {
  const r = await apiGet<{ banking: ApiBankingDetails | null }>('/payouts/banking');
  return r.banking;
}

export async function saveBankingDetails(details: {
  holderName: string;
  accountNumber: string;
  ifsc: string;
  bankName: string;
  pan?: string;
  upiId?: string;
}): Promise<void> {
  await apiPost('/payouts/banking', details);
}
