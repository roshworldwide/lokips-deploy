import { apiDelete, apiGet, apiPatch, apiPost } from '@/lib/apiClient';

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

// Object-literal type (not interface) so it carries an implicit string index
// signature and is assignable to the `qs()` Record<string, …> param below.
export type JobListQuery = {
  q?: string;
  mode?: 'remote' | 'hybrid' | 'onsite';
  type?: 'full_time' | 'part_time' | 'contract' | 'internship';
  publisherId?: string;
  limit?: number;
};

export interface JobCredits {
  hotJobs: number;
  hotApps: number;
  prices: { hotJob: number; hotApp: number };
}

export interface JobApplication {
  jobId: string;
  status: 'pending' | 'shortlisted' | 'accepted' | 'rejected';
  isHot: boolean;
  appliedAt: number;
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

function qs(params: Record<string, string | number | undefined>): string {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null && v !== '') sp.set(k, String(v));
  }
  const s = sp.toString();
  return s ? `?${s}` : '';
}

export async function fetchJobs(query: JobListQuery = {}): Promise<ApiJob[]> {
  const r = await apiGet<{ jobs: ApiJob[] }>(`/jobs${qs(query)}`);
  return r.jobs;
}

export async function fetchJob(id: string): Promise<ApiJob> {
  const r = await apiGet<{ job: ApiJob }>(`/jobs/${encodeURIComponent(id)}`);
  return r.job;
}

export async function createJob(payload: CreateJobPayload): Promise<ApiJob> {
  const r = await apiPost<{ job: ApiJob }>('/jobs', payload);
  return r.job;
}

export async function updateJob(id: string, payload: UpdateJobPayload): Promise<ApiJob> {
  const r = await apiPatch<{ job: ApiJob }>(`/jobs/${encodeURIComponent(id)}`, payload);
  return r.job;
}

export async function deleteJob(id: string): Promise<void> {
  await apiDelete<{ ok: true }>(`/jobs/${encodeURIComponent(id)}`);
}

export async function promoteJob(id: string): Promise<void> {
  await apiPost<{ ok: true }>(`/jobs/${encodeURIComponent(id)}/promote`);
}

export async function fetchJobCredits(): Promise<JobCredits> {
  return apiGet<JobCredits>('/me/job-credits');
}

export async function buyJobCredits(kind: 'hot_job' | 'hot_app', quantity: number): Promise<void> {
  await apiPost<{ ok: true }>('/me/job-credits/buy', { kind, quantity });
}

export async function applyToJob(id: string, opts: { coverNote?: string; isHot?: boolean } = {}): Promise<{ ok: boolean; status: string }> {
  return apiPost<{ ok: boolean; status: string }>(`/jobs/${encodeURIComponent(id)}/apply`, opts);
}

export async function unapplyJob(id: string): Promise<{ ok: boolean }> {
  return apiDelete<{ ok: boolean }>(`/jobs/${encodeURIComponent(id)}/apply`);
}

export async function fetchMyApplications(): Promise<JobApplication[]> {
  const r = await apiGet<{ applications: JobApplication[] }>('/me/applications');
  return r.applications;
}

export interface PublisherJobApplication {
  applicantId: string;
  name: string;
  username: string;
  avatar: string | null;
  status: 'pending' | 'shortlisted' | 'accepted' | 'rejected';
  isHot: boolean;
  coverNote: string | null;
  appliedAt: number;
}

export async function fetchJobApplications(jobId: string): Promise<PublisherJobApplication[]> {
  const r = await apiGet<{ applications: PublisherJobApplication[] }>(
    `/jobs/${encodeURIComponent(jobId)}/applications`,
  );
  return r.applications;
}

export async function updateApplicationStatus(
  jobId: string,
  applicantId: string,
  status: 'pending' | 'shortlisted' | 'accepted' | 'rejected',
): Promise<void> {
  await apiPatch<{ ok: true; status: string }>(
    `/jobs/${encodeURIComponent(jobId)}/applications/${encodeURIComponent(applicantId)}`,
    { status },
  );
}
