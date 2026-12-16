import { defineConfig } from 'vitest/config';
import { resolve } from 'path';

export default defineConfig({
  test: {
    coverage: {
      provider: 'v8',
      // Report every source file, as SonarCloud does, so a file no test imports shows at 0% instead of being left out
      include: ['src/**'],
      reporter: ['text', 'json', 'html', 'lcov'],
      reportsDirectory: 'coverage',
      exclude: [
        'node_modules/',
        'tests/',
        'dist/',
        'samples/**',
        'docs/**',
        '**/*.d.ts',
        '**/*.config.*',
        '**/index.ts',
      ],
    },
    projects: [
      {
        resolve: {
          alias: {
            '@': resolve(__dirname, './src'),
            '@tests': resolve(__dirname, './tests'),
          },
        },
        test: {
          globals: true,
          environment: 'node',
          include: ['tests/unit/**/*.test.ts'],
          typecheck: {
            enabled: true,
            include: ['tests/unit/**/*.test-d.ts'],
            tsconfig: './tests/tsconfig.typecheck.json',
          },
        },
      },
    ],
  },
});
