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
    (board.blocked === undefined || !getHoles(board.blocked).has(coordinateKey(coordinate)))
  );
}

// Boards never change, so each hole list is indexed once.
const holeIndexes = new WeakMap<readonly Coordinate[], ReadonlySet<string>>();

function getHoles(blocked: readonly Coordinate[]): ReadonlySet<string> {
  let holes = holeIndexes.get(blocked);
  if (holes === undefined) {
    holes = new Set(blocked.map(coordinateKey));
    holeIndexes.set(blocked, holes);
  }

  return holes;
}

export function isSameCoordinate(left: Coordinate, right: Coordinate): boolean {
  return left.file === right.file && left.rank === right.rank;
}
