/**
 * Compatibility shim left over from the Fastify era.
 *
 * The frontend now talks to Supabase directly via @/lib/supabaseClient. This
 * file only exists to satisfy a handful of imports (ApiError, apiErrorMessage,
 * clearAuthState) that other files use for typed error narrowing. Remove it
 * once those callers are migrated to plain Errors / Supabase's PostgrestError.
 */

import { supabase } from '@/lib/supabaseClient';

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details?: unknown;
  readonly requestId?: string;

  constructor(
    status: number,
    code: string,
    message: string,
    details?: unknown,
    requestId?: string,
  ) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
    this.requestId = requestId;
  }
}

/** Best-effort error → string converter that accepts any error shape. */
export function apiErrorMessage(err: unknown): string {
  if (err instanceof ApiError) return err.message;
  if (err instanceof Error) return err.message;
  if (typeof err === 'string') return err;
  if (err && typeof err === 'object' && 'message' in err) {
    const m = (err as { message?: unknown }).message;
    if (typeof m === 'string') return m;
  }
  return 'Unknown error';
}

/** Clears the cached profile + signs out of Supabase. */
export function clearAuthState(): void {
  try {
    localStorage.removeItem('lokips_current_user');
  } catch {
    /* ignore */
  }
  void supabase.auth.signOut();
}
