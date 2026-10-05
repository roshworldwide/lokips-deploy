import { describe, it, expect, vi, beforeEach } from 'vitest';

// Mock the transport + the token store so we can assert exactly when (and
// whether) a JWT gets installed. NB: the real setAuthToken is a no-op under the
// test runner's localStorage shim, so it has to be a spy.
vi.mock('@/lib/apiClient', async (orig) => {
  const actual = await orig<typeof import('@/lib/apiClient')>();
  return { ...actual, apiPost: vi.fn(), apiGet: vi.fn(), setAuthToken: vi.fn() };
});

import { ApiError, apiGet, apiPost, setAuthToken } from '@/lib/apiClient';
import { signup, confirmEmailVerification, checkUsernameAvailable } from '@/lib/api/auth';

const FAKE_USER: Record<string, unknown> = {
  id: 'u1', name: 'A', username: 'a', email: 'a@b.com', type: 'individual',
  avatar: null, banner: null, bio: '', isVerified: false, isOnboarded: false,
  allowMessages: true, emailVerified: true, phone: null, phoneVerified: false,
  joinedDate: '2026', createdAt: 0, followers: 0, following: 0, interests: [],
  followingList: [], subscriptionTier: 'free', subscriptionStartedAt: null,
};

describe('signup is pending-only — no account until the code is confirmed', () => {
  beforeEach(() => {
    vi.mocked(apiPost).mockReset();
    vi.mocked(setAuthToken).mockClear();
  });

  it('signup returns the pending payload and installs NO token', async () => {
    vi.mocked(apiPost).mockResolvedValue({
      pending: true, email: 'a@b.com', expiresAt: 1784900000000, devCode: '123456',
    } as never);

    const res = await signup({ name: 'A', username: 'a', email: 'a@b.com', password: 'pw12345678' });

    expect(res).toMatchObject({ pending: true, email: 'a@b.com', devCode: '123456' });
    expect(setAuthToken).not.toHaveBeenCalled();
  });

  it('email-verify/confirm installs the session when it creates the account', async () => {
    vi.mocked(apiPost).mockResolvedValue({ ok: true, token: 'jwt-1', user: FAKE_USER } as never);

    const res = await confirmEmailVerification('a@b.com', '123456');

    expect(setAuthToken).toHaveBeenCalledWith('jwt-1');
    expect(res.user?.id).toBe('u1');
    // decorate() fills the frontend-only default.
    expect(res.user?.isPrivate).toBe(false);
  });

  it('email-verify/confirm on an existing user returns { ok } and touches no token', async () => {
    vi.mocked(apiPost).mockResolvedValue({ ok: true } as never);

    const res = await confirmEmailVerification('a@b.com', '123456');

    expect(res).toEqual({ ok: true });
    expect(setAuthToken).not.toHaveBeenCalled();
  });
});

describe('username availability (A1, P-l)', () => {
  beforeEach(() => vi.mocked(apiGet).mockReset());

  it('asks the exact endpoint (registered accounts only) and passes its answer on', async () => {
    vi.mocked(apiGet).mockResolvedValueOnce({ available: false, reason: 'taken' } as never);
    expect(await checkUsernameAvailable('Asha_1')).toEqual({ available: false, reason: 'taken' });
    expect(apiGet).toHaveBeenCalledWith('/auth/username-available?username=Asha_1');

    vi.mocked(apiGet).mockResolvedValueOnce({ available: true, reason: null } as never);
    expect(await checkUsernameAvailable('newname')).toEqual({ available: true, reason: null });

    vi.mocked(apiGet).mockResolvedValueOnce({ available: false, reason: 'invalid' } as never);
    expect(await checkUsernameAvailable('9lives')).toEqual({ available: false, reason: 'invalid' });
  });

  it('falls back to an exact match over the user search on a server without the endpoint (404)', async () => {
    vi.mocked(apiGet)
      .mockRejectedValueOnce(new ApiError(404, 'Not Found', 'Route not found'))
      .mockResolvedValueOnce({ users: [{ username: 'ashaa' }, { username: 'ASHA' }] } as never);
    expect(await checkUsernameAvailable('asha')).toEqual({ available: false, reason: 'taken' });
    expect(vi.mocked(apiGet).mock.calls[1][0]).toBe('/users/search?q=asha&limit=20');

    vi.mocked(apiGet)
      .mockRejectedValueOnce(new ApiError(404, 'Not Found', 'Route not found'))
      .mockResolvedValueOnce({ users: [{ username: 'ashaa' }] } as never);
    expect(await checkUsernameAvailable('asha')).toEqual({ available: true, reason: null });
  });

  it('never claims "available" when the check itself fails', async () => {
    vi.mocked(apiGet).mockRejectedValueOnce(new ApiError(0, 'NetworkError', 'offline'));
    await expect(checkUsernameAvailable('asha')).rejects.toBeInstanceOf(ApiError);
    vi.mocked(apiGet).mockRejectedValueOnce(new ApiError(429, 'Too Many Requests', 'slow down'));
    await expect(checkUsernameAvailable('asha')).rejects.toBeInstanceOf(ApiError);
  });
});
