/**
 * The 1.0 API freeze. A failure here means the public surface changed: removing or
 * renaming a name is a breaking change and needs a major version. Add names on
 * purpose with `npx vitest run test/api -u`.
 */
const entries = {
  '.': () => import('../../src/index.js'),
  abilities: () => import('../../src/abilities/index.js'),
  content: () => import('../../src/content/index.js'),
  core: () => import('../../src/core/index.js'),
  effects: () => import('../../src/effects/index.js'),
  events: () => import('../../src/events/index.js'),
  match: () => import('../../src/match/index.js'),
  modes: () => import('../../src/modes/index.js'),
  movement: () => import('../../src/movement/index.js'),
  pieces: () => import('../../src/pieces/index.js'),
  queries: () => import('../../src/queries/index.js'),
  replay: () => import('../../src/replay/index.js'),
  rules: () => import('../../src/rules/index.js'),
  serialization: () => import('../../src/serialization/index.js'),
  server: () => import('../../src/server/index.js'),
  statuses: () => import('../../src/statuses/index.js'),
  validation: () => import('../../src/validation/index.js'),
  variants: () => import('../../src/variants/index.js'),
  views: () => import('../../src/views/index.js'),
};

describe('frozen API surface', () => {
  for (const [name, load] of Object.entries(entries)) {
    it(`keeps the exports of ${name}`, async () => {
      expect(Object.keys(await load()).sort()).toMatchSnapshot();
    });
  }
});
