// Real data plumbing for Corporate View.
//
// This app used to render a single hardcoded profile (a fake "Arjun Mehta")
// no matter what URL or search input hit it — see the App.tsx history. This
// module is what replaced that: it reads a Lokips username (from the page
// path or from the "paste a profile link" search box) and fetches the
// person's real public identity + structured professional details from the
// same backend the main Lokips app uses.
//
// Both endpoints are intentionally public/unauthenticated (see
// backend/src/routes/users.routes.ts GET /:username and
// backend/src/routes/professional.routes.ts GET /:username, the latter's own
// docstring literally says "Public read for Corporate View") — no login flow
// needed here.

const API_BASE = ((import.meta.env.VITE_API_URL as string | undefined)?.trim() || 'https://api.lokips.com/api/v1').replace(/\/+$/, '');

import { resolveSkillLogo } from './logos';

export interface ExperienceEntry {
  role: string;
  company: string;
  letter: string;
  period: string;
  dur: string;
  loc: string;
  desc: string;
  tags: string[];
  techStack: string[];
  keyMetric: string;
}

export interface EducationEntry {
  school: string;
  letter: string;
  degree: string;
  period: string;
  startDate: string;
  endDate: string;
  loc: string;
  verified: boolean;
  activities: string | null;
}

export interface CertEntry {
  name: string;
  issuer: string;
  letter: string;
  date: string;
  verified: boolean;
  color: string;
  credentialId: string;
  logo: string | null;
  pdfUrl: string;
}

export interface SkillEntry {
  name: string;
  logo: string | null;
  tier: 'expert' | 'proficient' | 'familiar';
}

export interface ProjectEntry {
  name: string;
  image: string;
  tagline: string;
  keywords: string[];
  lokipsUrl: string;
}

export interface ProfileData {
  name: string;
  username: string;
  avatar: string | null;
  role: string;
  company: string;
  openStatus: 'open_to_work' | 'hiring' | null;
  // Real verification status from the backend (users.is_verified) — never
  // inferred or defaulted to true. See publicUser() in
  // backend/src/lib/serializers.ts, which is the only source of truth.
  isVerified: boolean;
  userType: 'individual' | 'company' | 'club' | 'user';
  subscriptionTier: 'free' | 'portfolio' | 'bureaucrat';
  industry: string;
  location: string;
  about: string;
  topSkills: string[];
  experience: ExperienceEntry[];
  education: EducationEntry[];
  certs: CertEntry[];
  skills: SkillEntry[];
  projects: ProjectEntry[];
  others: { website: string; awards: string[] };
}

async function getJson(path: string): Promise<any | null> {
  try {
    const res = await fetch(`${API_BASE}${path}`, { headers: { accept: 'application/json' } });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

/**
 * The person's ORIGINAL uploaded resume file, kept as a private S3/Supabase
 * object (backend migration 042) and served back through
 * `GET /professional/:username/resume/file`. Null when they never uploaded a
 * file (filled Corporate View in by hand).
 */
export async function fetchResumeFile(username: string): Promise<{ blob: Blob; filename: string } | null> {
  const handle = username.replace(/^@/, '');
  let res: Response;
  try {
    res = await fetch(`${API_BASE}/professional/${encodeURIComponent(handle)}/resume/file`);
  } catch {
    return null;
  }
  if (!res.ok) return null;
  const named = /filename="([^"]+)"/.exec(res.headers.get('content-disposition') || '');
  return { blob: await res.blob(), filename: named?.[1] || `${handle}_Resume` };
}

/**
 * Resolves a Corporate View magic link's token to the username behind it
 * (`GET /professional/resolve/:token`, backend/src/routes/professional.routes.ts).
 * Returns null for an invalid, revoked or unknown token — the caller shows a
 * "not found" state, same as an unknown username.
 */
export async function resolveShareToken(token: string): Promise<string | null> {
  const res = await getJson(`/professional/resolve/${encodeURIComponent(token)}`);
  return res?.username ?? null;
}

/**
 * Pulls a Corporate View magic-link token out of whatever someone pasted
 * into the search box — a bare 20-char token, or a full
 * corporateview.lokips.com/s/{token} link.
 */
export function parseShareToken(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;
  let candidate = trimmed;
  if (/^https?:\/\//i.test(trimmed)) {
    try {
      const url = new URL(trimmed);
      const segments = url.pathname.split('/').filter(Boolean);
      candidate = segments[segments.length - 1] || '';
    } catch {
      return null;
    }
  }
  return /^[A-Za-z0-9]{20}$/.test(candidate) ? candidate : null;
}

/**
 * Pulls a Lokips username out of whatever someone pasted into the search
 * box — a bare handle ("arjun.mehta" / "@arjun.mehta") or a full profile URL
 * in any of the app's link formats (/@user, /profile/user, /u/user).
 */
export function parseUsername(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;
  if (/^https?:\/\//i.test(trimmed)) {
    try {
      const url = new URL(trimmed);
      const segments = url.pathname.split('/').filter(Boolean);
      const last = segments[segments.length - 1] || '';
      const handle = last.replace(/^@/, '');
      return handle || null;
    } catch {
      return null;
    }
  }
  return trimmed.replace(/^@/, '') || null;
}

function initialLetter(s: string | undefined | null): string {
  const t = (s ?? '').trim();
  return t ? t.charAt(0).toUpperCase() : '?';
}

function stripProtocol(url: string): string {
  return url.trim().replace(/^https?:\/\//i, '').replace(/\/+$/, '');
}

/** "2023-01" / "2023" / full ISO strings — best-effort; blank if unparseable. */
function humanDuration(start: string, end: string, current: boolean): string {
  const parse = (s: string): Date | null => {
    if (!s) return null;
    const d = new Date(/^\d{4}$/.test(s) ? `${s}-01-01` : s.length <= 7 ? `${s}-01` : s);
    return Number.isNaN(d.getTime()) ? null : d;
  };
  const startDate = parse(start);
  const endDate = current ? new Date() : parse(end);
  if (!startDate || !endDate) return '';
  let months = (endDate.getFullYear() - startDate.getFullYear()) * 12 + (endDate.getMonth() - startDate.getMonth());
  if (months < 0) return '';
  const yrs = Math.floor(months / 12);
  const mos = months % 12;
  if (yrs === 0 && mos === 0) return '<1 mo';
  return [yrs ? `${yrs} yr${yrs > 1 ? 's' : ''}` : '', mos ? `${mos} mo${mos > 1 ? 's' : ''}` : ''].filter(Boolean).join(' ');
}

/**
 * Fetches + normalizes a Lokips user's identity and professional details
 * into the shape the rest of this app renders. Returns null when the user
 * doesn't exist, is private to this viewer, or has blocked this viewer —
 * the caller shows a "profile not available" state rather than anything
 * fabricated.
 */
export async function fetchLokipsProfile(username: string): Promise<ProfileData | null> {
  const [userRes, proRes] = await Promise.all([
    getJson(`/users/${encodeURIComponent(username)}`),
    getJson(`/professional/${encodeURIComponent(username)}`),
  ]);

  const user = userRes?.user;
  if (!user || user.hasBlockedYou || user.isLocked) return null;

  const pro = proRes?.data ?? {};

  const experience: ExperienceEntry[] = (pro.experiences ?? []).map((e: any) => ({
    role: e.title || 'Role',
    company: e.company || 'Company',
    letter: initialLetter(e.company),
    period: `${e.startDate || '—'} – ${e.current ? 'Present' : e.endDate || '—'}`,
    dur: humanDuration(e.startDate, e.endDate, !!e.current),
    loc: e.location || '',
    desc: [...(e.description || []), ...(e.achievements || [])].join(' '),
    tags: (e.technologies || []).slice(0, 3),
    techStack: e.technologies || [],
    keyMetric: (e.achievements || [])[0] || '',
    // Company descriptions are enriched live in the UI via
    // src/lib/companyData.ts (Wikipedia REST + free logo services) — nothing
    // is stored or fabricated here.
  }));

  const education: EducationEntry[] = (pro.education ?? []).map((ed: any) => ({
    school: ed.institution || 'Institution',
    letter: initialLetter(ed.institution),
    degree: [ed.degree, ed.fieldOfStudy].filter(Boolean).join(', ') || 'Degree',
    period: `${ed.startYear || '—'} – ${ed.endYear || 'Present'}`,
    startDate: ed.startYear || '',
    endDate: ed.endYear || '',
    loc: ed.location || '',
    // No real verification pipeline exists yet — never claim "Verified by
    // Lokips" for data nobody has actually verified.
    verified: false,
    activities: ed.description || null,
  }));

  const certs: CertEntry[] = (pro.certifications ?? []).map((c: any) => ({
    name: c.name || 'Certification',
    issuer: c.issuer || '',
    letter: initialLetter(c.issuer),
    date: c.year || '',
    verified: false,
    color: '#1D9BF0',
    credentialId: c.credentialId || '',
    logo: null,
    pdfUrl: c.credentialUrl || '',
  }));

  const skills: SkillEntry[] =
    pro.skillLevels && pro.skillLevels.length > 0
      ? pro.skillLevels.map((s: any) => ({
          name: s.skill,
          logo: resolveSkillLogo(s.skill),
          tier: s.proficiency === 'Expert' ? 'expert' : s.proficiency === 'Beginner' ? 'familiar' : 'proficient',
        }))
      : (pro.skills ?? []).map((name: string) => ({ name, logo: resolveSkillLogo(name), tier: 'proficient' as const }));

  const projects: ProjectEntry[] = (pro.projects ?? []).map((p: any) => ({
    name: p.title || 'Project',
    image: p.imageUrl || '',
    tagline: p.description || '',
    keywords: p.technologies || [],
    lokipsUrl: p.liveUrl || p.githubUrl || '',
  }));

  const awards: string[] = (pro.awards ?? []).map((a: any) =>
    [a.title, a.organization].filter(Boolean).join(' — ') + (a.year ? ` (${a.year})` : ''),
  );

  const website = pro.websiteUrl || pro.portfolioUrl || user.website || '';

  return {
    // The name as written on the person's own resume (ProfessionalData.fullName,
    // whose docstring says Corporate View shows this, not the Lokips display
    // name). Falls back to the Edit Profile name, then the bare handle — never
    // an "@handle", which is a Lokips identity rather than a person's name.
    name: pro.fullName || user.name || user.username,
    username: `@${user.username}`,
    avatar: user.avatar || null,
    role: pro.currentRole || user.currentRole || '',
    company: pro.currentCompany || user.professionalCompany || '',
    openStatus: user.openToWork ? 'open_to_work' : user.isHiring ? 'hiring' : null,
    isVerified: !!user.isVerified,
    userType: user.type || 'individual',
    subscriptionTier: user.subscriptionTier || 'free',
    industry: pro.industry || user.industry || '',
    location: user.location || [user.city, user.country].filter(Boolean).join(', '),
    about: pro.summary || user.bio || '',
    topSkills: (pro.skills ?? []).slice(0, 5),
    experience,
    education,
    certs,
    skills,
    projects,
    others: { website: website ? stripProtocol(website) : '', awards },
  };
}
