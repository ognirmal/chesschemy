import { getOpponent } from '../core/mode.js';
import type { Coordinate, GameState, PlayerId } from '../core/types.js';
import { doesPieceAttackSquare } from '../movement/move-generation.js';
import { isRoyalPiece } from '../pieces/piece-type.js';

/** Whether any royal piece of the player is attacked. Without royals: never. */
export function isInCheck(state: GameState, playerId: PlayerId = state.turn.activePlayer): boolean {
  const opponent = getOpponent(state, playerId);

  return state.pieces.some(
    (piece) =>
      piece.owner === playerId &&
      isRoyalPiece(state, piece) &&
      isSquareAttacked(state, piece.position, opponent),
  );
}

export function isSquareAttacked(
  state: GameState,
  square: Coordinate,
  byPlayer: PlayerId,
): boolean {
  return state.pieces.some(
    (piece) => piece.owner === byPlayer && doesPieceAttackSquare(state, piece, square),
  );
}
