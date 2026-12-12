import { getOpponent } from '../core/mode.js';
import type { Coordinate, GameState, PlayerId } from '../core/types.js';
import { doesPieceAttackSquare } from '../movement/move-generation.js';
import { isRoyalPiece } from '../pieces/piece-type.js';

// These scan the piece list on purpose. Legal move generation asks once about each
// candidate position and throws it away, so building an owner index costs more
// than it saves.

/** Whether any royal piece of the player is attacked. Without royals: never. */
export function isInCheck(state: GameState, playerId: PlayerId = state.turn.activePlayer): boolean {
  const opponent = getOpponent(state, playerId);

  return state.pieces.some(
    (piece) =>
      piece.owner === playerId &&
      isRoyalPiece(state, piece) &&
      isRoyalThreatened(state, piece.position, opponent),
  );
}

/** `isSquareAttacked` as the mode sees it for a royal piece. */
export function isRoyalThreatened(
  state: GameState,
  square: Coordinate,
  byPlayer: PlayerId,
): boolean {
  return (
    state.mode.rules?.isRoyalThreatened?.(state, square, byPlayer) ??
    isSquareAttacked(state, square, byPlayer)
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
