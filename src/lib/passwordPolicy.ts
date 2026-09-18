const WORST_PASSWORDS = new Set([
  'password', 'password1', 'password123', '12345678', '123456789', '1234567890',
  'qwerty123', 'qwertyui', 'iloveyou', 'admin123', 'welcome1', 'welcome123',
  'letmein1', 'abc12345', 'football', 'baseball', 'sunshine', 'princess',
  'trustno1', 'passw0rd', 'lokips123', 'monkey123', '11111111', '00000000',
]);

export const PASSWORD_HINT = 'At least 8 characters, including a letter and a number or symbol.';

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
