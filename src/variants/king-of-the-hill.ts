import { parseSquare } from '../core/index.js';
import type { GameMode } from '../core/index.js';
import { createStandardMode, standardRules } from '../modes/index.js';
import { reachSquare } from '../rules/index.js';
import { VARIANT_VERSION } from './shared.js';

const hill = ['d4', 'e4', 'd5', 'e5'].map(parseSquare);

/** Standard chess, also won by bringing your king to one of the four centre squares. */
export const kingOfTheHillMode: GameMode = createStandardMode({
  id: 'king-of-the-hill',
  version: VARIANT_VERSION,
  displayName: 'King of the Hill',
  objectives: [reachSquare(hill, (_state, piece) => piece.typeId === 'king')],
  // A lone king can still walk to the centre.
  insufficientMaterial: 'off',
  rules: { ...standardRules, canStillWin: () => true },
});
