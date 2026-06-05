import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    // Set before any module (incl. env.ts) is imported, so config validation passes.
    env: {
      NODE_ENV: 'test',
      JWT_SECRET: 'test-jwt-secret-at-least-32-characters-long-xx',
      BANKING_ENC_KEY: 'test-banking-key-at-least-32-characters-xx',
      CORS_ORIGIN: 'https://lokips.com',
    },
    include: ['test/**/*.test.ts'],
    // Each test file is isolated; the db singleton is reset per file via makeApp().
    pool: 'forks',
  },
});
