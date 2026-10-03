import { defineConfig } from 'vitest/config';
import path from 'path';

export default defineConfig({
  // The app compiles JSX with the automatic runtime (tsconfig.app.json
  // `"jsx": "react-jsx"`, and the SWC plugin in vite.config.ts), so its
  // components don't import React. Vitest doesn't load that plugin and
  // esbuild's default is the classic `React.createElement`, so rendering any
  // component in a test failed with "React is not defined".
  esbuild: { jsx: 'automatic' },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./src/test/setup.ts'],
    include: ['src/**/*.test.{ts,tsx}'],
  },
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
});
