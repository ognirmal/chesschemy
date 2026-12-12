import { ValidationError } from '../core/errors.js';
import type { GameResult, PlayerId } from '../core/types.js';
import { isJsonObject } from '../validation/json-values.js';
import { deserializeGame, serializeGame } from '../serialization/serialize-game.js';
import type { DeserializeGameOptions, SerializedGame } from '../serialization/serialize-game.js';
import { isDuration } from './clock.js';
import type { MatchClock } from './clock.js';
import type { DrawOffer, Match } from './match.js';

export const MATCH_VERSION = 1;

export interface SerializedMatch {
  readonly version: number;
  readonly game: SerializedGame;
  readonly clock?: MatchClock;
  readonly drawOffer?: DrawOffer;
  readonly result: GameResult;
}

/** A match as JSON for server storage. It holds the whole game: do not send it to players. */
export function serializeMatch(match: Match): SerializedMatch {
  const { game, ...rest } = match;
  return { version: MATCH_VERSION, game: serializeGame(game), ...rest };
}

export function deserializeMatch(
  serialized: SerializedMatch,
  options: DeserializeGameOptions = {},
): Match {
  if (serialized.version !== MATCH_VERSION) {
    throw new ValidationError(`Unsupported match version: ${String(serialized.version)}`);
  }

  const game = deserializeGame(serialized.game, options);
  // Stored data may be damaged in any way, so nothing below assumes its shape.
  const { clock, drawOffer, result } = serialized as Partial<SerializedMatch>;
  const players = game.mode.players;

  if (
    clock !== undefined &&
    !(
      isJsonObject(clock) &&
      isJsonObject(clock.control) &&
      isJsonObject(clock.remainingMs) &&
      isDuration(clock.control.initialMs) &&
      Number.isFinite(clock.runningSince) &&
      players.every((player) => isDuration(clock.remainingMs[player]))
    )
  ) {
    throw new ValidationError('The saved match clock is damaged.');
  }

  if (drawOffer !== undefined && !players.includes(drawOffer.by)) {
    throw new ValidationError('The saved draw offer is from an unknown player.');
  }

  if (!isJsonObject(result) || !isResult(result, players)) {
    throw new ValidationError('The saved match result is damaged.');
  }

  return {
    game,
    result: result,
    ...(clock === undefined ? {} : { clock }),
    ...(drawOffer === undefined ? {} : { drawOffer }),
  };
}

function isResult(result: GameResult, players: readonly PlayerId[]): boolean {
  const { kind, winner, reason } = result as {
    kind?: unknown;
    winner?: unknown;
    reason?: unknown;
  };

  if (kind === 'active') {
    return true;
  }

  return (
    typeof reason === 'string' &&
    (kind === 'draw' || (kind === 'won' && players.includes(winner as PlayerId)))
  );
}
