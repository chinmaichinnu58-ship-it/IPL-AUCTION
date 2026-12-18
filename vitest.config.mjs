import { defineConfig } from 'vitest/config';

export default defineConfig({
  esbuild: { jsx: 'automatic' },
  test: {
    include: ['server/**/*.test.js', 'client/src/**/*.test.{js,jsx}'],
    exclude: ['node_modules/**', 'client/dist/**', 'e2e/**', 'integration/**']
  }
});
