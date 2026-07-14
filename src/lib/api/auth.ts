import { apiGet, apiPost, setAuthToken } from '../apiClient';

/**
 * Backend user shape — mirrors `publicUser()` in backend/src/lib/serializers.ts.
 * The legacy `User` interface in lib/index.ts is the UI-facing shape;
 * `adaptApiUser` in useAuth.ts bridges between the two.
 */
export interface ApiUser {
  id: string;
  name: string;
  username: string;
  email: string;
  bio: string;
  avatar: string | null;
  banner: string | null;
  type: 'individual' | 'company' | 'club';
  isVerified: boolean;
  verifiedAt: number | null;
  isOnboarded: boolean;
  allowMessages: boolean;
  emailVerified: boolean;
  emailVerifiedAt: number | null;
  phone: string | null;
  phoneVerified: boolean;
  joinedDate: string;
  createdAt: number;
  tagline: string | null;
  industry: string | null;
  companySize: string | null;
  country: string | null;
  city: string | null;
  description: string | null;
  currentRole: string | null;
  professionalCompany: string | null;
  companyLink: string | null;
  website: string | null;
  location: string | null;
  openToWork: boolean;
  isHiring: boolean;
  subscriptionTier: 'free' | 'portfolio' | 'bureaucrat';
  subscriptionStartedAt: number | null;
  /** Frontend-only field: the original Fastify backend doesn't expose this yet.
   * Always defaults to false. Re-add backend support if private accounts are
   * needed (see Phase 4 deferred items). */
  isPrivate: boolean;
  followers: number;
  following: number;
  interests: string[];
  followingList: string[];
}

export interface AuthResponse {
  token: string;
  user: ApiUser;
}

export interface SignupPayload {
  name: string;
  username: string;
  email: string;
  password: string;
  type?: 'individual' | 'company' | 'club';
  interests?: string[];
}

export interface LoginPayload {
  /** Email OR username — backend accepts either. */
  identifier: string;
  password: string;
}

function decorate(u: ApiUser): ApiUser {
  // Server doesn't yet send isPrivate; fill the default so UI gates work.
  return { isPrivate: false, ...u } as ApiUser;
}

export async function signup(payload: SignupPayload): Promise<AuthResponse> {
  const res = await apiPost<AuthResponse>('/auth/signup', payload);
  setAuthToken(res.token);
  return { token: res.token, user: decorate(res.user) };
}

export async function login(payload: LoginPayload): Promise<AuthResponse> {
  const res = await apiPost<AuthResponse>('/auth/login', payload);
  setAuthToken(res.token);
  return { token: res.token, user: decorate(res.user) };
}

export async function logout(): Promise<void> {
  try {
    await apiPost('/auth/logout');
  } catch {
    /* token may already be invalid; we still want local state cleared */
  } finally {
    setAuthToken(null);
  }
}

export async function fetchMe(): Promise<ApiUser> {
  const res = await apiGet<{ user: ApiUser }>('/auth/me');
  return decorate(res.user);
}

export async function completeOnboarding(payload: {
  interests: string[];
  follow?: string[];
}): Promise<ApiUser> {
  const res = await apiPost<{ user: ApiUser }>('/auth/onboarding', {
    interests: payload.interests,
    follow: payload.follow ?? [],
  });
  return decorate(res.user);
}

export async function requestPasswordReset(
  identifier: string,
): Promise<{ ok: true; devToken?: string; devCode?: string }> {
  return apiPost('/auth/password-reset/request', { identifier });
}

export async function confirmPasswordReset(token: string, password: string): Promise<{ ok: true }> {
  return apiPost('/auth/password-reset/confirm', { token, password });
}

/** Reset using the 6-digit code from the email (in-app forgot-password flow). */
export async function confirmPasswordResetCode(
  identifier: string,
  code: string,
  password: string,
): Promise<{ ok: true }> {
  return apiPost('/auth/password-reset/confirm-code', { identifier, code, password });
}

export async function requestEmailVerification(email: string): Promise<{ ok: true; devCode?: string }> {
  return apiPost('/auth/email-verify/request', { email });
}

export async function confirmEmailVerification(email: string, code: string): Promise<{ ok: true }> {
  return apiPost('/auth/email-verify/confirm', { email, code });
}

/** Request an SMS OTP for the logged-in user's phone (requires auth). */
export async function requestPhoneVerification(phone: string): Promise<{ ok: true; devCode?: string }> {
  return apiPost('/auth/phone-verify/request', { phone });
}

/** Confirm the OTP; on success the backend sets phone + phoneVerified and returns the user. */
export async function confirmPhoneVerification(phone: string, code: string): Promise<{ ok: true; user: ApiUser }> {
  const res = await apiPost<{ ok: true; user: ApiUser }>('/auth/phone-verify/confirm', { phone, code });
  return { ok: res.ok, user: decorate(res.user) };
}

export async function logoutAll(): Promise<void> {
  try {
    await apiPost('/auth/logout-all');
  } catch {
    /* ignore */
  } finally {
    setAuthToken(null);
  }
}
