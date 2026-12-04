import type { GameState } from '../core/types.js';
import type { PieceType } from '../pieces/piece-type.js';
import { validateGameState } from '../validation/validate-game-state.js';

export const SERIALIZATION_VERSION = 2;

export type SerializableGame = Omit<GameState, 'pieceTypes'>;

export interface SerializedGame {
  readonly version: number;
  readonly state: SerializableGame;
}

export interface DeserializeGameOptions {
  readonly pieceTypes?: readonly PieceType[];
}

export function serializeGame(state: GameState): SerializedGame {
  validateGameState(state);

  const { pieceTypes: _pieceTypes, ...serializableState } = state;
  void _pieceTypes;

  return {
    version: SERIALIZATION_VERSION,
    state: serializableState,
  };
}

export function deserializeGame(
  serialized: SerializedGame,
  options: DeserializeGameOptions = {},
): GameState {
  if (serialized.version !== SERIALIZATION_VERSION) {
    throw new Error(`Unsupported game state version: ${String(serialized.version)}`);
  }

  const state: GameState =
    options.pieceTypes === undefined
      ? serialized.state
      : { ...serialized.state, pieceTypes: options.pieceTypes };

  validateGameState(state);
  return state;
}
