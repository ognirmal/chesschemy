import type { BoardSpec, Coordinate } from './types.js';

export function coordinateKey(coordinate: Coordinate): string {
  return `${String(coordinate.file)},${String(coordinate.rank)}`;
}

export function isCoordinateInsideBoard(coordinate: Coordinate, board: BoardSpec): boolean {
  return (
    Number.isInteger(coordinate.file) &&
    Number.isInteger(coordinate.rank) &&
    coordinate.file >= 1 &&
    coordinate.file <= board.files &&
    coordinate.rank >= 1 &&
    coordinate.rank <= board.ranks
  );
}

/** Inside the board and not a hole. */
export function isPlayableSquare(board: BoardSpec, coordinate: Coordinate): boolean {
  return (
    isCoordinateInsideBoard(coordinate, board) &&
    board.blocked?.some((hole) => isSameCoordinate(hole, coordinate)) !== true
  );
}

export function isSameCoordinate(left: Coordinate, right: Coordinate): boolean {
  return left.file === right.file && left.rank === right.rank;
}
