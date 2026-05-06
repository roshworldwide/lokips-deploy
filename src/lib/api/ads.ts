import { supabase } from '@/lib/supabaseClient';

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

interface Row {
  id: string;
  owner_id: string;
  type: string;
  sub_type: string | null;
  content_id: string | null;
  amount: number;
  duration_days: number;
  goal: string | null;
  website_url: string | null;
  billing_json: Record<string, string> | null;
  status: 'active' | 'paused' | 'completed' | 'draft';
  created_at: number;
}

function decorate(r: Row): ApiCampaign {
  return {
    id: r.id,
    ownerId: r.owner_id,
    type: r.type,
    subType: r.sub_type,
    contentId: r.content_id,
    amount: r.amount,
    durationDays: r.duration_days,
    goal: r.goal,
    websiteUrl: r.website_url,
    billing: r.billing_json ?? {},
    status: r.status,
    createdAt: r.created_at,
  };
}

async function getCurrentUserId(): Promise<string> {
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) throw new Error('Not authenticated');
  const { data, error } = await supabase.from('users').select('id').eq('auth_id', auth.user.id).single();
  if (error) throw error;
  return (data as { id: string }).id;
}

export async function createCampaign(payload: CreateCampaignPayload): Promise<ApiCampaign> {
  const me = await getCurrentUserId();
  const id = `adc_${Date.now().toString(36)}_${Math.random().toString(16).slice(2, 14)}`;
  const { data, error } = await supabase.from('ad_campaigns').insert({
    id,
    owner_id: me,
    type: payload.type,
    sub_type: payload.subType ?? null,
    content_id: payload.contentId ?? null,
    amount: payload.amount,
    duration_days: payload.durationDays,
    goal: payload.goal ?? null,
    website_url: payload.websiteUrl ?? null,
    billing_json: payload.billing ?? {},
    status: payload.status ?? 'active',
    created_at: Date.now(),
  }).select('*').single();
  if (error) throw error;
  return decorate(data as Row);
}

export async function fetchCampaigns(): Promise<ApiCampaign[]> {
  const me = await getCurrentUserId();
  const { data, error } = await supabase
    .from('ad_campaigns')
    .select('*')
    .eq('owner_id', me)
    .order('created_at', { ascending: false })
    .limit(200);
  if (error) throw error;
  return ((data ?? []) as Row[]).map(decorate);
}

export async function updateCampaign(
  id: string,
  updates: { status?: string; amount?: number; durationDays?: number; websiteUrl?: string | null },
): Promise<ApiCampaign> {
  const patch: Record<string, unknown> = {};
  if (updates.status !== undefined) patch.status = updates.status;
  if (updates.amount !== undefined) patch.amount = updates.amount;
  if (updates.durationDays !== undefined) patch.duration_days = updates.durationDays;
  if (updates.websiteUrl !== undefined) patch.website_url = updates.websiteUrl;
  const { data, error } = await supabase.from('ad_campaigns').update(patch).eq('id', id).select('*').single();
  if (error) throw error;
  return decorate(data as Row);
}

export async function fetchCampaignSummary(id: string): Promise<{ impressions: number; clicks: number; ctr: number }> {
  const [imp, clk] = await Promise.all([
    supabase.from('ad_events').select('*', { count: 'exact', head: true }).eq('campaign_id', id).eq('kind', 'impression'),
    supabase.from('ad_events').select('*', { count: 'exact', head: true }).eq('campaign_id', id).eq('kind', 'click'),
  ]);
  const impressions = imp.count ?? 0;
  const clicks = clk.count ?? 0;
  return { impressions, clicks, ctr: impressions ? clicks / impressions : 0 };
}

export async function recordAdEvents(
  events: Array<{ campaignId: string; contentId?: string; kind: 'impression' | 'click'; action?: string; ts?: number }>,
): Promise<void> {
  if (events.length === 0) return;
  const rows = events.map((e) => ({
    campaign_id: e.campaignId,
    content_id: e.contentId ?? null,
    kind: e.kind,
    action: e.action ?? null,
    ts: e.ts ?? Date.now(),
  }));
  await supabase.from('ad_events').insert(rows);
}
