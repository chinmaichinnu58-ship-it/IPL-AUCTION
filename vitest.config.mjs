import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['server/**/*.test.js', 'client/src/**/*.test.{js,jsx}'],
    exclude: ['node_modules/**', 'client/dist/**', 'e2e/**', 'integration/**']
  }
});
