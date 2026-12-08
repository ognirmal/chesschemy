import { ValidationError } from '../core/errors.js';
import { getOpponent } from '../core/mode.js';
import type { ValidationResult } from '../core/mode.js';
import type { Action, GameState, Reaction, TurnState } from '../core/types.js';
import { resolveTriggeredAbilities } from '../events/resolve-triggered-abilities.js';
import { getPieceAbilities } from '../abilities/activate-ability.js';
import { canAffordAction, getActionCost, getActionTypes, isGeneratedAction } from './actions.js';
import { toMoveAction } from './apply-move.js';
import { evaluateObjectives } from './objectives.js';
import { getPositionKey } from './position-key.js';
import { endTurn } from './turn-flow.js';
import { findPieceById } from '../movement/occupancy.js';

/** Why this kind of action cannot be taken now, or undefined when it can be tried. */
export function checkActionWindow(state: GameState, action: Action): string | undefined {
  if (state.result.kind !== 'active') {
    return `Cannot ${action.kind === 'ability' ? 'use an ability' : action.kind} after the game has ended.`;
  }

  const reaction = state.turn.awaiting;
  if (reaction !== undefined) {
    return reaction.actionKinds.includes(action.kind)
      ? undefined
      : `Waiting for ${reaction.player} to respond with: ${reaction.actionKinds.join(', ')}.`;
  }

  return canAffordAction(state, action) ? undefined : 'Not enough resources for this action.';
}

export function validateAction(state: GameState, action: Action): ValidationResult {
  const blocked = checkActionWindow(state, action);
  if (blocked !== undefined) {
    return { valid: false, reason: blocked };
  }

  const type = getActionTypes(state).find((candidate) => candidate.kind === action.kind);
  if (type === undefined) {
    return { valid: false, reason: `Unknown action kind: ${action.kind}` };
  }

  const playerId = state.turn.awaiting?.player ?? state.turn.activePlayer;
  if (type.validate !== undefined) {
    return type.validate(state, action, { playerId });
  }

  return isGeneratedAction(state, type, action, playerId)
    ? { valid: true }
    : { valid: false, reason: `Action ${action.kind} is not legal.` };
}

/**
 * The only way a game advances: validate, apply, resolve triggers, settle the
 * turn, then check objectives. A failure at any step leaves the input state as
 * the current one.
 */
export function applyAction(state: GameState, action: Action): GameState {
  const validation = validateAction(state, action);
  if (!validation.valid) {
    throw new ValidationError(validation.reason);
  }

  const type = getActionTypes(state).find((candidate) => candidate.kind === action.kind);
  if (type === undefined) {
    throw new ValidationError(`Unknown action kind: ${action.kind}`);
  }

  const reaction = state.turn.awaiting;
  const playerId = reaction?.player ?? state.turn.activePlayer;
  const input = reaction === undefined ? state : { ...state, turn: closeWindow(state.turn) };
  const resolution = type.apply(input, action, { playerId });

  const record =
    action.kind === 'move' && action.pieceId !== undefined && action.to !== undefined
      ? toMoveAction({ ...action, kind: 'move', pieceId: action.pieceId, to: action.to })
      : action;
  const recorded: GameState = {
    ...resolution.state,
    history: [...state.history, record],
    turn:
      reaction === undefined
        ? payCost(resolution.state.turn, getActionCost(state, action))
        : resolution.state.turn,
  };

  const resolved = resolveTriggeredAbilities(recorded, [
    { kind: 'action:accepted', action: record },
    ...resolution.events,
  ]);

  const decision =
    reaction === undefined ? decide(state, resolved, action) : (reaction.resume ?? 'continue');
  const window = resolved.turn.awaiting;

  if (window !== undefined) {
    return withResult({
      ...resolved,
      turn: { ...resolved.turn, awaiting: { ...window, resume: decision } },
    });
  }

  return withResult(decision === 'end' ? finishTurn(resolved) : resolved);
}

function decide(
  before: GameState,
  after: GameState,
  action: Action,
): NonNullable<Reaction['resume']> {
  if (action.kind === 'pass') {
    return 'end';
  }

  const policy = after.mode.turn?.afterAction?.(after, action);
  if (policy !== undefined) {
    return policy;
  }

  if (action.kind !== 'ability') {
    return 'end';
  }

  const source = findPieceById(before.pieces, action.pieceId);
  const ability =
    source === undefined
      ? undefined
      : getPieceAbilities(before, source).find((candidate) => candidate.id === action.abilityId);

  return ability?.consumesTurn === false ? 'continue' : 'end';
}

function finishTurn(state: GameState): GameState {
  const previousPlayer = state.turn.activePlayer;
  const resolved = resolveTriggeredAbilities(state, [
    { kind: 'turn:ended', previousPlayer, nextPlayer: getOpponent(state, previousPlayer) },
  ]);

  if (resolved.turn.awaiting !== undefined) {
    throw new ValidationError('A reaction window cannot be opened while a turn is ending.');
  }

  const next = endTurn(resolved);
  const key = getPositionKey(next);
  return { ...next, positions: { ...next.positions, [key]: (next.positions[key] ?? 0) + 1 } };
}

function withResult(state: GameState): GameState {
  return { ...state, result: evaluateObjectives(state) };
}

function closeWindow(turn: TurnState): TurnState {
  const { awaiting: _awaiting, ...rest } = turn;
  return rest;
}

function payCost(turn: TurnState, cost: Readonly<Record<string, number>>): TurnState {
  const resources = { ...turn.resources };
  for (const [resource, amount] of Object.entries(cost)) {
    resources[resource] = (resources[resource] ?? 0) - amount;
  }

  return { ...turn, resources, actionsTaken: turn.actionsTaken + 1 };
}
