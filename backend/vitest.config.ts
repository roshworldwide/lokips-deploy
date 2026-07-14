import { defineConfig } from 'vitest/config';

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
    },
    include: ['test/**/*.test.ts'],
    // One fork, files sequential: each file resets the shared test DB in beforeAll,
    // so files must not run concurrently against it.
    poolOptions: { forks: { singleFork: true } },
  },
});
