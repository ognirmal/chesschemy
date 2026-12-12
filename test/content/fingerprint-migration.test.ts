import { vi } from 'vitest';
import {
  createModeFromDefinition,
  getModeFingerprint,
  modeMigrations,
} from '../../src/content/index.js';
import type { ModeDefinition } from '../../src/content/index.js';
import { cloneSample } from './sample-definition.js';

// Pretend the engine reads format 2, where the old `name` field became `displayName`.
vi.mock('../../src/content/limits.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../src/content/limits.js')>()),
  CURRENT_SCHEMA_VERSION: 2,
}));

describe('fingerprint of a migrated definition', () => {
  beforeAll(() => {
    Object.assign(modeMigrations, {
      1: (definition: Record<string, unknown>) => {
        const { name, ...rest } = definition;
        return { ...rest, displayName: name };
      },
    });
  });

  afterAll(() => {
    Reflect.deleteProperty(modeMigrations, 1);
  });

  function createOldFormat(): Record<string, unknown> {
    const { displayName, ...rest } = cloneSample();
    return { ...rest, schemaVersion: 1, name: displayName };
  }

  function createCurrentFormat(): Record<string, unknown> {
    return { ...cloneSample(), schemaVersion: 2 };
  }

  it('hashes like its current-format equivalent', () => {
    expect(getModeFingerprint(createOldFormat())).toBe(getModeFingerprint(createCurrentFormat()));
  });

  it('gives a compiled old-format mode the same fingerprint as the new format', () => {
    const old = createModeFromDefinition(createOldFormat() as unknown as ModeDefinition);
    const current = createModeFromDefinition(createCurrentFormat() as unknown as ModeDefinition);

    expect(old.fingerprint).toBe(current.fingerprint);
    expect(old.displayName).toBe('Spellduel');
  });

  it('still tells different content apart', () => {
    const changed = createOldFormat();
    changed.name = 'Something else';

    expect(getModeFingerprint(changed)).not.toBe(getModeFingerprint(createCurrentFormat()));
  });
});
