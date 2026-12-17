import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    projects: [
      {
        test: {
          name: 'unit',
          include: ['packages/*/test/**/*.test.ts'],
          exclude: ['**/*.perf.test.ts'],
          environment: 'node',
        },
      },
      {
        test: {
          name: 'perf',
          include: ['packages/*/test/**/*.perf.test.ts'],
          environment: 'node',
          testTimeout: 60_000,
        },
      },
    ],
  },
});
