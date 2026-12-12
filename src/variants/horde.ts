import { ValidationError } from '../core/index.js';
import type { GameMode, GameSetup, GameState, Piece } from '../core/index.js';
import {
  createStandardMode,
  createStandardSetup,
  standardRules,
  validateCastlingRights,
  validateEnPassantTarget,
} from '../modes/index.js';
import { createPawnType } from '../pieces/index.js';
import { eliminated, isInCheck } from '../rules/index.js';
import { VARIANT_VERSION } from './shared.js';

function createHordeSetup(): GameSetup {
  const squares: (readonly [number, number])[] = [];
  for (let rank = 1; rank <= 4; rank += 1) {
    for (let file = 1; file <= 8; file += 1) {
      squares.push([file, rank]);
    }
  }

  // Four more pawns ahead of the mass, on b5, c5, f5 and g5.
  squares.push([2, 5], [3, 5], [6, 5], [7, 5]);

  const horde: Piece[] = squares.map(([file, rank], index) => ({
    id: `white-pawn-${String(index + 1)}`,
    typeId: 'pawn',
    owner: 'white',
    position: { file, rank },
  }));

  return {
    pieces: [...horde, ...createStandardSetup().pieces.filter((piece) => piece.owner === 'black')],
    data: {
      castlingRights: {
        white: { kingSide: false, queenSide: false },
        black: { kingSide: true, queenSide: true },
      },
    },
  };
}

function validateHordeState(state: GameState): void {
  const kingsOf = (owner: string): number =>
    state.pieces.filter((piece) => piece.owner === owner && piece.typeId === 'king').length;
  const [horde, army] = state.mode.players;

  if (kingsOf(horde) !== 0 || kingsOf(army) !== 1) {
    throw new ValidationError('In Horde only the second player has a king, and exactly one.');
  }

  validateCastlingRights(state);
  validateEnPassantTarget(state);

  if (state.turn.activePlayer === horde && isInCheck(state, army)) {
    throw new ValidationError('The player who just moved cannot be in check.');
  }
}

/**
 * Horde. White is 36 pawns and wins by checkmate. Black wins by capturing every
 * white piece. White pawns on the first rank may also advance two squares.
 */
export const hordeMode: GameMode = createStandardMode({
  id: 'horde',
  version: VARIANT_VERSION,
  displayName: 'Horde',
  replacedPieceTypes: [createPawnType({ doubleStepRanks: [1, 2] })],
  setup: createHordeSetup,
  objectives: [eliminated],
  insufficientMaterial: 'off',
  rules: { ...standardRules, validateState: validateHordeState, canStillWin: () => true },
});
