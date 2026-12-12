import { isPlayableSquare, isSameCoordinate } from '../core/coordinates.js';
import type { Coordinate } from '../core/types.js';
import type { DirectionSet, MovementContext, MovementPattern, Offset } from './movement-pattern.js';
import { findPieceAt, offsetCoordinate } from './occupancy.js';

export interface LeaperOptions {
  readonly offsets?: readonly Offset[];
  readonly pattern?: 'knight';
}

export interface SliderOptions {
  readonly directions: DirectionSet | readonly Offset[];
  /** Most squares the piece may travel in one direction. Default: unlimited. */
  readonly maxSteps?: number;
}

export interface StepperOptions {
  readonly directions: DirectionSet | readonly Offset[];
}

const orthogonalDirections: readonly Offset[] = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
];

const diagonalDirections: readonly Offset[] = [
  [1, 1],
  [1, -1],
  [-1, 1],
  [-1, -1],
];

const knightOffsets: readonly Offset[] = [
  [1, 2],
  [2, 1],
  [2, -1],
  [1, -2],
  [-1, -2],
  [-2, -1],
  [-2, 1],
  [-1, 2],
];

export function leaper(options: LeaperOptions): MovementPattern {
  return jumps('leaper', options.pattern === 'knight' ? knightOffsets : (options.offsets ?? []));
}

export function stepper(options: StepperOptions): MovementPattern {
  return jumps('stepper', resolveDirections(options.directions));
}

export function slider(options: SliderOptions): MovementPattern {
  const directions = resolveDirections(options.directions);
  const maxSteps = options.maxSteps ?? Number.POSITIVE_INFINITY;

  const walk = (context: MovementContext, direction: Offset): readonly Coordinate[] => {
    const targets: Coordinate[] = [];
    const [fileOffset, rankOffset] = direction;
    let target = offsetCoordinate(context.piece.position, fileOffset, rankOffset);

    while (targets.length < maxSteps && isPlayableSquare(context.state.board, target)) {
      targets.push(target);

      if (findPieceAt(context.state.pieces, target) !== undefined) {
        break;
      }

      target = offsetCoordinate(target, fileOffset, rankOffset);
    }

    return targets;
  };

  return {
    id: 'slider',
    generateTargets: (context) => directions.flatMap((direction) => walk(context, direction)),
    reaches(context, square) {
      const files = square.file - context.piece.position.file;
      const ranks = square.rank - context.piece.position.rank;

      return directions.some((direction) => {
        const [fileOffset, rankOffset] = direction;
        const steps = fileOffset === 0 ? ranks / rankOffset : files / fileOffset;
        return (
          Number.isInteger(steps) &&
          steps > 0 &&
          files === fileOffset * steps &&
          ranks === rankOffset * steps &&
          walk(context, direction).some((target) => isSameCoordinate(target, square))
        );
      });
    },
  };
}

export function stationary(): MovementPattern {
  return {
    id: 'stationary',
    generateTargets: () => [],
    reaches: () => false,
  };
}

function jumps(id: string, offsets: readonly Offset[]): MovementPattern {
  return {
    id,
    generateTargets: (context) =>
      offsets
        .map(([fileOffset, rankOffset]) =>
          offsetCoordinate(context.piece.position, fileOffset, rankOffset),
        )
        .filter((target) => isPlayableSquare(context.state.board, target)),
    reaches: (context, square) =>
      isPlayableSquare(context.state.board, square) &&
      offsets.some(
        ([fileOffset, rankOffset]) =>
          square.file - context.piece.position.file === fileOffset &&
          square.rank - context.piece.position.rank === rankOffset,
      ),
  };
}

function resolveDirections(directions: DirectionSet | readonly Offset[]): readonly Offset[] {
  if (directions === 'orthogonal') {
    return orthogonalDirections;
  }

  if (directions === 'diagonal') {
    return diagonalDirections;
  }

  if (directions === 'all') {
    return [...orthogonalDirections, ...diagonalDirections];
  }

  return directions;
}
