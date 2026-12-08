import { createModeFromDefinition } from '../../src/content/index.js';
import type { ModeDefinition } from '../../src/content/index.js';
import { ValidationError } from '../../src/core/errors.js';
import type { GameMode } from '../../src/core/mode.js';
import { ModeLibrary, standardMode } from '../../src/modes/index.js';
import { cloneSample } from '../content/sample-definition.js';

function createSpellduel(version: string): GameMode {
  const definition = cloneSample();
  definition.version = version;
  return createModeFromDefinition(definition as unknown as ModeDefinition);
}

describe('ModeLibrary', () => {
  it('returns the exact id and version that was registered', () => {
    const v1 = createSpellduel('1.0.0');
    const v2 = createSpellduel('2.0.0');
    const library = new ModeLibrary([standardMode, v1, v2]);

    expect(library.get('spellduel', '1.0.0')).toBe(v1);
    expect(library.get('spellduel', '2.0.0')).toBe(v2);
    expect(library.get(standardMode.id, standardMode.version)).toBe(standardMode);
    expect(library.list()).toEqual([standardMode, v1, v2]);
  });

  it('registers modes added after construction', () => {
    const library = new ModeLibrary();
    const mode = createSpellduel('1.0.0');
    library.register(mode);

    expect(library.get('spellduel', '1.0.0')).toBe(mode);
  });

  it('throws when the same id and version is registered twice', () => {
    const library = new ModeLibrary([createSpellduel('1.0.0')]);

    expect(() => {
      library.register(createSpellduel('1.0.0'));
    }).toThrow(ValidationError);
    expect(() => {
      library.register(createSpellduel('1.0.0'));
    }).toThrow('Mode already registered: spellduel@1.0.0.');
  });

  it('throws on a duplicate in the constructor too', () => {
    expect(() => new ModeLibrary([createSpellduel('1.0.0'), createSpellduel('1.0.0')])).toThrow(
      'already registered',
    );
  });

  it('keeps the first mode when a duplicate is rejected', () => {
    const first = createSpellduel('1.0.0');
    const library = new ModeLibrary([first]);

    expect(() => {
      library.register(createSpellduel('1.0.0'));
    }).toThrow(ValidationError);
    expect(library.get('spellduel', '1.0.0')).toBe(first);
    expect(library.list()).toHaveLength(1);
  });

  it('orders 1.10.0 after 1.9.0 when picking the latest version', () => {
    const v9 = createSpellduel('1.9.0');
    const v10 = createSpellduel('1.10.0');
    const v2 = createSpellduel('1.2.0');
    const library = new ModeLibrary([v10, v2, v9]);

    expect(library.listVersions('spellduel')).toEqual(['1.2.0', '1.9.0', '1.10.0']);
    expect(library.getLatest('spellduel')).toBe(v10);
  });

  it('orders a new major version after a long minor series', () => {
    const library = new ModeLibrary([
      createSpellduel('1.10.0'),
      createSpellduel('2.0.0'),
      createSpellduel('1.9.9'),
    ]);

    expect(library.getLatest('spellduel')?.version).toBe('2.0.0');
  });

  it('keeps ids apart when listing versions', () => {
    const library = new ModeLibrary([standardMode, createSpellduel('1.0.0')]);

    expect(library.listVersions('spellduel')).toEqual(['1.0.0']);
    expect(library.listVersions(standardMode.id)).toEqual([standardMode.version]);
  });

  it('returns undefined or nothing for unknown ids and versions', () => {
    const library = new ModeLibrary([createSpellduel('1.0.0')]);

    expect(library.get('missing', '1.0.0')).toBeUndefined();
    expect(library.get('spellduel', '9.9.9')).toBeUndefined();
    expect(library.getLatest('missing')).toBeUndefined();
    expect(library.listVersions('missing')).toEqual([]);
    expect(new ModeLibrary().list()).toEqual([]);
  });

  it('does not mix up ids and versions that look alike', () => {
    const library = new ModeLibrary([createSpellduel('1.0.0')]);

    expect(library.get('spellduel@1.0.0', '')).toBeUndefined();
    expect(library.get('spellduel', '1.0.0 ')).toBeUndefined();
  });
});
