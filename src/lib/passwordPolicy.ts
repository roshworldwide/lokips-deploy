/**
 * Client-side mirror of the server password policy in
 * `backend/src/routes/auth.routes.ts` (`assertPasswordPolicy`).
 *
 * Added for the security audit of 2026-08-24, checklist item 1.4 — the rule
 * used to be "at least 8 characters" on both sides, which accepted "password".
 * The server is still the authority; this exists so a user learns the rule
 * while typing instead of after a round trip.
 *
 * Keep the two lists in sync when either changes.
 */

const WORST_PASSWORDS = new Set([
  'password', 'password1', 'password123', '12345678', '123456789', '1234567890',
  'qwerty123', 'qwertyui', 'iloveyou', 'admin123', 'welcome1', 'welcome123',
  'letmein1', 'abc12345', 'football', 'baseball', 'sunshine', 'princess',
  'trustno1', 'passw0rd', 'lokips123', 'monkey123', '11111111', '00000000',
]);

/** Shown under password fields so the requirement is stated up front. */
export const PASSWORD_HINT = 'At least 8 characters, including a letter and a number or symbol.';

/** Returns an error message, or `null` when the password is acceptable. */
export function validatePassword(password: string): string | null {
  if (password.length < 8) return 'Password must be at least 8 characters.';
  if (!/[A-Za-z]/.test(password)) return 'Password must contain at least one letter.';
  if (!/[0-9]/.test(password) && !/[^A-Za-z0-9]/.test(password)) {
    return 'Password must contain a number or a symbol.';
  }
  if (WORST_PASSWORDS.has(password.toLowerCase())) {
    return 'That password is too common — pick something less guessable.';
  }
  return null;
}
