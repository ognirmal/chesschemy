import { conditionTypes, effectTypes, eventKinds, eventSquares } from './validate-abilities.js';
import { movementTypes, objectiveTypes } from './validate-mode-definition.js';

/** Every name a mode definition can use. Editors can offer these as choices. */
export const modeVocabulary = {
  movements: movementTypes,
  abilityKinds: ['active', 'triggered', 'passive'],
  conditions: conditionTypes,
  effects: effectTypes,
  events: eventKinds as readonly string[],
  eventSquares: eventSquares as readonly string[],
  objectives: objectiveTypes,
} as const;
