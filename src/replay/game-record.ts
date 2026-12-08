import { ValidationError } from '../core/errors.js';
import type { Action } from '../core/types.js';
import { deserializeGame, serializeGame } from '../serialization/serialize-game.js';
import type { DeserializeGameOptions, SerializedGame } from '../serialization/serialize-game.js';
import { createTimelineFromActions, getAllActions, getStateAt } from './timeline.js';
import type { GameTimeline } from './timeline.js';

export const GAME_RECORD_VERSION = 1;

/**
 * A game that can be stored as JSON and replayed anywhere: the starting position
 * (saved with its mode id, version and fingerprint) plus every action. Unlike
 * a plain save it also works for games that began from a FEN or a custom setup.
 */
export interface GameRecord {
  readonly version: number;
  readonly initial: SerializedGame;
  readonly actions: readonly Action[];
  /** How many actions were shown when the record was made. Defaults to all of them. */
  readonly position?: number;
}

export function createGameRecord(timeline: GameTimeline): GameRecord {
  const first = getStateAt(timeline, 0);
  const position = timeline.index;
  return {
    version: GAME_RECORD_VERSION,
    initial: serializeGame(first),
    actions: getAllActions(timeline),
    ...(position === timeline.states.length - 1 ? {} : { position }),
  };
}

/**
 * Rebuilds a timeline by replaying the record. Unknown modes, changed content and
 * illegal actions all throw a `ValidationError`.
 */
export function loadGameRecord(
  record: GameRecord,
  options: DeserializeGameOptions = {},
): GameTimeline {
  if (record.version !== GAME_RECORD_VERSION) {
    throw new ValidationError(`Unsupported game record version: ${String(record.version)}`);
  }

  const initial = deserializeGame(record.initial, options);
  return createTimelineFromActions(initial, record.actions, record.position);
}
