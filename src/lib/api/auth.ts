import { track } from '@/lib/analytics/analytics';
import { analyticsReason } from '@/lib/analytics/reason';
import { apiGet, apiPost, setAuthToken } from '../apiClient';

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
  address?: string | null;
  description: string | null;
  currentRole: string | null;
  professionalCompany: string | null;
  companyLink: string | null;
  website: string | null;
  location: string | null;
  cvPublished: boolean;
  subscriptionTier: 'free' | 'portfolio' | 'bureaucrat';
  subscriptionStartedAt: number | null;
  isPrivate: boolean;
  whoCanMessage?: "everyone" | "following" | "followers";
  followers: number;
  following: number;
  interests: string[];
  followingList: string[];
}

export interface AuthResponse {
  token: string;
  user: ApiUser;
}

export interface SignupPendingResponse {
  pending: true;
  email: string;
  expiresAt: number;
  devCode?: string;
}

export interface EmailVerifyConfirmResponse {
  ok: true;
  token?: string;
  user?: ApiUser;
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
  identifier: string;
  password: string;
}

function decorate(u: ApiUser): ApiUser {
  return { isPrivate: false, ...u } as ApiUser;
}

export async function signup(payload: SignupPayload): Promise<SignupPendingResponse> {
  const res = await apiPost<SignupPendingResponse>('/auth/signup', payload);
  track('otp_sent', { channel: 'email' });
  return res;
}

export async function login(payload: LoginPayload): Promise<AuthResponse> {
  let res: AuthResponse;
  try {
    res = await apiPost<AuthResponse>('/auth/login', payload);
  } catch (err) {
    track('login_failed', { method: 'email', reason: analyticsReason(err) });
    throw err;
  }
  setAuthToken(res.token);
  track('login_succeeded', { method: 'email' });
  return { token: res.token, user: decorate(res.user) };
}

export async function logout(): Promise<void> {
  try {
    await apiPost('/auth/logout');
  } catch {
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
  track('onboarding_interests_saved', {
    topics: payload.interests ?? [],
    count: (payload.interests ?? []).length,
  });
  track('onboarding_follows_saved', { count: (payload.follow ?? []).length });
  const res = await apiPost<{ user: ApiUser }>('/auth/onboarding', {
    interests: payload.interests,
    follow: payload.follow ?? [],
  });
  return decorate(res.user);
}

export async function requestPasswordReset(
  identifier: string,
): Promise<{ ok: true; devToken?: string; devCode?: string }> {
  const channel = identifier.includes('@') ? 'email' : 'phone';
  track('password_reset_requested', { channel });
  track('otp_sent', { channel });
  return apiPost('/auth/password-reset/request', { identifier });
}

export async function confirmPasswordReset(token: string, password: string): Promise<{ ok: true }> {
  const res = await apiPost<{ ok: true }>('/auth/password-reset/confirm', { token, password });
  track('password_reset_completed');
  return res;
}

export async function confirmPasswordResetCode(
  identifier: string,
  code: string,
  password: string,
): Promise<{ ok: true }> {
  return apiPost('/auth/password-reset/confirm-code', { identifier, code, password });
}

export async function requestEmailVerification(email: string): Promise<{ ok: true; devCode?: string }> {
  track('otp_sent', { channel: 'email' });
  return apiPost('/auth/email-verify/request', { email });
}

export async function confirmEmailVerification(
  email: string,
  code: string,
): Promise<EmailVerifyConfirmResponse> {
  let res: EmailVerifyConfirmResponse;
  try {
    res = await apiPost<EmailVerifyConfirmResponse>('/auth/email-verify/confirm', {
      email,
      code,
    });
  } catch (err) {
    track('otp_failed', { channel: 'email', reason: analyticsReason(err) });
    throw err;
  }
  track('otp_verified', { channel: 'email' });
  if (res.token) {
    setAuthToken(res.token);
    track('signup_completed', { method: 'email' });
  }
  return res.user ? { ...res, user: decorate(res.user) } : res;
}

export async function requestPhoneVerification(phone: string): Promise<{ ok: true; devCode?: string }> {
  return apiPost('/auth/phone-verify/request', { phone });
}

export async function confirmPhoneVerification(phone: string, code: string): Promise<{ ok: true; user: ApiUser }> {
  const res = await apiPost<{ ok: true; user: ApiUser }>('/auth/phone-verify/confirm', { phone, code });
  return { ok: res.ok, user: decorate(res.user) };
}

export async function logoutAll(): Promise<void> {
  try {
    await apiPost('/auth/logout-all');
  } catch {
  } finally {
    setAuthToken(null);
  }
}

export async function checkIdentifierExists(identifier: string): Promise<{ exists: boolean; userId: string | null }> {
  return apiGet<{ exists: boolean; userId: string | null }>(
    `/auth/exists?identifier=${encodeURIComponent(identifier)}`,
  );
}
