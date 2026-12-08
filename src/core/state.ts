import { evaluateObjectives } from '../rules/objectives.js';
import { getPositionKey } from '../rules/position-key.js';
import { validateGameState } from '../validation/validate-game-state.js';
import type { GameMode, GameSetup } from './mode.js';
import { createRandomGenerator } from './random.js';
import type { RandomState } from './random.js';
import type { GameState } from './types.js';

/**
 * Builds the first state of a game from a mode and a setup, without checks.
 * Without a setup the mode's own is used, drawing from `random` if it needs to.
 */
export function buildState(mode: GameMode, setup?: GameSetup, random?: RandomState): GameState {
  const generator = createRandomGenerator(random);
  const start = setup ?? mode.setup({ random: generator });
  const sequence = generator.getState();

  return {
    mode,
    board: mode.board,
    pieces: start.pieces,
    turn: {
      activePlayer: start.activePlayer ?? mode.players[0],
      number: start.turnNumber ?? 1,
      actionsTaken: 0,
      halfMoveClock: start.halfMoveClock ?? 0,
      resources: { ...mode.turn?.resources },
    },
    data: start.data ?? {},
    history: [],
    positions: {},
    result: { kind: 'active' },
    ...(sequence === undefined ? {} : { random: sequence }),
  };
}

/** Validates a new position, records it and computes whether it is already over. */
export function startState(initial: GameState): GameState {
  validateGameState(initial);
  const started = initial.mode.turn?.startTurn?.(initial) ?? initial;
  const recorded = { ...started, positions: { [getPositionKey(started)]: 1 } };
  return { ...recorded, result: evaluateObjectives(recorded) };
}
