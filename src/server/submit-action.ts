import { ChainDepthError, ValidationError } from '../core/errors.js';
import type { Action, GameState, PlayerId } from '../core/types.js';
import { applyAction } from '../rules/apply-action.js';
import { parseAction } from './parse-action.js';

export type SubmitErrorCode =
  'invalid-input' | 'game-over' | 'not-your-turn' | 'stale' | 'illegal' | 'mode-error';

export interface SubmitOptions {
  /** Who is sending the action. Take it from your session, never from the message. */
  readonly playerId: PlayerId;
  /** `state.history.length` the client saw. Rejects double and late submissions. */
  readonly expectedPly?: number;
}

export type SubmitResult =
  | { readonly ok: true; readonly state: GameState; readonly action: Action }
  | { readonly ok: false; readonly code: SubmitErrorCode; readonly reason: string };

/** Who has to act: the player answering a reaction window, else the active player. */
export function getPlayerToAct(state: GameState): PlayerId {
  return state.turn.awaiting?.player ?? state.turn.activePlayer;
}

/**
 * Applies an untrusted action to the server's state. Problems come back as a
 * result, not an exception, and leave the state unchanged.
 */
export function submitAction(
  state: GameState,
  input: unknown,
  options: SubmitOptions,
): SubmitResult {
  const fail = (code: SubmitErrorCode, reason: string): SubmitResult => ({
    ok: false,
    code,
    reason,
  });

  if (state.result.kind !== 'active') {
    return fail('game-over', 'The game has ended.');
  }

  if (options.playerId !== getPlayerToAct(state)) {
    return fail('not-your-turn', 'It is not your turn.');
  }

  if (options.expectedPly !== undefined && options.expectedPly !== state.history.length) {
    return fail('stale', 'The game has moved on. Refresh and try again.');
  }

  const parsed = parseAction(input);
  if (!parsed.ok) {
    return fail('invalid-input', parsed.reason);
  }

  try {
    return { ok: true, state: applyAction(state, parsed.action), action: parsed.action };
  } catch (error) {
    if (error instanceof ChainDepthError) {
      return fail('mode-error', error.message);
    }

    if (error instanceof ValidationError) {
      return fail('illegal', error.message);
    }

    throw error;
  }
}
