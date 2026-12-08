import { createModeFromDefinition, getModeFingerprint } from '../../src/content/index.js';
import type { ModeDefinition } from '../../src/content/index.js';
import { ValidationError } from '../../src/core/errors.js';
import { cloneSample } from './sample-definition.js';

/** The same content with every object's keys in reverse order. */
function reverseKeys(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(reverseKeys);
  }

  if (typeof value === 'object' && value !== null) {
    return Object.fromEntries(
      Object.entries(value)
        .reverse()
        .map(([key, entry]) => [key, reverseKeys(entry)]),
    );
  }

  return value;
}

describe('getModeFingerprint', () => {
  it('is 16 lowercase hex characters', () => {
    expect(getModeFingerprint(cloneSample())).toMatch(/^[0-9a-f]{16}$/u);
  });

  it('is the same for the same content', () => {
    expect(getModeFingerprint(cloneSample())).toBe(getModeFingerprint(cloneSample()));
  });

  it('does not depend on key order', () => {
    const original = cloneSample();
    const reversed = reverseKeys(original);

    expect(Object.keys(reversed as object)).not.toEqual(Object.keys(original));
    expect(getModeFingerprint(reversed)).toBe(getModeFingerprint(original));
  });

  it('changes when content changes', () => {
    const base = getModeFingerprint(cloneSample());
    const edits: readonly [string, (definition: Record<string, unknown>) => void][] = [
      ['version', (definition) => (definition.version = '1.2.1')],
      ['display name', (definition) => (definition.displayName = 'Spellduel II')],
      ['board', (definition) => ((definition.board as Record<string, unknown>).files = 7)],
      ['chain limit', (definition) => (definition.chainDepthLimit = 9)],
      [
        'a movement',
        (definition) => {
          const types = definition.pieceTypes as {
            id: string;
            movements?: { maxSteps?: number }[];
          }[];
          const runner = types.find((type) => type.id === 'runner');
          const movement = runner?.movements?.[0];
          if (movement !== undefined) {
            movement.maxSteps = 3;
          }
        },
      ],
    ];

    for (const [name, edit] of edits) {
      const changed = cloneSample();
      edit(changed);
      expect(getModeFingerprint(changed), name).not.toBe(base);
    }
  });

  it('tells apart arrays that differ only in order', () => {
    const first = cloneSample();
    const second = cloneSample();
    (second.players as string[]) = ['black', 'white'];
    (first.players as string[]) = ['white', 'black'];

    expect(getModeFingerprint(first)).not.toBe(getModeFingerprint(second));
  });

  it('throws a ValidationError that lists the issues for an invalid definition', () => {
    const broken = cloneSample();
    broken.id = 'Not Valid';

    expect(() => getModeFingerprint(broken)).toThrow(ValidationError);
    expect(() => getModeFingerprint(broken)).toThrow('- id:');
  });

  it('does not change its input', () => {
    const input = cloneSample();
    const before = structuredClone(input);
    getModeFingerprint(input);

    expect(input).toEqual(before);
  });
});

describe('compiled modes', () => {
  it('carry the fingerprint of their definition', () => {
    const definition = cloneSample();
    const mode = createModeFromDefinition(definition as unknown as ModeDefinition);

    expect(mode.fingerprint).toBe(getModeFingerprint(definition));
  });

  it('carry different fingerprints for different content under the same version', () => {
    const changed = cloneSample();
    (changed.board as Record<string, unknown>).files = 7;
    const first = createModeFromDefinition(cloneSample() as unknown as ModeDefinition);
    const second = createModeFromDefinition(changed as unknown as ModeDefinition);

    expect(first.version).toBe(second.version);
    expect(first.fingerprint).not.toBe(second.fingerprint);
  });
});
