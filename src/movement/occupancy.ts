import { isPlayableSquare } from '../core/coordinates.js';
import type { BoardSpec, Coordinate, Piece, PlayerId } from '../core/types.js';

/** Lookup tables for one piece list, each built on first use. */
interface PieceIndex {
  bySquare?: ReadonlyMap<number, Piece>;
  byId?: ReadonlyMap<string, Piece>;
  byOwner?: ReadonlyMap<PlayerId, readonly Piece[]>;
}

// States are immutable, so one index per piece list stays valid for its lifetime.
// A changed board is a new list, which gets its own index.
const pieceIndexes = new WeakMap<readonly Piece[], PieceIndex>();

const noPieces: readonly Piece[] = Object.freeze([]);

export function findPieceAt(pieces: readonly Piece[], coordinate: Coordinate): Piece | undefined {
  const index = getIndex(pieces);
  index.bySquare ??= new Map(pieces.map((piece) => [squareIndex(piece.position), piece]));
  return index.bySquare.get(squareIndex(coordinate));
}

export function findPieceById(
  pieces: readonly Piece[],
  pieceId: string | undefined,
): Piece | undefined {
  if (pieceId === undefined) {
    return undefined;
  }

  const index = getIndex(pieces);
  index.byId ??= new Map(pieces.map((piece) => [piece.id, piece]));
  return index.byId.get(pieceId);
}

/** The pieces of one player, in board list order. The result is shared: do not change it. */
export function getOwnedPieces(pieces: readonly Piece[], owner: PlayerId): readonly Piece[] {
  const index = getIndex(pieces);
  index.byOwner ??= groupByOwner(pieces);
  return index.byOwner.get(owner) ?? noPieces;
}

function getIndex(pieces: readonly Piece[]): PieceIndex {
  let index = pieceIndexes.get(pieces);
  if (index === undefined) {
    index = {};
    pieceIndexes.set(pieces, index);
  }

  return index;
}

function groupByOwner(pieces: readonly Piece[]): ReadonlyMap<PlayerId, readonly Piece[]> {
  const groups = new Map<PlayerId, Piece[]>();
  for (const piece of pieces) {
    const group = groups.get(piece.owner);
    if (group === undefined) {
      groups.set(piece.owner, [piece]);
    } else {
      group.push(piece);
    }
  }

  return groups;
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
