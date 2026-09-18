import { defineConfig } from 'vitest/config';

const TEST_DB =
  process.env.TEST_DATABASE_URL ||
  process.env.DATABASE_URL ||
  'postgresql://postgres@localhost:5432/lokips_test';

export default defineConfig({
  test: {
    env: {
      NODE_ENV: 'test',
      JWT_SECRET: 'test-jwt-secret-at-least-32-characters-long-xx',
      BANKING_ENC_KEY: 'test-banking-key-at-least-32-characters-xx',
      CORS_ORIGIN: 'https://lokips.com',
      DATABASE_URL: TEST_DB,
      PGSSL: 'false',
    },
    include: ['test/**/*.test.ts'],
    poolOptions: { forks: { singleFork: true } },
  },
});
