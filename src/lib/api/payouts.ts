import { supabase } from '@/lib/supabaseClient';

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

async function getCurrentUserId(): Promise<string> {
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) throw new Error('Not authenticated');
  const { data, error } = await supabase.from('users').select('id').eq('auth_id', auth.user.id).single();
  if (error) throw error;
  return (data as { id: string }).id;
}

export async function fetchPayouts(): Promise<ApiPayout[]> {
  const me = await getCurrentUserId();
  const { data, error } = await supabase
    .from('payouts')
    .select('*')
    .eq('user_id', me)
    .order('requested_at', { ascending: false });
  if (error) throw error;
  return ((data ?? []) as Array<{
    id: string; amount: number; status: ApiPayout['status']; requested_at: number;
    completed_at: number | null; bank_name: string | null; account_last4: string | null;
  }>).map((r) => ({
    id: r.id,
    amount: r.amount,
    status: r.status,
    requestedAt: r.requested_at,
    completedAt: r.completed_at,
    bankName: r.bank_name,
    accountLast4: r.account_last4,
  }));
}

export async function requestPayout(amount: number): Promise<ApiPayout> {
  const me = await getCurrentUserId();
  const { data: bank } = await supabase.from('banking_details').select('bank_name, account_last4').eq('user_id', me).maybeSingle();
  if (!bank) throw new Error('Add banking details before requesting a payout');
  const b = bank as { bank_name: string; account_last4: string };

  const id = `pyt_${Date.now().toString(36)}_${Math.random().toString(16).slice(2, 14)}`;
  const { data, error } = await supabase.from('payouts').insert({
    id,
    user_id: me,
    amount,
    status: 'processing',
    requested_at: Date.now(),
    completed_at: null,
    bank_name: b.bank_name,
    account_last4: b.account_last4,
  }).select('*').single();
  if (error) throw error;
  const r = data as { id: string; amount: number; status: ApiPayout['status']; requested_at: number; completed_at: number | null; bank_name: string | null; account_last4: string | null };
  return {
    id: r.id, amount: r.amount, status: r.status, requestedAt: r.requested_at,
    completedAt: r.completed_at, bankName: r.bank_name, accountLast4: r.account_last4,
  };
}

export async function fetchBankingDetails(): Promise<ApiBankingDetails | null> {
  const me = await getCurrentUserId();
  const { data, error } = await supabase.from('banking_details').select('*').eq('user_id', me).maybeSingle();
  if (error) throw error;
  if (!data) return null;
  const r = data as {
    holder_name: string; account_number: string; account_last4: string;
    ifsc: string; bank_name: string; pan: string | null; upi_id: string | null; verified: boolean;
  };
  return {
    holderName: r.holder_name,
    accountNumber: r.account_number,
    accountLast4: r.account_last4,
    ifsc: r.ifsc,
    bankName: r.bank_name,
    pan: r.pan,
    upiId: r.upi_id,
    verified: r.verified,
  };
}

export async function saveBankingDetails(details: {
  holderName: string;
  accountNumber: string;
  ifsc: string;
  bankName: string;
  pan?: string;
  upiId?: string;
}): Promise<void> {
  const me = await getCurrentUserId();
  const last4 = details.accountNumber.slice(-4);
  const { error } = await supabase.from('banking_details').upsert(
    {
      user_id: me,
      holder_name: details.holderName,
      account_number: details.accountNumber,
      account_last4: last4,
      ifsc: details.ifsc,
      bank_name: details.bankName,
      pan: details.pan ?? null,
      upi_id: details.upiId ?? null,
      verified: false,
      updated_at: Date.now(),
    },
    { onConflict: 'user_id' },
  );
  if (error) throw error;
}
