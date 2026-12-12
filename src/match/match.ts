import { ValidationError } from '../core/errors.js';
import { getOpponent } from '../core/mode.js';
import type { DrawClaim } from '../core/mode.js';
import type { GameResult, GameState, PlayerId } from '../core/types.js';
import { getPositionKey } from '../rules/position-key.js';
import { getPlayerToAct, submitAction } from '../server/submit-action.js';
import type { SubmitErrorCode, SubmitOptions } from '../server/submit-action.js';
import { createClock, getTimeLeft } from './clock.js';
import type { MatchClock, TimeControl } from './clock.js';

export interface DrawOffer {
  readonly by: PlayerId;
  /** How many actions had been played when the draw was offered. */
  readonly ply: number;
}

/**
 * A game between two people: the position plus what is not on the board, such as
 * clocks and resignation. It is immutable JSON-friendly data like the state.
 */
export interface Match {
  readonly game: GameState;
  readonly clock?: MatchClock;
  readonly drawOffer?: DrawOffer;
  /** Also covers endings the board cannot show: resignation, time and agreement. */
  readonly result: GameResult;
}

export interface CreateMatchOptions {
  readonly timeControl?: TimeControl;
  /** Required with a time control: the server's time in milliseconds. */
  readonly now?: number;
}

export interface MatchTimeOptions {
  /** The server's time in milliseconds. Required when the match has a clock. */
  readonly now?: number;
}

export type MatchActionResult =
  | { readonly ok: true; readonly match: Match }
  | {
      readonly ok: false;
      readonly code: SubmitErrorCode | 'time-expired';
      readonly reason: string;
      /** Store this: it differs from the input when the flag fell. */
      readonly match: Match;
    };

export function createMatch(game: GameState, options: CreateMatchOptions = {}): Match {
  const { timeControl, now } = options;
  if (timeControl === undefined) {
    return { game, result: game.result };
  }

  return {
    game,
    clock: createClock(timeControl, game.mode.players, requireNow(now)),
    result: game.result,
  };
}

/** Plays an untrusted action, charging the clock. See `submitAction`. */
export function playMatchAction(
  match: Match,
  input: unknown,
  options: SubmitOptions & MatchTimeOptions,
): MatchActionResult {
  if (match.result.kind !== 'active') {
    return { ok: false, code: 'game-over', reason: 'The match has ended.', match };
  }

  const timed = flagTimeout(match, options);
  if (timed.result.kind !== 'active') {
    return { ok: false, code: 'time-expired', reason: 'Time has run out.', match: timed };
  }

  const submitted = submitAction(match.game, input, options);
  if (!submitted.ok) {
    return { ok: false, code: submitted.code, reason: submitted.reason, match };
  }

  const game = submitted.state;
  const mover = match.game.turn.activePlayer;
  const turnPassed = game.turn.activePlayer !== mover;
  const over = game.result.kind !== 'active';
  let { clock } = match;

  if (clock !== undefined) {
    const actor = getPlayerToAct(match.game);
    const now = requireNow(options.now);
    if (over || getPlayerToAct(game) !== actor) {
      clock = chargeTime(clock, actor, now);
    }

    const increment = clock.control.incrementMs ?? 0;
    if (turnPassed && increment > 0) {
      clock = {
        ...clock,
        remainingMs: {
          ...clock.remainingMs,
          [mover]: (clock.remainingMs[mover] ?? 0) + increment,
        },
      };
    }
  }

  // Moving instead of accepting declines the opponent's offer.
  const { drawOffer, ...rest } = match;
  const keepOffer = drawOffer?.by === options.playerId && !over;

  return {
    ok: true,
    match: {
      ...rest,
      game,
      result: game.result,
      ...(clock === undefined ? {} : { clock }),
      ...(keepOffer ? { drawOffer } : {}),
    },
  };
}

/**
 * Ends the match if the player to act has no time left. Call it from a server
 * timer; otherwise it returns the match unchanged.
 */
export function flagTimeout(match: Match, options: MatchTimeOptions): Match {
  const { clock, game } = match;
  if (clock === undefined || match.result.kind !== 'active') {
    return match;
  }

  const flagged = getPlayerToAct(game);
  if (getTimeLeft(clock, flagged, requireNow(options.now)) > 0) {
    return match;
  }

  const opponent = getOpponent(game, flagged);
  const canWin = game.mode.rules?.canStillWin?.(game, opponent) ?? true;

  return endMatch(
    { ...match, clock: { ...clock, remainingMs: { ...clock.remainingMs, [flagged]: 0 } } },
    canWin
      ? { kind: 'won', winner: opponent, reason: 'timeout' }
      : { kind: 'draw', reason: 'timeout-without-winning-material' },
  );
}

/** The time a player has left at `now`, or `undefined` when the match has no clock. */
export function getRemainingTime(
  match: Match,
  playerId: PlayerId,
  options: MatchTimeOptions,
): number | undefined {
  const { clock } = match;
  if (clock === undefined) {
    return undefined;
  }

  return match.result.kind === 'active' && playerId === getPlayerToAct(match.game)
    ? getTimeLeft(clock, playerId, requireNow(options.now))
    : (clock.remainingMs[playerId] ?? 0);
}

// Each command below returns the timed-out match, ignoring the command, when the
// flag had already fallen.

export function resign(match: Match, playerId: PlayerId, options: MatchTimeOptions = {}): Match {
  return command(match, playerId, options, (current) =>
    stop(current, options, {
      kind: 'won',
      winner: getOpponent(current.game, playerId),
      reason: 'resignation',
    }),
  );
}

export function offerDraw(match: Match, playerId: PlayerId, options: MatchTimeOptions = {}): Match {
  return command(match, playerId, options, (current) => {
    if (current.drawOffer !== undefined) {
      throw new ValidationError('A draw has already been offered.');
    }

    return { ...current, drawOffer: { by: playerId, ply: current.game.history.length } };
  });
}

export function acceptDraw(
  match: Match,
  playerId: PlayerId,
  options: MatchTimeOptions = {},
): Match {
  return command(match, playerId, options, (current) => {
    requireOfferFromOpponent(current, playerId);
    return stop(current, options, { kind: 'draw', reason: 'agreement' });
  });
}

export function declineDraw(
  match: Match,
  playerId: PlayerId,
  options: MatchTimeOptions = {},
): Match {
  return command(match, playerId, options, (current) => {
    requireOfferFromOpponent(current, playerId);
    const { drawOffer: _declined, ...rest } = current;
    return rest;
  });
}

/** Claims a draw in a mode that leaves it to the players (`drawClaims`). */
export function claimDraw(
  match: Match,
  playerId: PlayerId,
  claim: DrawClaim,
  options: MatchTimeOptions = {},
): Match {
  return command(match, playerId, options, (current) => {
    const { game } = current;
    if (game.mode.drawClaims?.includes(claim) !== true) {
      throw new ValidationError(`This mode has no ${claim} claim.`);
    }

    if (getPlayerToAct(game) !== playerId) {
      throw new ValidationError('A draw can only be claimed on your own turn.');
    }

    const reached =
      claim === 'fifty-move-rule'
        ? game.turn.halfMoveClock >= 100
        : game.turn.actionsTaken === 0 && (game.positions[getPositionKey(game)] ?? 0) >= 3;
    if (!reached) {
      throw new ValidationError(`The position does not allow a ${claim} claim.`);
    }

    return stop(current, options, { kind: 'draw', reason: claim });
  });
}

function command(
  match: Match,
  playerId: PlayerId,
  options: MatchTimeOptions,
  run: (current: Match) => Match,
): Match {
  if (!match.game.mode.players.includes(playerId)) {
    throw new ValidationError(`Unknown player: ${playerId}`);
  }

  if (match.result.kind !== 'active') {
    throw new ValidationError('The match has ended.');
  }

  const current = flagTimeout(match, options);
  return current.result.kind === 'active' ? run(current) : current;
}

function requireOfferFromOpponent(match: Match, playerId: PlayerId): void {
  if (match.drawOffer === undefined || match.drawOffer.by === playerId) {
    throw new ValidationError('There is no draw offer to answer.');
  }
}

/** Stops the clock where it is and records the result. */
function stop(match: Match, options: MatchTimeOptions, result: GameResult): Match {
  const { clock } = match;
  return endMatch(
    clock === undefined
      ? match
      : { ...match, clock: chargeTime(clock, getPlayerToAct(match.game), requireNow(options.now)) },
    result,
  );
}

function endMatch(match: Match, result: GameResult): Match {
  const { drawOffer: _expired, ...rest } = match;
  return { ...rest, result };
}

function chargeTime(clock: MatchClock, playerId: PlayerId, now: number): MatchClock {
  return {
    ...clock,
    remainingMs: { ...clock.remainingMs, [playerId]: getTimeLeft(clock, playerId, now) },
    runningSince: now,
  };
}

function requireNow(now: number | undefined): number {
  if (now === undefined || !Number.isFinite(now)) {
    throw new ValidationError('A match with a clock needs the current time as `now`.');
  }

  return now;
}
