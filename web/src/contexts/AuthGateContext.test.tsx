import { describe, it, expect, beforeEach, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

const auth: { user: { id: string } | null; isLoading: boolean } = { user: null, isLoading: false };
vi.mock('@/hooks/useAuth', () => ({
  useAuth: () => ({ user: auth.user, isAuthenticated: !!auth.user, isLoading: auth.isLoading }),
}));

import { AuthGateProvider, useAuthGate, requestAuthPrompt } from './AuthGateContext';
import { resetTrials, trialUsed } from '@/lib/anonTrial';

/** Renders a button whose click runs the gate, and reports what it returned. */
function Harness({ reason }: { reason?: string }) {
  const { requireAuth } = useAuthGate();
  return (
    <button onClick={() => { (window as any).__allowed = requireAuth(reason); }}>
      do it
    </button>
  );
}

const mount = (reason?: string) =>
  render(
    <MemoryRouter initialEntries={['/social']}>
      <AuthGateProvider>
        <Harness reason={reason} />
      </AuthGateProvider>
    </MemoryRouter>,
  );

const tap = () => fireEvent.click(screen.getByRole('button', { name: 'do it' }));
const allowed = () => (window as any).__allowed as boolean;

describe('the signed-out gate', () => {
  beforeEach(() => {
    auth.user = null;
    auth.isLoading = false;
    (window as any).__allowed = undefined;
    sessionStorage.clear();
  });

  it('lets a signed-in user straight through, with no prompt', () => {
    auth.user = { id: 'me' };
    mount();
    tap();
    expect(allowed()).toBe(true);
    expect(screen.queryByText('Join Lokips to continue')).toBeNull();
  });

  it('blocks a signed-out visitor and prompts instead', async () => {
    mount('like posts');
    tap();
    expect(allowed()).toBe(false);
    await waitFor(() => expect(screen.getByText('Join Lokips to continue')).toBeTruthy());
    // The reason completes "You need an account to …".
    expect(screen.getByText(/You need an account to like posts/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Log in' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Create account' })).toBeTruthy();
  });

  it('swallows the tap while auth is still hydrating, rather than prompting someone who has an account', () => {
    auth.isLoading = true; // only ever true when a token IS present
    mount();
    tap();
    expect(allowed()).toBe(false);
    expect(screen.queryByText('Join Lokips to continue')).toBeNull();
  });

  it('stashes where they were, so auth can send them back', async () => {
    mount();
    tap();
    await waitFor(() => screen.getByRole('button', { name: 'Log in' }));
    fireEvent.click(screen.getByRole('button', { name: 'Log in' }));
    // jsdom's location is "/", not the router entry — the point is that a
    // non-/auth destination is recorded at all.
    expect(sessionStorage.getItem('lokips_redirect_after_login')).toBe('/');
  });

  it('opens from outside the provider via requestAuthPrompt, for the contexts above it', async () => {
    mount();
    // Dispatched from outside React, so act() owns the resulting state update.
    act(() => requestAuthPrompt('reply'));
    await waitFor(() => expect(screen.getByText(/You need an account to reply/)).toBeTruthy());
  });

  it('closes on "Keep browsing", leaving the visitor on the feed', async () => {
    mount();
    tap();
    await waitFor(() => screen.getByText('Join Lokips to continue'));
    fireEvent.click(screen.getByRole('button', { name: 'Keep browsing' }));
    await waitFor(() => expect(screen.queryByText('Join Lokips to continue')).toBeNull());
  });
});

/** Renders a button that spends one Web Network search allowance per click. */
function TrialHarness() {
  const { requireAuthAfterTrial } = useAuthGate();
  return (
    <button
      onClick={() => {
        (window as any).__allowed = requireAuthAfterTrial('webNetworkSearch', 'keep searching');
      }}
    >
      do it
    </button>
  );
}

const mountTrial = () =>
  render(
    <MemoryRouter initialEntries={['/ai-network']}>
      <AuthGateProvider>
        <TrialHarness />
      </AuthGateProvider>
    </MemoryRouter>,
  );

describe('the one-free-use gate (Web Network)', () => {
  beforeEach(() => {
    auth.user = null;
    auth.isLoading = false;
    (window as any).__allowed = undefined;
    sessionStorage.clear();
    localStorage.clear();
    resetTrials();
  });

  it('gives a signed-out visitor one use, then prompts', async () => {
    mountTrial();

    tap();
    expect(allowed()).toBe(true);
    expect(screen.queryByText('Join Lokips to continue')).toBeNull();

    tap();
    expect(allowed()).toBe(false);
    await waitFor(() => expect(screen.getByText(/You need an account to keep searching/)).toBeTruthy());
  });

  it('never spends an allowance for a signed-in user', () => {
    auth.user = { id: 'me' };
    mountTrial();
    tap();
    tap();
    tap();
    expect(allowed()).toBe(true);
    // Nothing was recorded, so a later sign-out still has its free look.
    expect(trialUsed('webNetworkSearch')).toBe(0);
  });

  it('swallows the tap while auth hydrates, without burning the allowance', () => {
    auth.isLoading = true;
    mountTrial();
    tap();
    expect(allowed()).toBe(false);
    expect(screen.queryByText('Join Lokips to continue')).toBeNull();
    expect(trialUsed('webNetworkSearch')).toBe(0);
  });
});
