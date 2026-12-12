import { defineConfig } from 'tsup';
import type { Options } from 'tsup';

const domainEntries = [
  'abilities',
  'content',
  'core',
  'effects',
  'events',
  'match',
  'movement',
  'pieces',
  'modes',
  'queries',
  'replay',
  'rules',
  'serialization',
  'server',
  'statuses',
  'validation',
  'variants',
  'views',
];

// The configs run in parallel, so none of them may clean: `npm run build` does it first.
const shared: Options = { sourcemap: false, splitting: false, target: 'es2022' };

// One self-contained, minified file, for pages without a bundler.
const browser: Options = { ...shared, minify: true, platform: 'browser' };

export default defineConfig([
  {
    ...shared,
    dts: true,
    entry: ['src/index.ts', ...domainEntries.map((domain) => `src/${domain}/index.ts`)],
    format: ['esm', 'cjs'],
  },
  { ...browser, entry: { 'browser/index': 'src/index.ts' }, format: ['esm'] },
  {
    ...browser,
    entry: { 'browser/chesschemy': 'src/index.ts' },
    format: ['iife'],
    globalName: 'Chesschemy',
  },
]);
