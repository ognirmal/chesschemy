import { ValidationError } from '../core/errors.js';
import type { GameMode } from '../core/mode.js';
import type { GameState } from '../core/types.js';
import { standardMode } from '../modes/standard/standard-mode.js';
import { validateGameState } from '../validation/validate-game-state.js';

export const SERIALIZATION_VERSION = 3;

export type SerializableGame = Omit<GameState, 'mode'>;

export interface SerializedGame {
  readonly version: number;
  readonly mode: { readonly id: string; readonly version: string };
  readonly state: SerializableGame;
}

export interface DeserializeGameOptions {
  /** Modes a save may refer to. Standard chess is always known. */
  readonly modes?: readonly GameMode[];
}

export function serializeGame(state: GameState): SerializedGame {
  validateGameState(state);

  const { mode, ...serializable } = state;

  return {
    version: SERIALIZATION_VERSION,
    mode: { id: mode.id, version: mode.version },
    state: serializable,
  };
}

export function deserializeGame(
  serialized: SerializedGame,
  options: DeserializeGameOptions = {},
): GameState {
  if (serialized.version !== SERIALIZATION_VERSION) {
    throw new ValidationError(`Unsupported game state version: ${String(serialized.version)}`);
  }

  const { id, version } = serialized.mode;
  const mode = [...(options.modes ?? []), standardMode].find(
    (candidate) => candidate.id === id && candidate.version === version,
  );

  if (mode === undefined) {
    throw new ValidationError(`Unknown game mode: ${id}@${version}. Pass it in options.modes.`);
  }

  const state: GameState = { ...serialized.state, mode };
  validateGameState(state);
  return state;
}
