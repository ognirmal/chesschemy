import { evaluateObjectives } from '../rules/objectives.js';
import { getPositionKey } from '../rules/position-key.js';
import { validateGameState } from '../validation/validate-game-state.js';
import type { GameMode, GameSetup } from './mode.js';
import type { GameState } from './types.js';

/** Builds the first state of a game from a mode and a setup, without checks. */
export function buildState(mode: GameMode, setup: GameSetup = mode.setup()): GameState {
  return {
    mode,
    board: mode.board,
    pieces: setup.pieces,
    turn: {
      activePlayer: setup.activePlayer ?? mode.players[0],
      number: setup.turnNumber ?? 1,
      actionsTaken: 0,
      halfMoveClock: setup.halfMoveClock ?? 0,
      resources: { ...mode.turn?.resources },
    },
    data: setup.data ?? {},
    history: [],
    positions: {},
    result: { kind: 'active' },
  };
}

/** Validates a new position, records it and computes whether it is already over. */
export function startState(initial: GameState): GameState {
  validateGameState(initial);
  const started = initial.mode.turn?.startTurn?.(initial) ?? initial;
  const recorded = { ...started, positions: { [getPositionKey(started)]: 1 } };
  return { ...recorded, result: evaluateObjectives(recorded) };
}
