import { getOpponent, ValidationError } from '../core/index.js';
import type { GameMode, GameState, Objective, PlayerId } from '../core/index.js';
import { createStandardMode, createStandardSetup, standardRules } from '../modes/index.js';
import { isInCheck } from '../rules/index.js';
import { VARIANT_VERSION } from './shared.js';

const CHECKS_TO_WIN = 3;

/** How many times this player has given check. */
export function getChecksGiven(state: GameState, playerId: PlayerId): number {
  const checks = state.data.checks as Readonly<Record<string, number>> | undefined;
  return checks?.[playerId] ?? 0;
}

const threeChecks: Objective = {
  id: 'three-check',
  check: (state) => {
    const winner = state.mode.players.find(
      (playerId) => getChecksGiven(state, playerId) >= CHECKS_TO_WIN,
    );
    return winner === undefined ? undefined : { kind: 'won', winner, reason: 'three-check' };
  },
};

/** Standard chess, also won by giving check three times. */
export const threeCheckMode: GameMode = createStandardMode({
  id: 'three-check',
  version: VARIANT_VERSION,
  displayName: 'Three-check',
  objectives: [threeChecks],
  setup: () => {
    const setup = createStandardSetup();
    return { ...setup, data: { ...setup.data, checks: { white: 0, black: 0 } } };
  },
  rules: {
    ...standardRules,
    afterMove: (previous, move, next) => {
      const mover = previous.pieces.find((piece) => piece.id === move.pieceId);
      if (mover === undefined || !isInCheck(next, getOpponent(next, mover.owner))) {
        return next;
      }

      const checks = {
        ...(next.data.checks as Readonly<Record<string, number>> | undefined),
        [mover.owner]: getChecksGiven(next, mover.owner) + 1,
      };
      return { ...next, data: { ...next.data, checks } };
    },
    validateState: (state) => {
      standardRules.validateState?.(state);

      for (const playerId of state.mode.players) {
        const count = getChecksGiven(state, playerId);
        if (!Number.isInteger(count) || count < 0 || count > CHECKS_TO_WIN) {
          throw new ValidationError(`Check count for ${playerId} must be from 0 to 3.`);
        }
      }
    },
  },
});
