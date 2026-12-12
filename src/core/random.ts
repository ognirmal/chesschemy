/**
 * Seeded randomness. The same seed always gives the same values, on every
 * machine, so games with chance replay exactly. It is not cryptographically
 * secure: a server must keep the seed away from players.
 */
import { ValidationError } from './errors.js';
import type { GameState } from './types.js';

/** Where a game is in its random sequence. Plain JSON, saved with the game. */
export interface RandomState {
  /** An unsigned 32-bit integer. */
  readonly seed: number;
  /** How many values have been taken from the sequence. */
  readonly draws: number;
}

/** A value drawn from a sequence, with the sequence to use for the next draw. */
export interface RandomDraw<T> {
  readonly value: T;
  readonly random: RandomState;
}

/** Draws several values in a row, for code such as a mode setup. */
export interface RandomGenerator {
  /** A whole number from 0 up to, but not including, `bound`. */
  nextInteger(bound: number): number;
  /** A shuffled copy. The input is not changed. */
  shuffle<T>(items: readonly T[]): readonly T[];
  /** The sequence after the draws so far, or undefined when there is no seed. */
  getState(): RandomState | undefined;
}

const RANGE = 0x1_0000_0000;

/** Starts a sequence. A string seed is hashed, so any text can be used. */
export function createRandomState(seed: number | string): RandomState {
  if (typeof seed === 'string') {
    return { seed: hashText(seed), draws: 0 };
  }

  if (!isSeed(seed)) {
    throw new ValidationError(`Seed must be a whole number from 0 to ${String(RANGE - 1)}.`);
  }

  return { seed, draws: 0 };
}

/** A whole number from 0 up to, but not including, `bound`, each equally likely. */
export function drawRandomInteger(random: RandomState, bound: number): RandomDraw<number> {
  if (!Number.isInteger(bound) || bound < 1 || bound > RANGE) {
    throw new ValidationError(`Random bound must be a whole number from 1 to ${String(RANGE)}.`);
  }

  // Values above the last full multiple of `bound` would favor small results.
  const limit = RANGE - (RANGE % bound);
  let draws = random.draws;
  let value: number;
  do {
    value = getValue(random.seed, draws);
    draws += 1;
  } while (value >= limit);

  return { value: value % bound, random: { seed: random.seed, draws } };
}

/** A shuffled copy of `items` (Fisher-Yates). */
export function shuffleRandomly<T>(
  random: RandomState,
  items: readonly T[],
): RandomDraw<readonly T[]> {
  const shuffled = [...items];
  let current = random;

  for (let index = shuffled.length - 1; index > 0; index -= 1) {
    const draw = drawRandomInteger(current, index + 1);
    current = draw.random;
    [shuffled[index], shuffled[draw.value]] = [shuffled[draw.value] as T, shuffled[index] as T];
  }

  return { value: shuffled, random: current };
}

/** A generator over a sequence. Without a seed, the first draw throws. */
export function createRandomGenerator(random: RandomState | undefined): RandomGenerator {
  let current = random;

  const take = <T>(draw: (from: RandomState) => RandomDraw<T>): T => {
    const result = draw(requireRandom(current));
    current = result.random;
    return result.value;
  };

  return {
    nextInteger: (bound) => take((from) => drawRandomInteger(from, bound)),
    shuffle: (items) => take((from) => shuffleRandomly(from, items)),
    getState: () => current,
  };
}

/**
 * Draws inside a game, for effects and custom actions. Use the returned state:
 * drawing from the old one again gives the same value.
 */
export function drawGameRandomInteger(
  state: GameState,
  bound: number,
): { readonly value: number; readonly state: GameState } {
  const { value, random } = drawRandomInteger(requireRandom(state.random), bound);
  return { value, state: { ...state, random } };
}

export function isRandomState(value: unknown): value is RandomState {
  if (typeof value !== 'object' || value === null) {
    return false;
  }

  const { seed, draws } = value as { readonly seed?: unknown; readonly draws?: unknown };
  return (
    typeof seed === 'number' &&
    isSeed(seed) &&
    typeof draws === 'number' &&
    Number.isSafeInteger(draws) &&
    draws >= 0
  );
}

function requireRandom(random: RandomState | undefined): RandomState {
  if (random === undefined) {
    throw new ValidationError(
      'This game uses randomness but has no seed. Pass one to createGame({ seed }).',
    );
  }

  return random;
}

function isSeed(seed: number): boolean {
  return Number.isInteger(seed) && seed >= 0 && seed < RANGE;
}

/** The value at one position of the sequence (SplitMix32). */
function getValue(seed: number, index: number): number {
  let value = (seed + Math.imul(index + 1, 0x9e37_79b9)) >>> 0;
  value = Math.imul(value ^ (value >>> 16), 0x21f0_aaad);
  value = Math.imul(value ^ (value >>> 15), 0x735a_2d97);
  return (value ^ (value >>> 15)) >>> 0;
}

/** FNV-1a, 32 bit. */
function hashText(text: string): number {
  let hash = 0x811c_9dc5;
  for (let index = 0; index < text.length; index += 1) {
    hash = Math.imul(hash ^ text.charCodeAt(index), 0x0100_0193);
  }

  return hash >>> 0;
}
