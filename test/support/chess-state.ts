import { buildState } from '../../src/core/index.js';
import { createStandardMode } from '../../src/modes/index.js';
import type {
  CastlingRights,
  Coordinate,
  GameState,
  Piece,
  PieceType,
  PlayerId,
} from '../../src/index.js';

export interface ChessStateOptions {
  readonly pieces: readonly Piece[];
  readonly pieceTypes?: readonly PieceType[];
  readonly activePlayer?: PlayerId;
  readonly castlingRights?: Partial<Record<PlayerId, CastlingRights>> | undefined;
  readonly enPassantTarget?: Coordinate | undefined;
  readonly players?: readonly [PlayerId, PlayerId];
  readonly halfMoveClock?: number | undefined;
  readonly turnNumber?: number | undefined;
}

const none: CastlingRights = { kingSide: false, queenSide: false };

/** A hand-built chess position. It is not validated, so tests can build broken ones. */
export function chessState(options: ChessStateOptions): GameState {
  const players = options.players ?? ['white', 'black'];
  const mode = createStandardMode({
    id: 'test-chess',
    players,
    pieceTypes: options.pieceTypes ?? [],
  });

  return buildState(mode, {
    pieces: options.pieces,
    activePlayer: options.activePlayer ?? players[0],
    halfMoveClock: options.halfMoveClock ?? 0,
    turnNumber: options.turnNumber ?? 1,
    data: {
      castlingRights: Object.fromEntries(
        players.map((player) => [player, options.castlingRights?.[player] ?? none]),
      ),
      ...(options.enPassantTarget === undefined
        ? {}
        : { enPassantTarget: options.enPassantTarget }),
    },
  });
}
