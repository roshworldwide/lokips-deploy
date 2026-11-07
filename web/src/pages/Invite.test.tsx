import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { ApiError, apiGet } from '@/lib/apiClient';
import Invite, { platformOf } from './Invite';

vi.mock('@/lib/apiClient', async (orig) => {
  const actual = await orig<typeof import('@/lib/apiClient')>();
  return { ...actual, apiGet: vi.fn() };
});

const open = () =>
  render(
    <MemoryRouter initialEntries={['/invite/K7M2QXPA']}>
      <Routes>
        <Route path="/invite/:code" element={<Invite />} />
      </Routes>
    </MemoryRouter>,
  );

describe('Invite', () => {
  beforeEach(() => {
    vi.mocked(apiGet).mockReset();
  });

  it('names the inviter and offers the code and sign-up', async () => {
    vi.mocked(apiGet).mockResolvedValue({
      inviter: { firstName: 'Gocha', name: 'Gocha Sharma', handle: 'gocha', avatarUrl: null },
    });
    open();
    expect(await screen.findByRole('heading', { name: 'Join Gocha on Lokips' })).toBeTruthy();
    expect(vi.mocked(apiGet).mock.calls[0][0]).toBe('/invites/K7M2QXPA');
    expect(screen.getByText('K7M2QXPA')).toBeTruthy();
    const web = screen.getByRole('link', { name: 'Sign up on the web' }) as HTMLAnchorElement;
    expect(web.getAttribute('href')).toBe('/auth?action=signup&invite=K7M2QXPA');
    const play = screen.getByRole('link', { name: 'Get it on Google Play' }) as HTMLAnchorElement;
    expect(play.getAttribute('href')).toContain('&referrer=invite%3DK7M2QXPA');
  });

  it('says so when the code is wrong', async () => {
    vi.mocked(apiGet).mockRejectedValue(new ApiError(404, 'NotFound', 'invite code not found'));
    open();
    expect(await screen.findByRole('heading', { name: "This invite link isn't valid." })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Go to Lokips' })).toBeTruthy();
  });

  it('still works when the name cannot be fetched', async () => {
    vi.mocked(apiGet).mockRejectedValue(new Error('offline'));
    open();
    expect(await screen.findByRole('heading', { name: 'Join me on Lokips' })).toBeTruthy();
    expect(screen.getByText('K7M2QXPA')).toBeTruthy();
  });

  it('knows the phone', () => {
    expect(platformOf('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)')).toBe('ios');
    expect(platformOf('Mozilla/5.0 (Linux; Android 14; Pixel 8)')).toBe('android');
    expect(platformOf('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)')).toBe('other');
  });
});
