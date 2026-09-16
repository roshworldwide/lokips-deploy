import { track } from '@/lib/analytics/analytics';
import { apiDelete, apiGet, apiPost, apiPut, API_BASE_URL, getAuthToken } from '@/lib/apiClient';

export interface WorkExperience {
  company: string;
  title: string;
  startDate: string;
  endDate: string;
  location: string;
  description: string[];
  achievements: string[];
}

export interface EducationEntry {
  institution: string;
  degree: string;
  fieldOfStudy: string;
  startYear: string;
  endYear: string;
  grade: string;
  location: string;
}

export interface CertificationEntry {
  name: string;
  issuer: string;
  year: string;
}

export interface ProfessionalData {
  currentRole: string;
  currentCompany: string;
  industry: string;
  yearsOfExperience: string;
  summary: string;
  experiences: WorkExperience[];
  education: EducationEntry[];
  skills: string[];
  certifications: CertificationEntry[];
  achievements: string[];
  portfolioUrl: string;
  linkedinUrl: string;
  githubUrl: string;
}

export const EMPTY_PROFESSIONAL: ProfessionalData = {
  currentRole: '',
  currentCompany: '',
  industry: '',
  yearsOfExperience: '',
  summary: '',
  experiences: [],
  education: [],
  skills: [],
  certifications: [],
  achievements: [],
  portfolioUrl: '',
  linkedinUrl: '',
  githubUrl: '',
};

export const EMPTY_EXPERIENCE: WorkExperience = {
  company: '', title: '', startDate: '', endDate: '', location: '', description: [], achievements: [],
};
export const EMPTY_EDUCATION: EducationEntry = {
  institution: '', degree: '', fieldOfStudy: '', startYear: '', endYear: '', grade: '', location: '',
};
export const EMPTY_CERTIFICATION: CertificationEntry = { name: '', issuer: '', year: '' };

export interface ProfessionalResponse {
  data: ProfessionalData;
  resumeUrl: string | null;
  resumeName: string | null;
  parsedAt: number | null;
  parsingAvailable: boolean;
  /** Corporate View is live on the Lokips profile right now. */
  published: boolean;
  /** There is something to publish (a resume, or experience/education/skills). */
  canPublish: boolean;
}

export async function fetchMyProfessional(): Promise<ProfessionalResponse> {
  return apiGet<ProfessionalResponse>('/professional/me');
}

export async function saveMyProfessional(data: ProfessionalData): Promise<void> {
  await apiPut('/professional/me', data);
}

/**
 * Turn Corporate View on or off for this profile.
 *
 * Saving professional details is a DRAFT; this is the explicit publish the
 * profile's Corporate View control waits for (Bapu, 12 Sep 2026). The API
 * refuses to publish an empty record.
 */
export async function setCorporateViewPublished(published: boolean): Promise<void> {
  await apiPut('/professional/me/publish', { published });
}

export interface ResumeParseResult {
  ok: boolean;
  resumeUrl?: string;
  resumeName?: string;
  parsed: boolean;
  data: ProfessionalData | null;
  message: string;
}

/**
 * Upload a PDF resume and have it AI-parsed. The parsed data is RETURNED for
 * review — it is not saved until the user presses Save, so their manual edits
 * are never clobbered.
 */
export async function uploadResume(file: File): Promise<ResumeParseResult> {
  const form = new FormData();
  form.append('file', file);
  const token = getAuthToken();
  const res = await fetch(`${API_BASE_URL}/professional/me/resume`, {
    method: 'POST',
    headers: token ? { Authorization: `Bearer ${token}` } : undefined,
    body: form,
  });
  if (!res.ok) {
    // A bounded label, never the server's message — that text can name the
    // file or quote its contents.
    track('resume_parse_failed', { reason: `http_${res.status}` });
    const body = (await res.json().catch(() => ({}))) as { message?: string };
    throw new Error(body.message || 'Resume upload failed');
  }
  const parsed = (await res.json()) as ResumeParseResult;
  track('resume_uploaded', { file_type: file.name.split('.').pop()?.toLowerCase() ?? 'unknown' });
  if (parsed.parsed && parsed.data) {
    track('resume_parse_succeeded', {
      fields_count: Object.values(parsed.data as unknown as Record<string, unknown>)
        .filter((v) => (Array.isArray(v) ? v.length > 0 : Boolean(v)))
        .length,
    });
  } else {
    track('resume_parse_failed', { reason: 'unreadable' });
  }
  return parsed;
}

/** Re-run parsing against the already-uploaded resume. */
export async function reparseResume(): Promise<ResumeParseResult> {
  return apiPost<ResumeParseResult>('/professional/me/resume/reparse');
}

export async function removeResume(): Promise<void> {
  await apiDelete('/professional/me/resume');
}

/** Public read (Corporate View / another user's professional page). */
export async function fetchProfessionalFor(username: string): Promise<{ data: ProfessionalData }> {
  return apiGet<{ data: ProfessionalData }>(`/professional/${encodeURIComponent(username)}`);
}
