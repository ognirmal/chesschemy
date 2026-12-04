import { isCoordinateInsideBoard, isSameCoordinate } from '../core/coordinates.js';
import { canCaptureTarget } from '../abilities/passive-abilities.js';
import { ValidationError } from '../core/errors.js';
import type { Coordinate, GameState, Piece, PlayerId } from '../core/types.js';
import { findPieceAt, offsetCoordinate } from '../movement/occupancy.js';
import { generatePseudoLegalMovesForPiece } from '../movement/standard-move-generation.js';

const diagonalDirections = [
  [1, 1],
  [1, -1],
  [-1, 1],
  [-1, -1],
] as const;

const orthogonalDirections = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
] as const;

const knightOffsets = [
  [1, 2],
  [2, 1],
  [2, -1],
  [1, -2],
  [-1, -2],
  [-2, -1],
  [-2, 1],
  [-1, 2],
] as const;

const kingOffsets = [...diagonalDirections, ...orthogonalDirections] as const;

export function isInCheck(state: GameState, playerId: PlayerId = state.turn.activePlayer): boolean {
  const king = state.pieces.find((piece) => piece.owner === playerId && piece.typeId === 'king');

  if (king === undefined) {
    throw new ValidationError(`Cannot evaluate check without a king for player: ${playerId}`);
  }

  return isSquareAttacked(state, king.position, getOpposingPlayer(state, playerId));
}

export function isSquareAttacked(
  state: GameState,
  square: Coordinate,
  byPlayer: PlayerId,
): boolean {
  return state.pieces
    .filter((piece) => piece.owner === byPlayer)
    .some((piece) => doesPieceAttackSquare(state, piece, square));
}

function doesPieceAttackSquare(state: GameState, piece: Piece, square: Coordinate): boolean {
  switch (piece.typeId) {
    case 'pawn':
      return doesPawnAttackSquare(state, piece, square);
    case 'knight':
      return doesLeaperAttackSquare(state, piece, square, knightOffsets);
    case 'bishop':
      return doesSliderAttackSquare(state, piece, square, diagonalDirections);
    case 'rook':
      return doesSliderAttackSquare(state, piece, square, orthogonalDirections);
    case 'queen':
      return doesSliderAttackSquare(state, piece, square, [
        ...diagonalDirections,
        ...orthogonalDirections,
      ]);
    case 'king':
      return doesLeaperAttackSquare(state, piece, square, kingOffsets);
    default:
      return generatePseudoLegalMovesForPiece(state, piece, {
        includeKingCaptureTargets: true,
      }).some((move) => isSameCoordinate(move.to, square));
  }
}

function doesPawnAttackSquare(state: GameState, piece: Piece, square: Coordinate): boolean {
  const direction = piece.owner === 'black' ? -1 : 1;
  return [-1, 1].some(
    (fileOffset) =>
      isSameCoordinate(offsetCoordinate(piece.position, fileOffset, direction), square) &&
      canAttackSquare(state, piece, square),
  );
}

function doesLeaperAttackSquare(
  state: GameState,
  piece: Piece,
  square: Coordinate,
  offsets: readonly (readonly [number, number])[],
): boolean {
  return offsets
    .map(([fileOffset, rankOffset]) => offsetCoordinate(piece.position, fileOffset, rankOffset))
    .filter((target) => isCoordinateInsideBoard(target, state.board))
    .some((target) => isSameCoordinate(target, square) && canAttackSquare(state, piece, square));
}

function doesSliderAttackSquare(
  state: GameState,
  piece: Piece,
  square: Coordinate,
  directions: readonly (readonly [number, number])[],
): boolean {
  for (const [fileOffset, rankOffset] of directions) {
    let target = offsetCoordinate(piece.position, fileOffset, rankOffset);

    while (isCoordinateInsideBoard(target, state.board)) {
      if (isSameCoordinate(target, square)) {
        return canAttackSquare(state, piece, square);
      }

      if (findPieceAt(state.pieces, target) !== undefined) {
        break;
      }

      target = offsetCoordinate(target, fileOffset, rankOffset);
    }
  }

  return false;
}

function canAttackSquare(state: GameState, piece: Piece, square: Coordinate): boolean {
  const targetPiece = findPieceAt(state.pieces, square);
  return (
    targetPiece === undefined ||
    targetPiece.owner === piece.owner ||
    canCaptureTarget(state, piece, targetPiece)
  );
}

function getOpposingPlayer(state: GameState, playerId: PlayerId): PlayerId {
  if (playerId === 'white') {
    return 'black';
  }

  if (playerId === 'black') {
    return 'white';
  }

  const opponent = state.pieces.find((piece) => piece.owner !== playerId)?.owner;
  if (opponent === undefined) {
    throw new ValidationError(`Cannot evaluate check without an opponent for player: ${playerId}`);
  }

  return opponent;
}
