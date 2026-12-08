import {
  migrateModeDefinition,
  modeMigrations,
  validateModeDefinition,
} from '../../src/content/index.js';
import type { ModeMigration } from '../../src/content/index.js';
import { ValidationError } from '../../src/core/errors.js';
import { cloneSample } from './sample-definition.js';

const addA: ModeMigration = (definition) => ({ ...definition, a: 1 });
const addB: ModeMigration = (definition) => ({ ...definition, b: 2 });

describe('migrateModeDefinition', () => {
  it('has no built-in migrations while format 1 is the only format', () => {
    expect(Object.keys(modeMigrations)).toEqual([]);
  });

  it('applies a chain of migrations from format 1 to 3', () => {
    const result = migrateModeDefinition(
      { schemaVersion: 1, id: 'x' },
      { currentVersion: 3, migrations: { 1: addA, 2: addB } },
    );

    expect(result).toEqual({ schemaVersion: 3, id: 'x', a: 1, b: 2 });
  });

  it('starts the chain at the format the input has', () => {
    const result = migrateModeDefinition(
      { schemaVersion: 2, id: 'x' },
      { currentVersion: 3, migrations: { 1: addA, 2: addB } },
    );

    expect(result).toEqual({ schemaVersion: 3, id: 'x', b: 2 });
  });

  it('stamps the new schemaVersion even when a migration forgets to', () => {
    const result = migrateModeDefinition(
      { schemaVersion: 1 },
      { currentVersion: 2, migrations: { 1: () => ({ kept: true }) } },
    );

    expect(result).toEqual({ schemaVersion: 2, kept: true });
  });

  it('does not change its input, even when a migration edits its argument', () => {
    const input = { schemaVersion: 1, nested: { list: [1, 2] } };
    const before = structuredClone(input);
    const rude: ModeMigration = (definition) => {
      (definition.nested as { list: number[] }).list.push(3);
      delete definition.nested;
      return definition;
    };

    migrateModeDefinition(input, { currentVersion: 2, migrations: { 1: rude } });

    expect(input).toEqual(before);
  });

  it('returns a definition that is already current as it is', () => {
    const input = { schemaVersion: 2, id: 'x' };

    expect(migrateModeDefinition(input, { currentVersion: 2, migrations: {} })).toEqual(input);
  });

  it('throws on a format newer than the engine knows', () => {
    expect(() => migrateModeDefinition({ schemaVersion: 4 }, { currentVersion: 3 })).toThrow(
      ValidationError,
    );
    expect(() => migrateModeDefinition({ schemaVersion: 4 }, { currentVersion: 3 })).toThrow(
      'format 4 is newer than this engine reads (3)',
    );
  });

  it('throws when a migration step is missing', () => {
    expect(() =>
      migrateModeDefinition({ schemaVersion: 1 }, { currentVersion: 3, migrations: { 1: addA } }),
    ).toThrow('No migration from mode definition format 2 to 3.');
    expect(() =>
      migrateModeDefinition({ schemaVersion: 1 }, { currentVersion: 2, migrations: {} }),
    ).toThrow('No migration from mode definition format 1 to 2.');
  });

  it('does not take a migration from the prototype chain', () => {
    expect(() =>
      migrateModeDefinition({ schemaVersion: 1 }, { currentVersion: 2, migrations: {} }),
    ).toThrow('No migration');
    expect(() =>
      migrateModeDefinition(
        { schemaVersion: 1 },
        {
          currentVersion: 2,
          migrations: Object.create({ 1: addA }) as Record<number, ModeMigration>,
        },
      ),
    ).toThrow('No migration');
  });

  it('passes through input that has no schemaVersion', () => {
    const noVersion = { id: 'x' };

    expect(migrateModeDefinition(noVersion)).toBe(noVersion);
    expect(migrateModeDefinition(null)).toBeNull();
    expect(migrateModeDefinition('text')).toBe('text');
    expect(migrateModeDefinition([1, 2])).toEqual([1, 2]);
  });

  it.each([0, -1, 1.5, '1', null, true])('rejects the schemaVersion %j', (schemaVersion) => {
    expect(() => migrateModeDefinition({ schemaVersion })).toThrow(
      'schemaVersion must be a positive whole number.',
    );
  });
});

describe('validateModeDefinition and migration', () => {
  it('reports a newer format at schemaVersion', () => {
    const input = cloneSample();
    input.schemaVersion = 2;
    const result = validateModeDefinition(input);

    expect(result.valid).toBe(false);
    if (!result.valid) {
      expect(result.issues).toEqual([
        {
          path: 'schemaVersion',
          message:
            'Mode definition format 2 is newer than this engine reads (1). Update the engine.',
        },
      ]);
    }
  });

  it('reports a malformed schemaVersion at schemaVersion', () => {
    const input = cloneSample();
    input.schemaVersion = 0;
    const result = validateModeDefinition(input);

    expect(result.valid).toBe(false);
    if (!result.valid) {
      expect(result.issues).toEqual([
        { path: 'schemaVersion', message: 'schemaVersion must be a positive whole number.' },
      ]);
    }
  });

  it('still reports a missing schemaVersion as a missing field', () => {
    const input = cloneSample();
    delete input.schemaVersion;
    const result = validateModeDefinition(input);

    expect(result.valid).toBe(false);
    if (!result.valid) {
      expect(result.issues.some((issue) => issue.path.includes('schemaVersion'))).toBe(true);
    }
  });

  it('accepts the current format unchanged', () => {
    const result = validateModeDefinition(cloneSample());

    expect(result.valid).toBe(true);
    if (result.valid) {
      expect(result.definition.schemaVersion).toBe(1);
    }
  });
});
