import { useEffect, useState } from 'react';
import { checkIdentifierExists } from '@/lib/api/auth';
import { useDebounce } from '@/hooks/useDebounce';

/**
 * Live "is this username/email free?" state for a sign-up field.
 *
 * `idle` covers "nothing typed yet", `invalid` a value the backend would refuse
 * outright, and the rest mirror GET /auth/exists. Same vocabulary the
 * individual signup uses, so the hint copy can read the same everywhere.
 */
export type AvailabilityStatus = 'idle' | 'checking' | 'available' | 'taken' | 'invalid';

/** The username rule enforced by the backend (`usernameRegex` in auth.routes.ts). */
export const USERNAME_REGEX = /^[a-z][a-z0-9_]{2,19}$/;
export const USERNAME_RULE_HINT =
  'Must be 3–20 characters, start with a letter, and use only lowercase letters, numbers, and underscores.';

interface Options {
  /** Skip the network call entirely (e.g. the field lives on a later step). */
  enabled?: boolean;
  /** Return false for a value the server would reject — reported as `invalid`. */
  validate?: (value: string) => boolean;
  /** Debounce window before hitting the API. */
  delay?: number;
}

/**
 * Checks an identifier for availability as the user types, so a taken company
 * user ID is caught on the step that owns the field instead of four steps
 * later when signup finally fails.
 *
 * A network hiccup resolves to `available` on purpose: the real signup call is
 * still authoritative, and stranding someone on an unreachable check would be
 * worse than letting them continue.
 */
export function useIdentifierAvailability(
  value: string,
  { enabled = true, validate, delay = 400 }: Options = {},
): AvailabilityStatus {
  const [status, setStatus] = useState<AvailabilityStatus>('idle');
  const trimmed = value.trim();
  const debounced = useDebounce(trimmed, delay);

  // Flip to `checking` the moment the value changes so the hint never shows a
  // stale "available" for text that hasn't been checked yet.
  useEffect(() => {
    if (!enabled || !trimmed) {
      setStatus('idle');
      return;
    }
    setStatus(validate && !validate(trimmed) ? 'invalid' : 'checking');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trimmed, enabled]);

  useEffect(() => {
    if (!enabled || !debounced) return;
    if (validate && !validate(debounced)) return;
    let cancelled = false;
    checkIdentifierExists(debounced)
      .then(({ exists }) => {
        if (!cancelled) setStatus(exists ? 'taken' : 'available');
      })
      .catch(() => {
        if (!cancelled) setStatus('available');
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debounced, enabled]);

  return status;
}
