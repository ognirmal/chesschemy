import { ValidationError } from '../core/errors.js';
import type { ModeLibrary } from '../modes/mode-library.js';
import type { GameState } from '../core/types.js';
import { standardMode } from '../modes/standard/standard-mode.js';
import { validateGameState } from '../validation/validate-game-state.js';

export const SERIALIZATION_VERSION = 3;

export type SerializableGame = Omit<GameState, 'mode'>;

export interface SerializedGame {
  readonly version: number;
  readonly mode: {
    readonly id: string;
    readonly version: string;
    /** Present for modes built from JSON: the hash of the content that was played. */
    readonly fingerprint?: string;
  };
  readonly state: SerializableGame;
}

export interface DeserializeGameOptions {
  /** The modes a save may refer to. Standard chess is always known. */
  readonly library?: ModeLibrary;
}

export function serializeGame(state: GameState): SerializedGame {
  validateGameState(state);

  const { mode, ...serializable } = state;

  return {
    version: SERIALIZATION_VERSION,
    mode: {
      id: mode.id,
      version: mode.version,
      ...(mode.fingerprint === undefined ? {} : { fingerprint: mode.fingerprint }),
    },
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

  const { id, version, fingerprint } = serialized.mode;
  const mode =
    options.library?.get(id, version) ??
    (id === standardMode.id && version === standardMode.version ? standardMode : undefined);

  if (mode === undefined) {
    throw new ValidationError(`Unknown game mode: ${id}@${version}. Add it to the mode library.`);
  }

  if (fingerprint !== undefined && fingerprint !== mode.fingerprint) {
    throw new ValidationError(
      `Mode ${id}@${version} does not match the saved game: it was played with content ${fingerprint}, but the registered mode has ${mode.fingerprint ?? 'none'}. A published version must never change.`,
    );
  }

  const state: GameState = { ...serialized.state, mode };
  validateGameState(state);
  return state;
}
