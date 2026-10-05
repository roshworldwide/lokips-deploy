import { ApiError, apiGet, apiPost, setAuthToken } from '../apiClient';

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
  address?: string | null;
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

/**
 * POST /auth/signup no longer creates the account.
 *
 * It reserves the name/username/email for 24 h and emails a 6-digit code.
 * The row only lands in the database once POST /auth/email-verify/confirm
 * succeeds — that's where the client receives its token + user. So there is
 * deliberately NO token and NO user here, and abandoning signup at the OTP
 * step no longer burns the username.
 *
 * `devCode` is only present when the server is not running in production.
 */
export interface SignupPendingResponse {
  pending: true;
  email: string;
  /** Epoch ms at which the pending reservation (and its code) expires. */
  expiresAt: number;
  devCode?: string;
}

/**
 * Two shapes come back from /auth/email-verify/confirm:
 *   - confirming a PENDING SIGNUP  → `{ ok, token, user }` (the account is created here)
 *   - an existing user re-verifying → `{ ok }`
 * so token/user are optional.
 */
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
  /** Email OR username — backend accepts either. */
  identifier: string;
  password: string;
}

function decorate(u: ApiUser): ApiUser {
  // Server doesn't yet send isPrivate; fill the default so UI gates work.
  return { isPrivate: false, ...u } as ApiUser;
}

/**
 * Start a signup. Returns the pending reservation — NOT a session.
 * The verification email is sent by this call, so callers must not also hit
 * /auth/email-verify/request on mount (that would send a second code).
 * Re-calling with the same email replaces the caller's own reservation, so
 * "go back and pick a different username" works.
 */
export async function signup(payload: SignupPayload): Promise<SignupPendingResponse> {
  return apiPost<SignupPendingResponse>('/auth/signup', payload);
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

/**
 * Confirm the emailed OTP.
 *
 * When this confirms a PENDING SIGNUP the backend creates the account and
 * hands back `{ token, user }` — this is where a brand-new user's session
 * begins, so we install the JWT here exactly like `login()` does. Callers
 * still need to publish the user into the auth hook: see `establishSession`
 * in @/hooks/useAuth (kept there to avoid a circular import).
 */
export async function confirmEmailVerification(
  email: string,
  code: string,
): Promise<EmailVerifyConfirmResponse> {
  const res = await apiPost<EmailVerifyConfirmResponse>('/auth/email-verify/confirm', {
    email,
    code,
  });
  if (res.token) setAuthToken(res.token);
  return res.user ? { ...res, user: decorate(res.user) } : res;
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

/**
 * Does this email/username belong to a registered account? Used by the
 * add-account flow to validate the identifier BEFORE asking for a password.
 * `userId` lets the caller check its own device's signed-in accounts.
 */
export async function checkIdentifierExists(identifier: string): Promise<{ exists: boolean; userId: string | null }> {
  return apiGet<{ exists: boolean; userId: string | null }>(
    `/auth/exists?identifier=${encodeURIComponent(identifier)}`,
  );
}

/** The signup username rule — the backend's `usernameRegex` (auth.routes.ts). */
export const USERNAME_PATTERN = /^[a-z][a-z0-9_]{2,19}$/;

export interface UsernameAvailability {
  available: boolean;
  /** Why not: someone has it, or the server rejects its format. */
  reason: 'taken' | 'invalid' | null;
}

/**
 * Is this username free for a new account? `GET /auth/username-available` is
 * an exact, case-insensitive match against REGISTERED accounts: a signup that
 * hasn't verified its email holds no name (A1), so two people may both see a
 * name as free — the first to verify gets it and the other is sent back to the
 * username step by the confirm's 409.
 *
 * On a server that predates the endpoint (404) this falls back to an exact
 * match over the user search. Any other failure THROWS: the caller must say
 * the name couldn't be checked — never that it's available (P-l).
 */
export async function checkUsernameAvailable(username: string): Promise<UsernameAvailability> {
  try {
    const r = await apiGet<{ available: boolean; reason?: 'taken' | 'invalid' | null }>(
      `/auth/username-available?username=${encodeURIComponent(username)}`,
    );
    const available = !!r.available;
    return { available, reason: available ? null : (r.reason ?? 'taken') };
  } catch (err) {
    if (!(err instanceof ApiError) || err.status !== 404) throw err;
  }
  const params = new URLSearchParams({ q: username, limit: '20' });
  const r = await apiGet<{ users: { username: string }[] }>(`/users/search?${params}`);
  const taken = (r.users ?? []).some((u) => u.username.toLowerCase() === username.toLowerCase());
  return { available: !taken, reason: taken ? 'taken' : null };
}
