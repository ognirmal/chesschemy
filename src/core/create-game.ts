import { createStandardMode, standardMode } from '../modes/standard/standard-mode.js';
import type { PieceType } from '../pieces/piece-type.js';
import { validateGameState } from '../validation/validate-game-state.js';
import type { GameMode, GameSetup } from './mode.js';
import { createRandomState } from './random.js';
import { buildState, startState } from './state.js';
import type { BoardSpec, CastlingRights, Coordinate, GameState, Piece, PlayerId } from './types.js';

export interface CreateGameOptions {
  /** The mode to play. Defaults to standard chess. */
  readonly mode?: GameMode;
  /** Replaces the mode's own starting setup. */
  readonly setup?: GameSetup;
  /**
   * Seeds the game's randomness. Required by modes that use chance. Use a new,
   * unpredictable seed for every game and keep it away from players.
   */
  readonly seed?: number | string;
  /** Resumes an existing state instead of starting a new game. */
  readonly initialState?: GameState;
}

export function createGame(options: CreateGameOptions = {}): GameState {
  if (options.initialState !== undefined) {
    validateGameState(options.initialState);
    return options.initialState;
  }

  const mode = options.mode ?? standardMode;
  const random = options.seed === undefined ? undefined : createRandomState(options.seed);
  return startState(buildState(mode, options.setup, random));
}

export interface CreateCustomGameOptions {
  readonly board: BoardSpec;
  readonly pieces: readonly Piece[];
  /** Piece types added to the six standard ones. */
  readonly pieceTypes?: readonly PieceType[];
  readonly id?: string;
  readonly version?: string;
  readonly displayName?: string;
  readonly activePlayer?: PlayerId;
  readonly castlingRights?: Readonly<Record<PlayerId, CastlingRights>>;
  readonly enPassantTarget?: Coordinate;
  readonly turnNumber?: number;
  readonly halfMoveClock?: number;
}

/** A game with chess rules (royal kings, checkmate) and your own position and pieces. */
export function createCustomGame(options: CreateCustomGameOptions): GameState {
  const mode = createStandardMode({
    id: options.id ?? 'custom-chess',
    version: options.version ?? '1.0.0',
    displayName: options.displayName ?? 'Custom Chess',
    board: options.board,
    players: inferPlayers(options.pieces),
    pieceTypes: options.pieceTypes ?? [],
    setup: () => ({
      pieces: options.pieces,
      activePlayer: options.activePlayer ?? options.pieces[0]?.owner ?? 'white',
      ...(options.turnNumber === undefined ? {} : { turnNumber: options.turnNumber }),
      ...(options.halfMoveClock === undefined ? {} : { halfMoveClock: options.halfMoveClock }),
      data: {
        castlingRights:
          options.castlingRights ??
          Object.fromEntries(
            inferPlayers(options.pieces).map((player) => [
              player,
              { kingSide: false, queenSide: false },
            ]),
          ),
        ...(options.enPassantTarget === undefined
          ? {}
          : { enPassantTarget: options.enPassantTarget }),
      },
    }),
  });

  return createGame({ mode });
}

function inferPlayers(pieces: readonly Piece[]): readonly [PlayerId, PlayerId] {
  const owners = [...new Set(pieces.map((piece) => piece.owner))];
  const ordered = owners.includes('white') || owners.includes('black') ? [] : owners.sort();
  return [ordered[0] ?? 'white', ordered[1] ?? 'black'];
}
