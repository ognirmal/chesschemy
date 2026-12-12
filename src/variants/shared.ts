import type { Coordinate, GameState, Piece, PlayerId } from '../core/index.js';

export const VARIANT_VERSION = '1.0.0';

/** King-move distance between two squares. */
export function getDistance(left: Coordinate, right: Coordinate): number {
  return Math.max(Math.abs(left.file - right.file), Math.abs(left.rank - right.rank));
}

export function findKing(state: GameState, playerId: PlayerId): Piece | undefined {
  return state.pieces.find((piece) => piece.owner === playerId && piece.typeId === 'king');
}
