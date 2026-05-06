import { supabase } from '@/lib/supabaseClient';

export interface ApiJob {
  id: string;
  title: string;
  company: string | null;
  location: string | null;
  mode: 'remote' | 'hybrid' | 'onsite' | null;
  type: 'full_time' | 'part_time' | 'contract' | 'internship' | null;
  salary: string | null;
  experience: string | null;
  description: string;
  skills: string[];
  tags: string[];
  isHot: boolean;
  hotUntil: number | null;
  publisherId: string;
  publisherName: string | null;
  publisherHandle: string | null;
  publisherAvatar: string | null;
  createdAt: number;
}

export interface CreateJobPayload {
  title: string;
  company?: string;
  location?: string;
  mode?: 'remote' | 'hybrid' | 'onsite';
  type?: 'full_time' | 'part_time' | 'contract' | 'internship';
  salary?: string;
  experience?: string;
  description?: string;
  skills?: string[];
  tags?: string[];
  isHot?: boolean;
  applicationDeadline?: string;
  contactEmail?: string;
  website?: string;
}

export type UpdateJobPayload = Partial<CreateJobPayload>;

export interface JobListQuery {
  q?: string;
  mode?: 'remote' | 'hybrid' | 'onsite';
  type?: 'full_time' | 'part_time' | 'contract' | 'internship';
  publisherId?: string;
  limit?: number;
}

export interface JobCredits {
  hotJobs: number;
  hotApps: number;
  prices: { hotJob: number; hotApp: number };
}

const PRICES = { hotJob: 49900, hotApp: 9900 };

interface JobRow {
  id: string;
  publisher_id: string;
  title: string;
  company: string | null;
  location: string | null;
  mode: 'remote' | 'hybrid' | 'onsite' | null;
  type: 'full_time' | 'part_time' | 'contract' | 'internship' | null;
  salary: string | null;
  experience: string | null;
  skills_json: string[] | null;
  tags_json: string[] | null;
  description: string;
  is_hot: boolean;
  hot_until: number | null;
  created_at: number;
  publisher?: { id: string; name: string; username: string; avatar_url: string | null } | null;
}

const JOB_SELECT = '*, publisher:users!jobs_publisher_id_fkey(id, name, username, avatar_url)';

function decorate(r: JobRow): ApiJob {
  return {
    id: r.id,
    title: r.title,
    company: r.company,
    location: r.location,
    mode: r.mode,
    type: r.type,
    salary: r.salary,
    experience: r.experience,
    description: r.description,
    skills: Array.isArray(r.skills_json) ? r.skills_json : [],
    tags: Array.isArray(r.tags_json) ? r.tags_json : [],
    isHot: r.is_hot,
    hotUntil: r.hot_until,
    publisherId: r.publisher_id,
    publisherName: r.publisher?.name ?? null,
    publisherHandle: r.publisher?.username ?? null,
    publisherAvatar: r.publisher?.avatar_url ?? null,
    createdAt: r.created_at,
  };
}

async function getCurrentUserId(): Promise<string | null> {
  const { data } = await supabase.auth.getUser();
  if (!data.user) return null;
  const { data: row } = await supabase.from('users').select('id').eq('auth_id', data.user.id).maybeSingle();
  return (row as { id: string } | null)?.id ?? null;
}

export function normalizeMode(mode: string): 'remote' | 'hybrid' | 'onsite' | undefined {
  const map: Record<string, 'remote' | 'hybrid' | 'onsite'> = {
    Remote: 'remote', Hybrid: 'hybrid', 'On-site': 'onsite', Onsite: 'onsite',
    remote: 'remote', hybrid: 'hybrid', onsite: 'onsite',
  };
  return map[mode];
}

export function normalizeJobType(type: string): 'full_time' | 'part_time' | 'contract' | 'internship' | undefined {
  const map: Record<string, 'full_time' | 'part_time' | 'contract' | 'internship'> = {
    'Full-time': 'full_time', 'Part-time': 'part_time', Contract: 'contract', Internship: 'internship',
    Freelance: 'contract', full_time: 'full_time', part_time: 'part_time', contract: 'contract', internship: 'internship',
  };
  return map[type];
}

export function displayMode(mode: string | null): string {
  if (!mode) return '';
  return ({ remote: 'Remote', hybrid: 'Hybrid', onsite: 'On-site' } as Record<string, string>)[mode] ?? mode;
}

export function displayJobType(type: string | null): string {
  if (!type) return '';
  return ({ full_time: 'Full-time', part_time: 'Part-time', contract: 'Contract', internship: 'Internship' } as Record<string, string>)[type] ?? type;
}

export async function fetchJobs(query: JobListQuery = {}): Promise<ApiJob[]> {
  let q = supabase.from('jobs').select(JOB_SELECT).order('is_hot', { ascending: false }).order('created_at', { ascending: false }).limit(query.limit ?? 100);
  if (query.mode) q = q.eq('mode', query.mode);
  if (query.type) q = q.eq('type', query.type);
  if (query.publisherId) q = q.eq('publisher_id', query.publisherId);
  if (query.q) {
    const pattern = `%${query.q.replace(/[%_]/g, '')}%`;
    q = q.or(`title.ilike.${pattern},company.ilike.${pattern},description.ilike.${pattern}`);
  }
  const { data, error } = await q;
  if (error) throw error;
  return ((data ?? []) as unknown as JobRow[]).map(decorate);
}

export async function fetchJob(id: string): Promise<ApiJob> {
  const { data, error } = await supabase.from('jobs').select(JOB_SELECT).eq('id', id).single();
  if (error) throw error;
  return decorate(data as unknown as JobRow);
}

export async function createJob(payload: CreateJobPayload): Promise<ApiJob> {
  const me = await getCurrentUserId();
  if (!me) throw new Error('Not authenticated');
  const id = `job_${Date.now().toString(36)}_${Math.random().toString(16).slice(2, 14)}`;

  // If isHot, deduct a hot_jobs credit first.
  if (payload.isHot) {
    const { data: credits } = await supabase.from('job_credits').select('hot_jobs_remaining').eq('user_id', me).maybeSingle();
    const remaining = (credits as { hot_jobs_remaining: number } | null)?.hot_jobs_remaining ?? 0;
    if (remaining < 1) throw new Error('No hot job credits remaining');
    await supabase.from('job_credits').update({ hot_jobs_remaining: remaining - 1, updated_at: Date.now() }).eq('user_id', me);
  }

  const { data, error } = await supabase.from('jobs').insert({
    id,
    publisher_id: me,
    title: payload.title,
    company: payload.company ?? null,
    location: payload.location ?? null,
    mode: payload.mode ?? null,
    type: payload.type ?? null,
    salary: payload.salary ?? null,
    experience: payload.experience ?? null,
    skills_json: payload.skills ?? [],
    tags_json: payload.tags ?? [],
    description: payload.description ?? '',
    is_hot: payload.isHot ?? false,
    hot_until: payload.isHot ? Date.now() + 7 * 24 * 60 * 60 * 1000 : null,
    created_at: Date.now(),
  }).select(JOB_SELECT).single();
  if (error) throw error;
  return decorate(data as unknown as JobRow);
}

export async function updateJob(id: string, payload: UpdateJobPayload): Promise<ApiJob> {
  const updates: Record<string, unknown> = {};
  if (payload.title !== undefined) updates.title = payload.title;
  if (payload.company !== undefined) updates.company = payload.company;
  if (payload.location !== undefined) updates.location = payload.location;
  if (payload.mode !== undefined) updates.mode = payload.mode;
  if (payload.type !== undefined) updates.type = payload.type;
  if (payload.salary !== undefined) updates.salary = payload.salary;
  if (payload.experience !== undefined) updates.experience = payload.experience;
  if (payload.description !== undefined) updates.description = payload.description;
  if (payload.skills !== undefined) updates.skills_json = payload.skills;
  if (payload.tags !== undefined) updates.tags_json = payload.tags;
  const { data, error } = await supabase.from('jobs').update(updates).eq('id', id).select(JOB_SELECT).single();
  if (error) throw error;
  return decorate(data as unknown as JobRow);
}

export async function deleteJob(id: string): Promise<void> {
  const { error } = await supabase.from('jobs').delete().eq('id', id);
  if (error) throw error;
}

export async function promoteJob(id: string): Promise<void> {
  const me = await getCurrentUserId();
  if (!me) throw new Error('Not authenticated');
  const { data: credits } = await supabase.from('job_credits').select('hot_jobs_remaining').eq('user_id', me).maybeSingle();
  const remaining = (credits as { hot_jobs_remaining: number } | null)?.hot_jobs_remaining ?? 0;
  if (remaining < 1) throw new Error('No hot job credits remaining');
  await supabase.from('job_credits').update({ hot_jobs_remaining: remaining - 1, updated_at: Date.now() }).eq('user_id', me);
  await supabase.from('jobs').update({ is_hot: true, hot_until: Date.now() + 7 * 24 * 60 * 60 * 1000 }).eq('id', id);
}

export async function fetchJobCredits(): Promise<JobCredits> {
  const me = await getCurrentUserId();
  if (!me) return { hotJobs: 0, hotApps: 0, prices: PRICES };
  const { data } = await supabase.from('job_credits').select('hot_jobs_remaining, hot_apps_remaining').eq('user_id', me).maybeSingle();
  const r = data as { hot_jobs_remaining: number; hot_apps_remaining: number } | null;
  return {
    hotJobs: r?.hot_jobs_remaining ?? 0,
    hotApps: r?.hot_apps_remaining ?? 0,
    prices: PRICES,
  };
}

export async function buyJobCredits(kind: 'hot_job' | 'hot_app', quantity: number): Promise<void> {
  const me = await getCurrentUserId();
  if (!me) throw new Error('Not authenticated');
  const col = kind === 'hot_job' ? 'hot_jobs_remaining' : 'hot_apps_remaining';
  const { data: existing } = await supabase.from('job_credits').select(col).eq('user_id', me).maybeSingle();
  const current = (existing as Record<string, number> | null)?.[col] ?? 0;
  await supabase.from('job_credits').upsert(
    { user_id: me, [col]: current + quantity, updated_at: Date.now() },
    { onConflict: 'user_id' },
  );
}

export interface JobApplication {
  jobId: string;
  status: 'pending' | 'shortlisted' | 'accepted' | 'rejected';
  isHot: boolean;
  appliedAt: number;
}

export async function applyToJob(id: string, opts: { coverNote?: string; isHot?: boolean } = {}): Promise<{ ok: boolean; status: string }> {
  const me = await getCurrentUserId();
  if (!me) throw new Error('Not authenticated');
  const { error } = await supabase.from('job_applications').insert({
    job_id: id,
    applicant_id: me,
    cover_note: opts.coverNote ?? null,
    is_hot: opts.isHot ?? false,
    applied_at: Date.now(),
  });
  if (error) throw error;
  return { ok: true, status: 'pending' };
}

export async function unapplyJob(id: string): Promise<{ ok: boolean }> {
  const me = await getCurrentUserId();
  if (!me) throw new Error('Not authenticated');
  const { error } = await supabase.from('job_applications').delete().match({ job_id: id, applicant_id: me });
  if (error) throw error;
  return { ok: true };
}

export async function fetchMyApplications(): Promise<JobApplication[]> {
  const me = await getCurrentUserId();
  if (!me) return [];
  const { data, error } = await supabase
    .from('job_applications')
    .select('job_id, status, is_hot, applied_at')
    .eq('applicant_id', me)
    .order('applied_at', { ascending: false });
  if (error) throw error;
  return ((data ?? []) as Array<{ job_id: string; status: JobApplication['status']; is_hot: boolean; applied_at: number }>).map((r) => ({
    jobId: r.job_id,
    status: r.status,
    isHot: r.is_hot,
    appliedAt: r.applied_at,
  }));
}
