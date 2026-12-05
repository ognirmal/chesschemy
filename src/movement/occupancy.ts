import { isPlayableSquare } from '../core/coordinates.js';
import type { BoardSpec, Coordinate, Piece } from '../core/types.js';

// States are immutable, so one index per piece list stays valid for its lifetime.
const boardIndexes = new WeakMap<readonly Piece[], ReadonlyMap<number, Piece>>();

export function findPieceAt(pieces: readonly Piece[], coordinate: Coordinate): Piece | undefined {
  let index = boardIndexes.get(pieces);
  if (index === undefined) {
    index = new Map(pieces.map((piece) => [squareIndex(piece.position), piece]));
    boardIndexes.set(pieces, index);
  }

  return index.get(squareIndex(coordinate));
}

function squareIndex(coordinate: Coordinate): number {
  return coordinate.rank * 65_536 + coordinate.file;
}

export function isOccupiedByOwner(
  pieces: readonly Piece[],
  coordinate: Coordinate,
  owner: string,
): boolean {
  return findPieceAt(pieces, coordinate)?.owner === owner;
}

export function offsetCoordinate(
  coordinate: Coordinate,
  fileOffset: number,
  rankOffset: number,
): Coordinate {
  return {
    file: coordinate.file + fileOffset,
    rank: coordinate.rank + rankOffset,
  };
}

export function isTargetAvailable(
  pieces: readonly Piece[],
  coordinate: Coordinate,
  owner: string,
  board: BoardSpec,
): boolean {
  return isPlayableSquare(board, coordinate) && !isOccupiedByOwner(pieces, coordinate, owner);
}
