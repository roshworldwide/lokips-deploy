import { useEffect, useState } from 'react';
import { checkIdentifierExists } from '@/lib/api/auth';
import { useDebounce } from '@/hooks/useDebounce';

export type AvailabilityStatus = 'idle' | 'checking' | 'available' | 'taken' | 'invalid';

export const USERNAME_REGEX = /^[a-z][a-z0-9_]{2,19}$/;
export const USERNAME_RULE_HINT =
  'Must be 3–20 characters, start with a letter, and use only lowercase letters, numbers, and underscores.';

interface Options {
  enabled?: boolean;
  validate?: (value: string) => boolean;
  delay?: number;
}

export function useIdentifierAvailability(
  value: string,
  { enabled = true, validate, delay = 400 }: Options = {},
): AvailabilityStatus {
  const [status, setStatus] = useState<AvailabilityStatus>('idle');
  const trimmed = value.trim();
  const debounced = useDebounce(trimmed, delay);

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
