import { describe, it, expect, vi } from 'vitest';

// Mock the auth API so /auth/me is a spy; keep all other exports real.
vi.mock('@/lib/api/auth', async (orig) => {
  const actual = await orig<typeof import('@/lib/api/auth')>();
  return { ...actual, fetchMe: vi.fn() };
});

import { fetchMe } from '@/lib/api/auth';
import { refreshAuthUser } from '@/hooks/useAuth';
import { setAuthToken } from '@/lib/apiClient';

const FAKE_USER: Record<string, unknown> = {
  id: 'u1', name: 'A', username: 'a', email: 'a@x.com', type: 'individual',
  avatar: null, banner: null, bio: '', isVerified: false, isPrivate: false, isOnboarded: true,
  allowMessages: true, emailVerified: true, phone: null, phoneVerified: false, joinedDate: '2024',
  createdAt: 0, followers: 0, following: 0, interests: [], followingList: [], subscriptionTier: 'free',
  subscriptionStartedAt: null, openToWork: false, isHiring: false, tagline: null, industry: null,
  companySize: null, country: null, city: null, description: null, currentRole: null,
  professionalCompany: null, companyLink: null, website: null, location: null,
};

describe('useAuth hydrate dedupe', () => {
  it('coalesces concurrent /auth/me refreshes into a single request', async () => {
    setAuthToken('tok');
    vi.mocked(fetchMe).mockResolvedValue(FAKE_USER as never);
    // Three components hydrating at once must produce exactly ONE network call.
    await Promise.all([refreshAuthUser(), refreshAuthUser(), refreshAuthUser()]);
    expect(vi.mocked(fetchMe)).toHaveBeenCalledTimes(1);
  });
});
