import { canCaptureTarget } from '../abilities/passive-abilities.js';
import { isPlayableSquare, isSameCoordinate } from '../core/coordinates.js';
import type { Coordinate, GameState, Move, Piece, PlayerId } from '../core/types.js';
import { getPieceType, isRoyalPiece } from '../pieces/piece-type.js';
import type { PieceType } from '../pieces/piece-type.js';
import { hasPieceStatus } from '../statuses/status-effect.js';
import type { MoveCandidate, PieceBehaviorContext } from './movement-pattern.js';
import { findPieceAt } from './occupancy.js';

export interface MoveGenerationOptions {
  readonly playerId?: PlayerId;
}

/** Moves that follow piece movement, before legality rules are applied. */
export function generatePseudoLegalMoves(
  state: GameState,
  options: MoveGenerationOptions = {},
): readonly Move[] {
  const playerId = options.playerId ?? state.turn.activePlayer;

  return state.pieces
    .filter((piece) => piece.owner === playerId)
    .flatMap((piece) => generatePseudoLegalMovesForPiece(state, piece));
}

export function generatePseudoLegalMovesForPiece(state: GameState, piece: Piece): readonly Move[] {
  const type = getActingType(state, piece);
  if (type === undefined) {
    return [];
  }

  const keepsRoyals = state.mode.rules?.protectsRoyals !== false;

  return getCandidates(type, { state, piece }).flatMap((candidate) => {
    if (!isPlayableSquare(state.board, candidate.to)) {
      return [];
    }

    const occupant = findPieceAt(state.pieces, candidate.to);
    if (occupant?.owner === piece.owner) {
      return [];
    }

    const target =
      candidate.captureSquare === undefined
        ? occupant
        : findPieceAt(state.pieces, candidate.captureSquare);

    if (target === undefined) {
      return candidate.capture === 'only' ? [] : [createMove(piece, candidate)];
    }

    if (
      candidate.capture === 'never' ||
      target.owner === piece.owner ||
      !canTypeCapture(state, piece, type, target) ||
      (keepsRoyals && isRoyalPiece(state, target))
    ) {
      return [];
    }

    return [createMove(piece, candidate, target.id)];
  });
}

/** Whether `piece` threatens to capture on `square`. */
export function doesPieceAttackSquare(state: GameState, piece: Piece, square: Coordinate): boolean {
  const type = getActingType(state, piece);
  if (type === undefined || type.canCapture === false) {
    return false;
  }

  const context = { state, piece };
  let reaches: boolean;

  if (type.attacksSquare !== undefined) {
    reaches = type.attacksSquare(context, square);
  } else if (type.generateMoves === undefined) {
    reaches = (type.movements ?? []).some(
      (pattern) =>
        pattern.reaches?.(context, square) ??
        pattern.generateTargets(context).some((target) => isSameCoordinate(target, square)),
    );
  } else {
    reaches = type
      .generateMoves(context)
      .some(
        (candidate) =>
          candidate.capture !== 'never' &&
          isSameCoordinate(candidate.captureSquare ?? candidate.to, square),
      );
  }

  if (!reaches) {
    return false;
  }

  const target = findPieceAt(state.pieces, square);
  return (
    target === undefined ||
    target.owner === piece.owner ||
    canTypeCapture(state, piece, type, target)
  );
}

/** The piece type, unless the piece is currently unable to move or attack. */
function getActingType(state: GameState, piece: Piece): PieceType | undefined {
  const type = getPieceType(state, piece.typeId);
  if (
    type === undefined ||
    type.canMove === false ||
    hasPieceStatus(piece, 'frozen') ||
    type.canMovePiece?.({ state, piece }) === false
  ) {
    return undefined;
  }

  return type;
}

function getCandidates(type: PieceType, context: PieceBehaviorContext): readonly MoveCandidate[] {
  return (
    type.generateMoves?.(context) ??
    type.movements?.flatMap((movement) =>
      movement.generateTargets(context).map((to) => ({ to })),
    ) ??
    []
  );
}

function canTypeCapture(state: GameState, piece: Piece, type: PieceType, target: Piece): boolean {
  return (
    type.canCapture !== false &&
    type.canCapturePiece?.({ state, piece }) !== false &&
    canCaptureTarget(state, piece, target)
  );
}

function createMove(piece: Piece, candidate: MoveCandidate, capturePieceId?: string): Move {
  return {
    kind: 'move',
    pieceId: piece.id,
    from: piece.position,
    to: candidate.to,
    ...(capturePieceId === undefined ? {} : { capturePieceId }),
    ...(candidate.promotionTypeId === undefined
      ? {}
      : { promotionTypeId: candidate.promotionTypeId }),
    ...(candidate.captureSquare === undefined ? {} : { captureSquare: candidate.captureSquare }),
  };
}
