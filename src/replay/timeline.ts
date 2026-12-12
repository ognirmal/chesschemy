import { ValidationError } from '../core/errors.js';
import type { Action, GameState } from '../core/types.js';
import { applyAction } from '../rules/apply-action.js';
import { replayStates } from './replay.js';

/**
 * A game that can be stepped back and forth. It is an immutable value: every
 * function returns a new timeline and leaves the old one usable.
 *
 * `states[0]` is the start, `states[n]` the state after `n` actions, and `index`
 * is the state being shown. States after `index` can be redone until a new
 * action is recorded, which starts a new line and drops them.
 */
export interface GameTimeline {
  readonly states: readonly GameState[];
  readonly index: number;
}

/** A timeline that starts at `initial`. */
export function createTimeline(initial: GameState): GameTimeline {
  return { states: [initial], index: 0 };
}

/** A timeline built by replaying `actions` from `initial`, shown at `index` (default: the end). */
export function createTimelineFromActions(
  initial: GameState,
  actions: readonly Action[],
  index?: number,
): GameTimeline {
  const states = replayStates(initial, actions);
  return { states, index: clampIndex(states, index ?? states.length - 1, 'index') };
}

/** The state being shown. */
export function getCurrentState(timeline: GameTimeline): GameState {
  return getStateAt(timeline, timeline.index);
}

/** The state after `index` actions. */
export function getStateAt(timeline: GameTimeline, index: number): GameState {
  const state = timeline.states[clampIndex(timeline.states, index, 'index')];
  if (state === undefined) {
    throw new ValidationError('Timeline has no states.');
  }

  return state;
}

/** The actions between the start and the state being shown. */
export function getPlayedActions(timeline: GameTimeline): readonly Action[] {
  return getActionsUpTo(timeline, timeline.index);
}

/** The actions between the start and the last state, including ones that can be redone. */
export function getAllActions(timeline: GameTimeline): readonly Action[] {
  return getActionsUpTo(timeline, timeline.states.length - 1);
}

export function canUndo(timeline: GameTimeline): boolean {
  return timeline.index > 0;
}

export function canRedo(timeline: GameTimeline): boolean {
  return timeline.index < timeline.states.length - 1;
}

/** Plays an action on the current state. Anything that could have been redone is dropped. */
export function recordAction(timeline: GameTimeline, action: Action): GameTimeline {
  const next = applyAction(getCurrentState(timeline), action);
  return {
    states: [...timeline.states.slice(0, timeline.index + 1), next],
    index: timeline.index + 1,
  };
}

/** Goes back `steps` actions (default 1). Throws when there are not that many. */
export function undoAction(timeline: GameTimeline, steps = 1): GameTimeline {
  assertSteps(steps);
  if (steps > timeline.index) {
    throw new ValidationError(
      `Cannot undo ${String(steps)} action(s): only ${String(timeline.index)} played.`,
    );
  }

  return { ...timeline, index: timeline.index - steps };
}

/** Goes forward `steps` actions (default 1). Throws when there are not that many. */
export function redoAction(timeline: GameTimeline, steps = 1): GameTimeline {
  assertSteps(steps);
  const available = timeline.states.length - 1 - timeline.index;
  if (steps > available) {
    throw new ValidationError(
      `Cannot redo ${String(steps)} action(s): only ${String(available)} available.`,
    );
  }

  return { ...timeline, index: timeline.index + steps };
}

/** Shows the state after `index` actions, without changing what can be redone. */
export function jumpToAction(timeline: GameTimeline, index: number): GameTimeline {
  return { ...timeline, index: clampIndex(timeline.states, index, 'index') };
}

function getActionsUpTo(timeline: GameTimeline, index: number): readonly Action[] {
  const first = timeline.states[0];
  const state = getStateAt(timeline, index);
  return state.history.slice(first?.history.length ?? 0);
}

function clampIndex(states: readonly GameState[], index: number, name: string): number {
  if (!Number.isInteger(index) || index < 0 || index >= states.length) {
    throw new ValidationError(
      `Timeline ${name} ${String(index)} is outside 0..${String(states.length - 1)}.`,
    );
  }

  return index;
}

function assertSteps(steps: number): void {
  if (!Number.isInteger(steps) || steps < 1) {
    throw new ValidationError(`Steps must be a positive whole number, got ${String(steps)}.`);
  }
}
