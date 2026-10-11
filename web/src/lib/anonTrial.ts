/**
 * One-free-use allowances for signed-out visitors.
 *
 * Web Network is browsable without an account, but it is not free to run: a
 * search costs a tools query plus an AI insight. So a visitor gets a taste —
 * ONE search, and ONE tool opened from the results — and the second attempt
 * raises the sign-in prompt instead.
 *
 * **This is a conversion nudge, not access control.** It lives in
 * `localStorage`, so clearing site data or opening a private window resets it,
 * and the backend serves `GET /tools` and `GET /tools/:id` to anonymous
 * callers regardless (`optionalUser` — see `context/monorepo.md`). Anything
 * that genuinely must not reach a stranger has to be enforced server-side;
 * don't add a secret here and assume this hides it.
 *
 * Signed-in users never touch these counters: `requireAuthAfterTrial` in
 * `contexts/AuthGateContext.tsx` returns early for them.
 */

/** The allowances. One each, deliberately — see the module comment. */
const LIMITS = {
  /** Running a query on Web Network. */
  webNetworkSearch: 1,
  /** Opening a tool card from the Web Network search results. */
  toolOpen: 1,
} as const;

export type AnonTrialKey = keyof typeof LIMITS;

const storageKey = (key: AnonTrialKey) => `lokips_anon_trial_${key}`;

/**
 * How many times this browser has used `key`.
 *
 * Returns 0 when storage is unavailable (private browsing, blocked cookies)
 * rather than throwing — the same tolerance `getAuthToken()` applies. The
 * failure mode is a visitor who keeps their free use, which is the right way
 * round for a growth gate.
 */
export function trialUsed(key: AnonTrialKey): number {
  try {
    const raw = localStorage.getItem(storageKey(key));
    const n = raw === null ? 0 : Number.parseInt(raw, 10);
    return Number.isFinite(n) && n > 0 ? n : 0;
  } catch {
    return 0;
  }
}

/** True when the free use for `key` is spent. */
export function trialExhausted(key: AnonTrialKey): boolean {
  return trialUsed(key) >= LIMITS[key];
}

/** How many uses remain (never negative). */
export function trialRemaining(key: AnonTrialKey): number {
  return Math.max(0, LIMITS[key] - trialUsed(key));
}

/**
 * Spend one use of `key`.
 *
 * Returns `true` if the caller may proceed (and records the use), `false` if
 * the allowance was already spent. Call this only for anonymous visitors —
 * `requireAuthAfterTrial` handles that check.
 */
export function consumeTrial(key: AnonTrialKey): boolean {
  if (trialExhausted(key)) return false;
  const next = trialUsed(key) + 1;
  try {
    localStorage.setItem(storageKey(key), String(next));
  } catch {
    // Storage is unavailable, so the count can't persist. Allow the use: a
    // visitor who can't be tracked gets the benefit of the doubt.
  }
  return true;
}

/** Wipe every counter. Exposed for tests and for a deliberate "start over". */
export function resetTrials(): void {
  (Object.keys(LIMITS) as AnonTrialKey[]).forEach((key) => {
    try {
      localStorage.removeItem(storageKey(key));
    } catch {
      /* nothing to do */
    }
  });
}
