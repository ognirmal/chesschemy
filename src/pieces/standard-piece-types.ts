import { isPlayableSquare, isSameCoordinate } from '../core/coordinates.js';
import type { Coordinate } from '../core/types.js';
import type { MoveCandidate, PieceBehaviorContext } from '../movement/movement-pattern.js';
import { leaper, slider, stepper } from '../movement/movement-primitives.js';
import { findPieceAt, offsetCoordinate } from '../movement/occupancy.js';
import type { PieceType } from './piece-type.js';

export const standardPromotionTypeIds: readonly string[] = ['queen', 'rook', 'bishop', 'knight'];

export interface PawnOptions {
  readonly promotionTypeIds?: readonly string[];
  /** Ranks, counted from the owner's side, from which a double step is allowed. */
  readonly doubleStepRanks?: readonly number[];
}

/** The first player of a mode advances up the board, the second one down. */
export function createPawnType(options: PawnOptions = {}): PieceType {
  const promotions = options.promotionTypeIds ?? standardPromotionTypeIds;
  const doubleStepRanks = options.doubleStepRanks ?? [2];

  return {
    id: 'pawn',
    displayName: 'Pawn',
    canMove: true,
    canCapture: true,
    movements: [],
    generateMoves: (context) => generatePawnMoves(context, promotions, doubleStepRanks),
    attacksSquare: ({ state, piece }, square) =>
      square.rank - piece.position.rank === getForward(state.mode.players, piece.owner) &&
      Math.abs(square.file - piece.position.file) === 1,
  };
}

export const standardPieceTypes: readonly PieceType[] = [
  {
    id: 'king',
    displayName: 'King',
    royal: true,
    tags: ['immune'],
    canMove: true,
    canCapture: true,
    movements: [stepper({ directions: 'all' })],
  },
  {
    id: 'queen',
    displayName: 'Queen',
    canMove: true,
    canCapture: true,
    movements: [slider({ directions: 'all' })],
  },
  {
    id: 'rook',
    displayName: 'Rook',
    canMove: true,
    canCapture: true,
    movements: [slider({ directions: 'orthogonal' })],
  },
  {
    id: 'bishop',
    displayName: 'Bishop',
    canMove: true,
    canCapture: true,
    movements: [slider({ directions: 'diagonal' })],
  },
  {
    id: 'knight',
    displayName: 'Knight',
    canMove: true,
    canCapture: true,
    movements: [leaper({ pattern: 'knight' })],
  },
  createPawnType(),
];

function getForward(players: readonly [string, string], owner: string): number {
  return owner === players[1] ? -1 : 1;
}

function generatePawnMoves(
  { state, piece }: PieceBehaviorContext,
  promotions: readonly string[],
  doubleStepRanks: readonly number[],
): readonly MoveCandidate[] {
  const forward = getForward(state.mode.players, piece.owner);
  const relativeRank =
    forward === 1 ? piece.position.rank : state.board.ranks + 1 - piece.position.rank;
  const lastRank = forward === 1 ? state.board.ranks : 1;
  const moves: MoveCandidate[] = [];

  const add = (candidate: MoveCandidate): void => {
    if (candidate.to.rank !== lastRank) {
      moves.push(candidate);
      return;
    }

    for (const promotionTypeId of promotions) {
      moves.push({ ...candidate, promotionTypeId });
    }
  };

  const isFree = (square: Coordinate): boolean =>
    isPlayableSquare(state.board, square) && findPieceAt(state.pieces, square) === undefined;

  const oneStep = offsetCoordinate(piece.position, 0, forward);
  if (isFree(oneStep)) {
    add({ to: oneStep, capture: 'never' });

    const twoStep = offsetCoordinate(piece.position, 0, forward * 2);
    if (doubleStepRanks.includes(relativeRank) && isFree(twoStep)) {
      add({ to: twoStep, capture: 'never' });
    }
  }

  const enPassantTarget = state.data.enPassantTarget as Coordinate | undefined;

  for (const fileOffset of [-1, 1]) {
    const target = offsetCoordinate(piece.position, fileOffset, forward);
    if (!isPlayableSquare(state.board, target)) {
      continue;
    }

    if (findPieceAt(state.pieces, target) !== undefined) {
      add({ to: target, capture: 'only' });
      continue;
    }

    if (enPassantTarget !== undefined && isSameCoordinate(enPassantTarget, target)) {
      const captureSquare = offsetCoordinate(target, 0, -forward);
      if (findPieceAt(state.pieces, captureSquare)?.typeId === 'pawn') {
        add({ to: target, capture: 'only', captureSquare });
      }
    }
  }

  return moves;
}
