import type {
  CastlingRights,
  CastlingSide,
  Coordinate,
  GameState,
  PlayerId,
} from '../../core/types.js';

/** The mode data kept by chess-like modes. */
export interface StandardData {
  readonly castlingRights?: Readonly<Record<PlayerId, CastlingRights>>;
  readonly enPassantTarget?: Coordinate;
  /** Rook files per player when they are not the corners, as in Chess960. */
  readonly castlingFiles?: Readonly<Record<PlayerId, Readonly<Record<CastlingSide, number>>>>;
}

export function getStandardData(state: GameState): StandardData {
  return state.data;
}

/** The rank a player's pieces start on: the first player at the bottom. */
export function getHomeRank(state: GameState, playerId: PlayerId): number {
  return playerId === state.mode.players[1] ? state.board.ranks : 1;
}

export function getForwardDirection(state: GameState, playerId: PlayerId): 1 | -1 {
  return playerId === state.mode.players[1] ? -1 : 1;
}
