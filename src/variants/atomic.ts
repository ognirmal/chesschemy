import { getOpponent, isSameCoordinate, ValidationError } from '../core/index.js';
import type { GameMode, GameState, Move } from '../core/index.js';
import {
  createStandardMode,
  standardRules,
  updateCastlingRights,
  validateCastlingRights,
  validateEnPassantTarget,
} from '../modes/index.js';
import { isInCheck, isSquareAttacked, royalCaptured } from '../rules/index.js';
import { findKing, getDistance, VARIANT_VERSION } from './shared.js';

/**
 * A capture explodes: the capturing piece, the captured one and every piece but a
 * pawn on the eight squares around the destination are removed.
 */
function explode(previous: GameState, move: Move, next: GameState): GameState {
  const at = move.captureSquare ?? move.to;
  const captured = previous.pieces.find(
    (piece) =>
      isSameCoordinate(piece.position, at) &&
      piece.id !== move.pieceId &&
      piece.id !== move.companion?.pieceId,
  );
  if (captured === undefined) {
    return next;
  }

  const destroyed = next.pieces.filter(
    (piece) =>
      piece.id === move.pieceId ||
      (piece.typeId !== 'pawn' && getDistance(piece.position, move.to) <= 1),
  );
  const data = destroyed.reduce<GameState['data']>((current, piece) => {
    const castlingRights = updateCastlingRights({ ...next, data: current }, piece, undefined);
    return castlingRights === undefined ? current : { ...current, castlingRights };
  }, next.data);

  return { ...next, data, pieces: next.pieces.filter((piece) => !destroyed.includes(piece)) };
}

function validateAtomicState(state: GameState): void {
  const kingCounts = state.mode.players.map(
    (playerId) =>
      state.pieces.filter((piece) => piece.owner === playerId && piece.typeId === 'king').length,
  );
  if (kingCounts.some((count) => count > 1) || kingCounts.every((count) => count === 0)) {
    throw new ValidationError('Atomic chess needs one king per player until one explodes.');
  }

  validateCastlingRights(state);
  validateEnPassantTarget(state);

  if (isInCheck(state, getOpponent(state, state.turn.activePlayer))) {
    throw new ValidationError('The player who just moved cannot be in check.');
  }
}

/**
 * Atomic chess. Kings cannot capture, touching kings give no check, and exploding
 * the enemy king wins at once.
 */
export const atomicMode: GameMode = createStandardMode({
  id: 'atomic',
  version: VARIANT_VERSION,
  displayName: 'Atomic',
  objectives: [royalCaptured],
  insufficientMaterial: 'off',
  rules: {
    ...standardRules,
    afterMove: explode,
    isMoveAllowed: (state, move, next) => {
      const mover = state.pieces.find((piece) => piece.id === move.pieceId);
      if (mover === undefined || (mover.typeId === 'king' && move.capturePieceId !== undefined)) {
        return false;
      }

      return findKing(next, mover.owner) !== undefined;
    },
    isRoyalThreatened: (state, square, byPlayer) => {
      const enemyKing = findKing(state, byPlayer);
      // With the enemy king gone the game is won; next to it, a capture would explode both.
      return (
        enemyKing !== undefined &&
        getDistance(enemyKing.position, square) > 1 &&
        isSquareAttacked(state, square, byPlayer)
      );
    },
    validateState: validateAtomicState,
  },
});
