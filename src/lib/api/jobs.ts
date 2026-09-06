import { track } from '@/lib/analytics/analytics';
import { apiDelete, apiGet, apiPatch, apiPost } from '@/lib/apiClient';

/** Lifecycle of a single application, as the publisher moves it along. */
export type ApplicationStatus = 'pending' | 'shortlisted' | 'accepted' | 'rejected';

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
  /**
   * Whether the SIGNED-IN viewer has already applied, and where that
   * application stands. Both are computed per-request by the backend, so every
   * job payload is enough to render the Apply button honestly — no client-side
   * guessing, no "apply twice" loophole. Anonymous viewers get `false`/`null`.
   */
  hasApplied: boolean;
  applicationStatus: ApplicationStatus | null;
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
  status: ApplicationStatus;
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

/** Publisher-facing status label (applicant lists, status pills). */
export function displayApplicationStatus(status: ApplicationStatus): string {
  return ({
    pending: 'Pending',
    shortlisted: 'Shortlisted',
    accepted: 'Accepted',
    rejected: 'Rejected',
  } as Record<ApplicationStatus, string>)[status];
}

/**
 * Applicant-facing label for the (non-interactive) Apply button once they've
 * applied. "Rejected" is the publisher's word, not something to say back to the
 * candidate in a button.
 */
export function appliedStateLabel(status: ApplicationStatus): string {
  switch (status) {
    case 'shortlisted':
      return 'Applied · Shortlisted';
    case 'accepted':
      return 'Applied · Accepted';
    case 'rejected':
      return 'Applied · Not selected';
    default:
      return 'Applied';
  }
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
  // Promoting spends a hot-job credit; the credit purchase itself is
  // separate (buyJobCredits).
  track('hot_job_purchased', { amount: 1 });
}

export async function fetchJobCredits(): Promise<JobCredits> {
  return apiGet<JobCredits>('/me/job-credits');
}

export async function buyJobCredits(kind: 'hot_job' | 'hot_app', quantity: number): Promise<void> {
  await apiPost<{ ok: true }>('/me/job-credits/buy', { kind, quantity });
}

/**
 * Everything the apply form collects. The extra fields below used to be typed
 * by the applicant and then dropped on the floor — the publisher opened the
 * application and found nothing but the cover note.
 */
export interface ApplyJobPayload {
  coverNote?: string;
  isHot?: boolean;
  phone?: string;
  currentRole?: string;
  experience?: string;
  expectedSalary?: string;
  noticePeriod?: string;
  whyInterested?: string;
}

/**
 * Apply once. A second attempt answers **409** with
 * "You have already applied to this job." — surface that message and re-fetch
 * the job so `hasApplied` flips the button.
 *
 * There is deliberately no `unapplyJob`: DELETE /jobs/:id/apply now always
 * fails with 409 ("Applications cannot be withdrawn once submitted."), because
 * withdraw-then-reapply was the way around the one-application rule.
 */
export async function applyToJob(id: string, opts: ApplyJobPayload = {}): Promise<{ ok: boolean; status: string }> {
  const res = await apiPost<{ ok: boolean; status: string }>(
    `/jobs/${encodeURIComponent(id)}/apply`, opts,
  );
  track('job_applied', { job_id: id, is_hot: Boolean(opts.isHot) });
  // A hot application spends one credit; tracked separately from the
  // application itself.
  if (opts.isHot) track('hot_application_purchased', { amount: 1 });
  return res;
}

export async function fetchMyApplications(): Promise<JobApplication[]> {
  const r = await apiGet<{ applications: JobApplication[] }>('/me/applications');
  return r.applications;
}

/**
 * One row of GET /jobs/:id/applications — the publisher's view of an
 * application. It carries the applicant's answers as submitted, so the
 * manage-work section can open the APPLICATION itself instead of bouncing the
 * publisher to a profile page.
 */
export interface PublisherJobApplication {
  applicantId: string;
  name: string;
  username: string;
  avatar: string | null;
  status: ApplicationStatus;
  isHot: boolean;
  coverNote: string | null;
  appliedAt: number;
  email: string | null;
  phone: string | null;
  currentRole: string | null;
  experience: string | null;
  expectedSalary: string | null;
  noticePeriod: string | null;
  whyInterested: string | null;
  applicantTagline: string | null;
  applicantLocation: string | null;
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
  status: ApplicationStatus,
): Promise<void> {
  await apiPatch<{ ok: true; status: string }>(
    `/jobs/${encodeURIComponent(jobId)}/applications/${encodeURIComponent(applicantId)}`,
    { status },
  );
}
