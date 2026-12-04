import { validateGameState } from '../validation/validate-game-state.js';
import { standardPreset } from '../presets/standard-preset.js';
import type { PieceType } from '../pieces/piece-type.js';
import type {
  BoardDimensions,
  GameState,
  Piece,
  PlayerId,
  RulesetMetadata,
  StandardChessState,
} from './types.js';

export interface CreateGameOptions {
  readonly initialState?: GameState;
  readonly pieceTypes?: readonly PieceType[];
}

export function createGame(options: CreateGameOptions = {}): GameState {
  const baseState = options.initialState ?? standardPreset.createInitialState();
  const state =
    options.pieceTypes === undefined ? baseState : { ...baseState, pieceTypes: options.pieceTypes };

  validateGameState(state);
  return state;
}

export interface CreateCustomGameOptions {
  readonly board: BoardDimensions;
  readonly pieces: readonly Piece[];
  readonly pieceTypes?: readonly PieceType[];
  readonly activePlayer?: PlayerId;
  readonly ruleset: RulesetMetadata;
  readonly standard?: StandardChessState;
  readonly fullMove?: number;
  readonly halfMoveClock?: number;
}

export function createCustomGame(options: CreateCustomGameOptions): GameState {
  const state: GameState = {
    board: options.board,
    pieces: options.pieces,
    ...(options.pieceTypes === undefined ? {} : { pieceTypes: options.pieceTypes }),
    turn: {
      activePlayer: options.activePlayer ?? inferActivePlayer(options.pieces),
      fullMove: options.fullMove ?? 1,
      halfMoveClock: options.halfMoveClock ?? 0,
    },
    ruleset: options.ruleset,
    ...(options.standard === undefined ? {} : { standard: options.standard }),
    history: [],
    result: { kind: 'active' },
  };

  validateGameState(state);
  return state;
}

function inferActivePlayer(pieces: readonly Piece[]): PlayerId {
  return pieces[0]?.owner ?? 'white';
}
