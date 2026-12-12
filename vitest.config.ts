import { fileURLToPath } from 'node:url';

import { defineConfig } from 'vitest/config';

const source = (path: string): string => fileURLToPath(new URL(`./src/${path}`, import.meta.url));

export default defineConfig({
  // Tests import the examples, which use the package name. Point it at the sources.
  resolve: {
    alias: [
      { find: /^chesschemy$/, replacement: source('index.ts') },
      { find: /^chesschemy\/(.+)$/, replacement: source('$1/index.ts') },
    ],
  },
  test: {
    coverage: {
      provider: 'v8',
      reporter: ['text', 'lcov'],
      include: ['src/**/*.ts'],
      exclude: [
        'src/**/*.test.ts',
        'src/**/index.ts',
        'src/core/types.ts',
        'src/abilities/ability-definition.ts',
        'src/events/game-event.ts',
        'src/movement/movement-pattern.ts',
        'src/core/mode.ts',
      ],
      thresholds: {
        statements: 90,
        branches: 88,
        functions: 90,
        lines: 90,
      },
    },
    globals: true,
    include: ['test/**/*.test.ts', 'src/**/*.test.ts'],
  },
});
