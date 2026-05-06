import { supabase } from '@/lib/supabaseClient';

export interface PremiumStatus {
  tier: 'free' | 'portfolio' | 'bureaucrat';
  startedAt: number | null;
  renewsAt: number | null;
}

async function getMyRow() {
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) throw new Error('Not authenticated');
  const { data, error } = await supabase
    .from('users')
    .select('id, subscription_tier, subscription_started_at')
    .eq('auth_id', auth.user.id)
    .single();
  if (error) throw error;
  return data as { id: string; subscription_tier: PremiumStatus['tier']; subscription_started_at: number | null };
}

export async function fetchPremiumStatus(): Promise<PremiumStatus> {
  const row = await getMyRow();
  const renewsAt = row.subscription_started_at ? row.subscription_started_at + 30 * 24 * 60 * 60 * 1000 : null;
  return { tier: row.subscription_tier, startedAt: row.subscription_started_at, renewsAt };
}

export async function subscribeTier(tier: 'portfolio' | 'bureaucrat'): Promise<{ ok: boolean; tier: string }> {
  const row = await getMyRow();
  const { error } = await supabase
    .from('users')
    .update({ subscription_tier: tier, subscription_started_at: Date.now(), updated_at: Date.now() })
    .eq('id', row.id);
  if (error) throw error;
  return { ok: true, tier };
}

export async function cancelSubscription(): Promise<{ ok: boolean; tier: string }> {
  const row = await getMyRow();
  const { error } = await supabase
    .from('users')
    .update({ subscription_tier: 'free', subscription_started_at: null, updated_at: Date.now() })
    .eq('id', row.id);
  if (error) throw error;
  return { ok: true, tier: 'free' };
}
