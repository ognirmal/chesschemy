import { readFileSync } from 'node:fs';

import { modeVocabulary } from '../../src/content/index.js';
import { sampleDefinition } from './sample-definition.js';

type Schema = Record<string, unknown>;

const schema = JSON.parse(readFileSync('schema/mode-definition.schema.json', 'utf8')) as Schema;
const defs = schema.$defs as Record<string, Schema>;

function constTypes(name: string): string[] {
  const options = (defs[name]?.oneOf ?? []) as Schema[];
  return options
    .map((option) => ((option.properties as Schema).type as Schema).const as string)
    .filter((type, index, all) => all.indexOf(type) === index)
    .sort();
}

function kindEnum(name: string, key: string, index: number): string[] {
  const options = (defs[name]?.oneOf ?? []) as Schema[];
  const property = ((options[index]?.properties ?? {}) as Schema)[key] as Schema;
  return [...(property.enum as string[])];
}

describe('mode definition JSON Schema', () => {
  it('lists the same vocabulary as the validator', () => {
    expect(constTypes('movement')).toEqual([...modeVocabulary.movements].sort());
    expect(constTypes('condition')).toEqual([...modeVocabulary.conditions].sort());
    expect(constTypes('effect')).toEqual([...modeVocabulary.effects].sort());
    expect(constTypes('objective')).toEqual([...modeVocabulary.objectives].sort());
    expect(kindEnum('ability', 'on', 1)).toEqual([...modeVocabulary.events]);
    expect(kindEnum('ability', 'targetFrom', 1)).toEqual([...modeVocabulary.eventSquares]);
    expect(
      ((defs.ability?.oneOf ?? []) as Schema[]).map(
        (option) => ((option.properties as Schema).kind as Schema).const,
      ),
    ).toEqual([...modeVocabulary.abilityKinds]);
  });

  it('names the same top-level keys as the sample definition', () => {
    const keys = Object.keys(schema.properties as Schema).sort();

    expect(Object.keys(sampleDefinition).sort()).toEqual(
      keys.filter((key) => key in sampleDefinition),
    );
    expect(schema.additionalProperties).toBe(false);
    expect(schema.required).toEqual(
      expect.arrayContaining(['schemaVersion', 'id', 'version', 'pieceTypes', 'objectives']),
    );
  });
});
