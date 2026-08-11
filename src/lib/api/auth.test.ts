import { describe, it, expect, vi, beforeEach } from 'vitest';

// Mock the transport + the token store so we can assert exactly when (and
// whether) a JWT gets installed. NB: the real setAuthToken is a no-op under the
// test runner's localStorage shim, so it has to be a spy.
vi.mock('@/lib/apiClient', async (orig) => {
  const actual = await orig<typeof import('@/lib/apiClient')>();
  return { ...actual, apiPost: vi.fn(), apiGet: vi.fn(), setAuthToken: vi.fn() };
});

import { apiPost, setAuthToken } from '@/lib/apiClient';
import { signup, confirmEmailVerification } from '@/lib/api/auth';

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
