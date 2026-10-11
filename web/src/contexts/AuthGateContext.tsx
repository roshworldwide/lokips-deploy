import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { AuthPromptDialog } from '@/components/AuthPromptDialog';
import { consumeTrial, type AnonTrialKey } from '@/lib/anonTrial';

/**
 * The signed-out browsing gate.
 *
 * Anyone can read the Social feed: `PUBLIC_PATHS` in `App.tsx` keeps the route
 * open, and the backend already serves it anonymously — `GET /feed`,
 * `/feed/new` and `/feed/trending` run on `optionalUser`, not `requireUser`
 * (`backend/src/auth/middleware.ts`). Everything else needs an account.
 *
 * There are two ways a visitor reaches for something gated, and they need
 * different answers:
 *
 *   1. Navigating to a gated ROUTE — `ProtectedRoute` redirects to `/auth`.
 *   2. Tapping a gated ACTION inside the feed (like, reply, compose, open a
 *      post, a nav item) — there is no navigation to intercept, so the action
 *      has to ask for itself. That is what this context is for.
 *
 * Use `requireAuth` as a guard clause, never as a wrapper:
 *
 *     if (!requireAuth('like posts')) return;
 *
 * The reason completes the sentence "You need an account to …", so pass a verb
 * phrase. Omit it and the dialog falls back to generic copy.
 */

/** Window event that opens the prompt. Detail carries the optional reason. */
const AUTH_REQUIRED_EVENT = 'lokips-auth-required';

/**
 * Open the sign-in prompt from outside the provider's subtree.
 *
 * `AuthGateProvider` has to live inside `BrowserRouter` (its dialog navigates
 * to `/auth`), which puts it BELOW the context stack in `App.tsx` — so
 * `UniversalPostActionsContext` and friends cannot call `useAuthGate`. A window
 * event crosses that boundary, the same way `lokips-unauthorized` and
 * `lokips-maintenance` already do.
 *
 * Prefer `useAuthGate().requireAuth` in components; this is for the contexts
 * and plain modules that sit above the provider.
 */
export function requestAuthPrompt(reason?: string): void {
  window.dispatchEvent(new CustomEvent(AUTH_REQUIRED_EVENT, { detail: { reason } }));
}

interface AuthGateValue {
  /** True when there is a live session. */
  isAuthenticated: boolean;
  /**
   * Gate an action. Returns `true` if the caller may proceed; returns `false`
   * and opens the sign-in prompt if not.
   */
  requireAuth: (reason?: string) => boolean;
  /**
   * Gate an action that a signed-out visitor may do a fixed number of times
   * before signing in — currently one Web Network search and one tool opened
   * from the results (`lib/anonTrial.ts`).
   *
   * Signed in: always `true`, and no allowance is spent. Signed out: spends one
   * use and returns `true`, or returns `false` and prompts once spent.
   *
   * Because it has a side effect, call it exactly once per attempt and at the
   * moment of the attempt — not in a render path or a `useMemo`.
   */
  requireAuthAfterTrial: (key: AnonTrialKey, reason?: string) => boolean;
  /** Open the prompt unconditionally (for an explicit "Log in" button). */
  promptAuth: (reason?: string) => void;
}

const AuthGateContext = createContext<AuthGateValue | null>(null);

export function AuthGateProvider({ children }: { children: React.ReactNode }) {
  const { user, isLoading } = useAuth();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState<string | null>(null);

  const promptAuth = useCallback((why?: string) => {
    setReason(why ?? null);
    setOpen(true);
  }, []);

  // Listen for prompts raised by code above this provider (see requestAuthPrompt).
  useEffect(() => {
    const onRequired = (e: Event) => {
      const why = (e as CustomEvent<{ reason?: string }>).detail?.reason;
      promptAuth(why);
    };
    window.addEventListener(AUTH_REQUIRED_EVENT, onRequired);
    return () => window.removeEventListener(AUTH_REQUIRED_EVENT, onRequired);
  }, [promptAuth]);

  const requireAuth = useCallback(
    (why?: string): boolean => {
      if (user) return true;
      // Still hydrating /auth/me. `isLoading` is only ever true when a token
      // IS present, so this visitor is almost certainly signed in — swallowing
      // the tap for a moment beats prompting someone who has an account.
      if (isLoading) return false;
      promptAuth(why);
      return false;
    },
    [user, isLoading, promptAuth],
  );

  const requireAuthAfterTrial = useCallback(
    (key: AnonTrialKey, why?: string): boolean => {
      if (user) return true;
      if (isLoading) return false; // same reasoning as requireAuth
      if (consumeTrial(key)) return true;
      promptAuth(why);
      return false;
    },
    [user, isLoading, promptAuth],
  );

  const value = useMemo<AuthGateValue>(
    () => ({ isAuthenticated: !!user, requireAuth, requireAuthAfterTrial, promptAuth }),
    [user, requireAuth, requireAuthAfterTrial, promptAuth],
  );

  return (
    <AuthGateContext.Provider value={value}>
      {children}
      <AuthPromptDialog open={open} reason={reason} onOpenChange={setOpen} />
    </AuthGateContext.Provider>
  );
}

export function useAuthGate(): AuthGateValue {
  const ctx = useContext(AuthGateContext);
  if (!ctx) throw new Error('useAuthGate must be used inside <AuthGateProvider>');
  return ctx;
}
