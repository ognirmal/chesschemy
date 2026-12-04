import { isCoordinateInsideBoard } from '../core/coordinates.js';
import { canCaptureTarget } from '../abilities/passive-abilities.js';
import type { Coordinate, GameState, Piece, PlayerId, Move } from '../core/types.js';
import type { PieceType } from '../pieces/piece-type.js';
import { hasPieceStatus } from '../statuses/status-effect.js';
import { findPieceAt, isTargetAvailable, offsetCoordinate } from './occupancy.js';
import type { MoveCandidate } from './movement-pattern.js';

export interface MoveGenerationOptions {
  readonly playerId?: PlayerId;
}

export interface PieceMoveGenerationOptions {
  readonly includeKingCaptureTargets?: boolean;
}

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

const standardPromotionTypeIds = ['queen', 'rook', 'bishop', 'knight'] as const;

export function generatePseudoLegalMoves(
  state: GameState,
  options: MoveGenerationOptions = {},
): readonly Move[] {
  const playerId = options.playerId ?? state.turn.activePlayer;

  return state.pieces
    .filter((piece) => piece.owner === playerId)
    .flatMap((piece) => generatePseudoLegalMovesForPiece(state, piece));
}

export function generatePseudoLegalMovesForPiece(
  state: GameState,
  piece: Piece,
  options: PieceMoveGenerationOptions = {},
): readonly Move[] {
  if (hasPieceStatus(piece, 'frozen')) {
    return [];
  }

  switch (piece.typeId) {
    case 'pawn':
      return generatePawnMoves(state, piece, options);
    case 'knight':
      return generateLeaperMoves(state, piece, knightOffsets, options);
    case 'bishop':
      return generateSlidingMoves(state, piece, diagonalDirections, options);
    case 'rook':
      return generateSlidingMoves(state, piece, orthogonalDirections, options);
    case 'queen':
      return generateSlidingMoves(
        state,
        piece,
        [...diagonalDirections, ...orthogonalDirections],
        options,
      );
    case 'king':
      return generateLeaperMoves(state, piece, kingOffsets, options);
    default:
      return generateCustomPieceMoves(state, piece, options);
  }
}

function generateCustomPieceMoves(
  state: GameState,
  piece: Piece,
  options: PieceMoveGenerationOptions,
): readonly Move[] {
  const definition = getPieceType(state, piece.typeId);
  if (definition === undefined) {
    return [];
  }

  const context = { state, piece };
  if (definition.canMovePiece?.(context) === false || definition.canMove === false) {
    return [];
  }

  const candidates =
    definition.generateMoves?.(context) ??
    definition.movements?.flatMap((movement) =>
      movement.generateTargets(context).map((target) => ({ to: target })),
    ) ??
    [];

  return candidates.flatMap((candidate) =>
    createCustomMove(state, piece, definition, candidate, options),
  );
}

function createCustomMove(
  state: GameState,
  piece: Piece,
  definition: PieceType,
  candidate: MoveCandidate,
  options: PieceMoveGenerationOptions,
): readonly Move[] {
  if (!isCoordinateInsideBoard(candidate.to, state.board)) {
    return [];
  }

  const occupiedPiece = findPieceAt(state.pieces, candidate.to);
  if (occupiedPiece?.owner === piece.owner) {
    return [];
  }

  if (occupiedPiece !== undefined && definition.canCapture === false) {
    return [];
  }

  if (occupiedPiece !== undefined && definition.canCapturePiece?.({ state, piece }) === false) {
    return [];
  }

  if (occupiedPiece !== undefined && !canCaptureTarget(state, piece, occupiedPiece)) {
    return [];
  }

  if (isKingCaptureTarget(occupiedPiece, options)) {
    return [];
  }

  return [createMove(piece, candidate.to, occupiedPiece?.id)];
}

function generatePawnMoves(
  state: GameState,
  piece: Piece,
  options: PieceMoveGenerationOptions,
): readonly Move[] {
  const moves: Move[] = [];
  const direction = getPawnDirection(piece.owner);
  const startingRank = getPawnStartingRank(piece.owner);
  const promotionRank = getPawnPromotionRank(piece.owner, state.board.ranks);

  const oneStep = offsetCoordinate(piece.position, 0, direction);
  const oneStepPiece = findPieceAt(state.pieces, oneStep);

  if (isCoordinateInsideBoard(oneStep, state.board) && oneStepPiece === undefined) {
    moves.push(...createPawnMoves(piece, oneStep, promotionRank));

    const twoStep = offsetCoordinate(piece.position, 0, direction * 2);
    const twoStepPiece = findPieceAt(state.pieces, twoStep);

    if (
      piece.position.rank === startingRank &&
      isCoordinateInsideBoard(twoStep, state.board) &&
      twoStepPiece === undefined
    ) {
      moves.push(createMove(piece, twoStep));
    }
  }

  for (const fileOffset of [-1, 1]) {
    const target = offsetCoordinate(piece.position, fileOffset, direction);

    if (!isCoordinateInsideBoard(target, state.board)) {
      continue;
    }

    const capturedPiece = findPieceAt(state.pieces, target);
    if (
      capturedPiece !== undefined &&
      capturedPiece.owner !== piece.owner &&
      canCaptureTarget(state, piece, capturedPiece) &&
      !isKingCaptureTarget(capturedPiece, options)
    ) {
      moves.push(...createPawnMoves(piece, target, promotionRank, capturedPiece.id));
      continue;
    }

    if (isEnPassantTarget(state, target)) {
      const enPassantCaptureSquare = offsetCoordinate(target, 0, -direction);
      const enPassantCapturedPiece = findPieceAt(state.pieces, enPassantCaptureSquare);

      if (
        enPassantCapturedPiece !== undefined &&
        enPassantCapturedPiece.owner !== piece.owner &&
        enPassantCapturedPiece.typeId === 'pawn' &&
        canCaptureTarget(state, piece, enPassantCapturedPiece)
      ) {
        moves.push(
          createMove(piece, target, enPassantCapturedPiece.id, undefined, enPassantCaptureSquare),
        );
      }
    }
  }

  return moves;
}

function generateLeaperMoves(
  state: GameState,
  piece: Piece,
  offsets: readonly (readonly [number, number])[],
  options: PieceMoveGenerationOptions,
): readonly Move[] {
  return offsets
    .map(([fileOffset, rankOffset]) => offsetCoordinate(piece.position, fileOffset, rankOffset))
    .flatMap((target) => createLeaperMove(state, piece, target, options));
}

function createLeaperMove(
  state: GameState,
  piece: Piece,
  target: Coordinate,
  options: PieceMoveGenerationOptions,
): readonly Move[] {
  if (!isTargetAvailable(state.pieces, target, piece.owner, state.board)) {
    return [];
  }

  const capturedPiece = findPieceAt(state.pieces, target);
  if (capturedPiece !== undefined && !canCaptureTarget(state, piece, capturedPiece)) {
    return [];
  }

  if (isKingCaptureTarget(capturedPiece, options)) {
    return [];
  }

  return [createMove(piece, target, capturedPiece?.id)];
}

function generateSlidingMoves(
  state: GameState,
  piece: Piece,
  directions: readonly (readonly [number, number])[],
  options: PieceMoveGenerationOptions,
): readonly Move[] {
  const moves: Move[] = [];

  for (const [fileOffset, rankOffset] of directions) {
    let target = offsetCoordinate(piece.position, fileOffset, rankOffset);

    while (isCoordinateInsideBoard(target, state.board)) {
      const occupiedPiece = findPieceAt(state.pieces, target);

      if (occupiedPiece === undefined) {
        moves.push(createMove(piece, target));
        target = offsetCoordinate(target, fileOffset, rankOffset);
        continue;
      }

      if (
        occupiedPiece.owner !== piece.owner &&
        canCaptureTarget(state, piece, occupiedPiece) &&
        !isKingCaptureTarget(occupiedPiece, options)
      ) {
        moves.push(createMove(piece, target, occupiedPiece.id));
      }

      break;
    }
  }

  return moves;
}

function createPawnMoves(
  piece: Piece,
  target: Coordinate,
  promotionRank: number,
  capturePieceId?: string,
): readonly Move[] {
  if (target.rank !== promotionRank) {
    return [createMove(piece, target, capturePieceId)];
  }

  return standardPromotionTypeIds.map((promotionTypeId) =>
    createMove(piece, target, capturePieceId, promotionTypeId),
  );
}

function createMove(
  piece: Piece,
  target: Coordinate,
  capturePieceId?: string,
  promotionTypeId?: string,
  enPassantCaptureSquare?: Coordinate,
): Move {
  return {
    kind: 'move',
    pieceId: piece.id,
    from: piece.position,
    to: target,
    ...(capturePieceId === undefined ? {} : { capturePieceId }),
    ...(promotionTypeId === undefined ? {} : { promotionTypeId: promotionTypeId }),
    ...(enPassantCaptureSquare === undefined ? {} : { enPassantCaptureSquare }),
  };
}

function isEnPassantTarget(state: GameState, target: Coordinate): boolean {
  return (
    state.standard?.enPassantTarget?.file === target.file &&
    state.standard.enPassantTarget.rank === target.rank
  );
}

function getPawnDirection(owner: PlayerId): number {
  return owner === 'black' ? -1 : 1;
}

function getPawnStartingRank(owner: PlayerId): number {
  return owner === 'black' ? 7 : 2;
}

function getPawnPromotionRank(owner: PlayerId, boardRanks: number): number {
  return owner === 'black' ? 1 : boardRanks;
}

function getPieceType(state: GameState, typeId: string): PieceType | undefined {
  return state.pieceTypes?.find((definition) => definition.id === typeId);
}

function isKingCaptureTarget(
  piece: Piece | undefined,
  options: PieceMoveGenerationOptions,
): boolean {
  return piece?.typeId === 'king' && options.includeKingCaptureTargets !== true;
}
