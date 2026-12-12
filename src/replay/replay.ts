import { ValidationError } from '../core/errors.js';
import type { Action, GameState } from '../core/types.js';
import { applyAction } from '../rules/apply-action.js';

/**
 * Every state of a game: the start, then one state after each action. The result
 * always has `actions.length + 1` entries. A bad action throws a `ValidationError`
 * that names its position, so a broken replay is easy to find.
 */
export function replayStates(initial: GameState, actions: readonly Action[]): readonly GameState[] {
  const states: GameState[] = [initial];
  let current = initial;

  for (const [index, action] of actions.entries()) {
    try {
      current = applyAction(current, action);
    } catch (error) {
      if (error instanceof ValidationError) {
        throw new ValidationError(
          `Replay failed at action ${String(index + 1)} of ${String(actions.length)} (${action.kind}): ${error.message}`,
        );
      }

      throw error;
    }

    states.push(current);
  }

  return states;
}

/** The state reached by applying `actions` to `initial`, in order. */
export function replayActions(initial: GameState, actions: readonly Action[]): GameState {
  return replayStates(initial, actions).at(-1) ?? initial;
}
