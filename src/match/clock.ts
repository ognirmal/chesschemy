import { ValidationError } from '../core/errors.js';
import type { PlayerId } from '../core/types.js';

export interface TimeControl {
  readonly initialMs: number;
  /** Added after each turn the player completes. */
  readonly incrementMs?: number;
  /** Time at the start of each turn that costs nothing. */
  readonly delayMs?: number;
}

/** A chess clock as plain data. The server supplies the time; nothing reads it here. */
export interface MatchClock {
  readonly control: TimeControl;
  readonly remainingMs: Readonly<Record<PlayerId, number>>;
  /** When the player to act was last started, on the server's millisecond clock. */
  readonly runningSince: number;
}

export function createClock(
  control: TimeControl,
  players: readonly PlayerId[],
  now: number,
): MatchClock {
  if (!isDuration(control.initialMs) || control.initialMs === 0) {
    throw new ValidationError('A time control needs a positive initialMs.');
  }

  if (![control.incrementMs ?? 0, control.delayMs ?? 0].every(isDuration)) {
    throw new ValidationError('incrementMs and delayMs cannot be negative.');
  }

  return {
    control,
    remainingMs: Object.fromEntries(players.map((player) => [player, control.initialMs])),
    runningSince: now,
  };
}

export function isDuration(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0;
}

/** Time the player has left if the clock were stopped at `now`. Never below zero. */
export function getTimeLeft(clock: MatchClock, playerId: PlayerId, now: number): number {
  if (!Number.isFinite(now) || now < clock.runningSince) {
    throw new ValidationError('The time given is before the clock was started.');
  }

  const charged = Math.max(0, now - clock.runningSince - (clock.control.delayMs ?? 0));
  return Math.max(0, (clock.remainingMs[playerId] ?? 0) - charged);
}
