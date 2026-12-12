import { ValidationError } from '../core/index.js';
import type { GameMode, GameSetup, GameState, Objective } from '../core/index.js';
import {
  createStandardMode,
  createStandardSetup,
  standardRules,
  validateEnPassantTarget,
  validatePromotion,
} from '../modes/index.js';
import { createPawnType, standardPieceTypes, standardPromotionTypeIds } from '../pieces/index.js';
import type { PieceType } from '../pieces/index.js';
import { getLegalActions } from '../rules/index.js';
import { VARIANT_VERSION } from './shared.js';

const promotions = [...standardPromotionTypeIds, 'king'];

/** A king with no special standing: it can be captured and promoted to. */
const commoner: readonly PieceType[] = standardPieceTypes
  .filter((type) => type.id === 'king')
  .map(({ royal: _royal, tags: _tags, ...type }) => type);

function createAntichessSetup(): GameSetup {
  const none = { kingSide: false, queenSide: false };
  return {
    ...createStandardSetup(),
    data: { castlingRights: { white: none, black: none } },
  };
}

function validateAntichessState(state: GameState): void {
  const castlingRights = state.data.castlingRights as
    Readonly<Record<string, { kingSide?: unknown; queenSide?: unknown }>> | undefined;

  if (
    Object.values(castlingRights ?? {}).some(
      (rights) => rights.kingSide === true || rights.queenSide === true,
    )
  ) {
    throw new ValidationError('There is no castling in antichess.');
  }

  validateEnPassantTarget(state);
}

/** Running out of moves, by losing every piece or being blocked, wins. */
const outOfMoves: Objective = {
  id: 'out-of-moves',
  check: (state) =>
    state.turn.actionsTaken === 0 && getLegalActions(state).length === 0
      ? { kind: 'won', winner: state.turn.activePlayer, reason: 'out-of-moves' }
      : undefined,
};

/**
 * Antichess. Capturing is compulsory, the king is an ordinary piece, and the
 * first player with nothing left to move wins.
 */
export const antichessMode: GameMode = createStandardMode({
  id: 'antichess',
  version: VARIANT_VERSION,
  displayName: 'Antichess',
  replacedPieceTypes: [...commoner, createPawnType({ promotionTypeIds: promotions })],
  setup: createAntichessSetup,
  objectives: [outOfMoves],
  insufficientMaterial: 'off',
  rules: {
    ...standardRules,
    protectsRoyals: false,
    generateExtraMoves: () => [],
    filterMoves: (_state, moves) => {
      const captures = moves.filter((move) => move.capturePieceId !== undefined);
      return captures.length > 0 ? captures : moves;
    },
    validateMove: (state, move) => {
      validatePromotion(state, move, promotions);
    },
    validateState: validateAntichessState,
    canStillWin: () => true,
  },
});
