import { defineConfig } from 'vitest/config';

// dev/seed load .env via `tsx --env-file=.env`; vitest has no such flag, so load
// it here — otherwise DATABASE_URL below falls back to a passwordless localhost
// URL and Postgres's SCRAM auth fails with "client password must be a string".
try {
  process.loadEnvFile('.env');
} catch {
  /* no .env (e.g. CI sets DATABASE_URL directly) */
}

// Tests run against a REAL Postgres (matches production/Supabase). Point at a
// throwaway local database — override with TEST_DATABASE_URL / DATABASE_URL.
// Every test file resets the schema in beforeAll (makeApp → resetSchema), so a
// single dedicated database is wiped clean per file.
const TEST_DB =
  process.env.TEST_DATABASE_URL ||
  process.env.DATABASE_URL ||
  'postgresql://postgres@localhost:5432/lokips_test';

export default defineConfig({
  test: {
    // Set before any module (incl. env.ts) is imported, so config validation passes.
    env: {
      NODE_ENV: 'test',
      JWT_SECRET: 'test-jwt-secret-at-least-32-characters-long-xx',
      BANKING_ENC_KEY: 'test-banking-key-at-least-32-characters-xx',
      CORS_ORIGIN: 'https://lokips.com',
      DATABASE_URL: TEST_DB,
      PGSSL: 'false',
      // Work is hidden in production; the legacy job/credit tests still cover the
      // code that stays behind the flag.
      WORK_ENABLED: 'true',
      // Opinions is off in production (2026-10-22); its tests still cover the data it keeps.
      OPINIONS_ENABLED: 'true',
      // On by default anyway; explicit so a local .env can't switch test/drops.test.ts off.
      DROPS_ENABLED: 'true',
      // Same for Refer & User Fest (test/refer.test.ts).
      REFER_ENABLED: 'true',
      // Search admin panel (test/hero-cards.test.ts): one 64-char token.
      ADMIN_TOKENS: `${'a'.repeat(64)}:admin@lokips.com,short:ignored@lokips.com`,
      ADMIN_ALLOWED_ORIGINS: 'https://admin.lokips.com',
      // Blank even if .env has one: the categorizer test must not call xAI.
      GROK_API_KEY: '',
    },
    include: ['test/**/*.test.ts'],
    // Almost every case signs a user up, and bcrypt costs ~0.7s per hash — a
    // handful of logins in one case is comfortably past vitest's 5s default,
    // and the whole suite runs sequentially against one database.
    testTimeout: 30_000,
    hookTimeout: 30_000,
    // One fork, files sequential: each file resets the shared test DB in beforeAll,
    // so files must not run concurrently against it.
    poolOptions: { forks: { singleFork: true } },
  },
});
