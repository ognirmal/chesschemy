import { ValidationError } from '../../core/errors.js';
import type { GameState, Move, Piece } from '../../core/types.js';
import { findPieceAt } from '../../movement/occupancy.js';
import { standardPromotionTypeIds } from '../../pieces/standard-piece-types.js';
import { generateLegalMoves } from '../../rules/legal-move-generation.js';
import { getDefaultPositionKey } from '../../rules/position-key.js';
import { updateCastlingRights } from './castling.js';
import { getForwardDirection, getStandardData } from './standard-data.js';

export function validatePromotion(
  state: GameState,
  move: Move,
  allowed: readonly string[] = standardPromotionTypeIds,
): void {
  if (move.promotionTypeId === undefined) {
    return;
  }

  const mover = state.pieces.find((piece) => piece.id === move.pieceId);
  if (mover?.typeId !== 'pawn') {
    throw new ValidationError('Only pawns can promote.');
  }

  if (!allowed.includes(move.promotionTypeId)) {
    throw new ValidationError(`Invalid promotion piece: ${move.promotionTypeId}`);
  }

  const lastRank = getForwardDirection(state, mover.owner) === 1 ? state.board.ranks : 1;
  if (move.to.rank !== lastRank) {
    throw new ValidationError('Pawn promotion must end on the final rank.');
  }
}

export function updateStandardData(
  state: GameState,
  move: Move,
  captured: Piece | undefined,
): GameState['data'] {
  const mover = state.pieces.find((piece) => piece.id === move.pieceId);
  if (mover === undefined) {
    return state.data;
  }

  const { enPassantTarget: _previous, ...data } = state.data;
  const castlingRights = updateCastlingRights(state, mover, captured);
  const doubleStep =
    mover.typeId === 'pawn' &&
    Math.abs(move.to.rank - move.from.rank) === 2 &&
    move.from.rank !== 1 &&
    move.from.rank !== state.board.ranks;

  return {
    ...data,
    ...(castlingRights === undefined ? {} : { castlingRights }),
    ...(doubleStep
      ? { enPassantTarget: { file: move.from.file, rank: (move.from.rank + move.to.rank) / 2 } }
      : {}),
  };
}

export function resetsHalfMoveClock(
  state: GameState,
  move: Move,
  captured: Piece | undefined,
): boolean {
  return captured !== undefined || findPieceAt(state.pieces, move.from)?.typeId === 'pawn';
}

/** Following FIDE, an en passant square only matters when a capture is possible. */
export function getStandardPositionKey(state: GameState): string {
  const { enPassantTarget } = getStandardData(state);
  if (
    enPassantTarget === undefined ||
    generateLegalMoves(state).some((move) => move.captureSquare !== undefined)
  ) {
    return getDefaultPositionKey(state);
  }

  const { enPassantTarget: _unused, ...data } = state.data;
  return getDefaultPositionKey(state, data);
}
