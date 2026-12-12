import {
  applyAbilityEffects,
  getPieceAbilities,
  validateAbilityFor,
} from '../abilities/activate-ability.js';
import { isPlayableSquare, isSameCoordinate } from '../core/coordinates.js';
import { ValidationError } from '../core/errors.js';
import type { ActionType } from '../core/mode.js';
import { stableStringify } from '../core/stable-json.js';
import type {
  AbilityAction,
  Action,
  Coordinate,
  GameState,
  Move,
  PlayerId,
} from '../core/types.js';
import { getChangeEvents } from '../events/change-events.js';
import { performMove, toMoveAction } from './apply-move.js';
import { generateLegalMoves } from './legal-move-generation.js';
import { findPieceById } from '../movement/occupancy.js';

export const moveActionType: ActionType = {
  kind: 'move',
  // Plain actions, without generator details, so clients can send one straight back.
  generate: (state, { playerId }) => generateLegalMoves(state, { playerId }).map(toMoveAction),
  validate: (state, action, { playerId }) =>
    findLegalMove(state, action, playerId) === undefined
      ? { valid: false, reason: 'Move is not legal.' }
      : { valid: true },
  apply: (state, action, { playerId }) => {
    const move = findLegalMove(state, action, playerId);
    if (move === undefined) {
      throw new ValidationError('Move is not legal.');
    }

    return performMove(state, move);
  },
};

export const abilityActionType: ActionType = {
  kind: 'ability',
  generate: (state, { playerId }) => generateAbilityActions(state, playerId),
  validate: (state, action, { playerId }) =>
    validateAbilityFor(state, action as AbilityAction, playerId),
  apply: (state, action, { playerId }) => {
    const validation = validateAbilityFor(state, action as AbilityAction, playerId);
    const source = findPieceById(state.pieces, action.pieceId);
    if (!validation.valid || source === undefined) {
      throw new ValidationError(validation.valid ? 'Unknown piece.' : validation.reason);
    }

    const effected = applyAbilityEffects(state, source, validation.ability, validation.action);
    const next =
      validation.ability.consumesTurn === false
        ? effected
        : {
            ...effected,
            turn: { ...effected.turn, halfMoveClock: effected.turn.halfMoveClock + 1 },
          };

    return {
      state: next,
      events: [
        { kind: 'ability:used', action: validation.action },
        ...getChangeEvents(state, next),
      ],
    };
  },
};

export const passActionType: ActionType = {
  kind: 'pass',
  generate: (state) =>
    state.turn.awaiting?.actionKinds.includes('pass') === true ||
    state.mode.turn?.allowPass === true
      ? [{ kind: 'pass' }]
      : [],
  apply: (state) => ({ state, events: [] }),
};

const builtInActionTypes = [moveActionType, abilityActionType, passActionType];

/** Built-in action types, with the mode's own types replacing or extending them. */
export function getActionTypes(state: GameState): readonly ActionType[] {
  const own = state.mode.actions ?? [];
  return [
    ...builtInActionTypes.filter((type) => !own.some((other) => other.kind === type.kind)),
    ...own,
  ];
}

export function getActionCost(state: GameState, action: Action): Readonly<Record<string, number>> {
  const custom = state.mode.turn?.getCost?.(state, action);
  if (custom !== undefined) {
    return custom;
  }

  if (action.kind === 'ability') {
    const source = findPieceById(state.pieces, action.pieceId);
    const ability =
      source === undefined
        ? undefined
        : getPieceAbilities(state, source).find((candidate) => candidate.id === action.abilityId);
    if (ability?.cost !== undefined) {
      return ability.cost;
    }
  }

  return getActionTypes(state).find((type) => type.kind === action.kind)?.cost ?? {};
}

export function canAffordAction(state: GameState, action: Action): boolean {
  return Object.entries(getActionCost(state, action)).every(
    ([resource, amount]) => (state.turn.resources[resource] ?? 0) >= amount,
  );
}

/** Everything the player who has to act may do right now. */
export function getLegalActions(state: GameState): readonly Action[] {
  if (state.result.kind !== 'active') {
    return [];
  }

  const reaction = state.turn.awaiting;
  const playerId = reaction?.player ?? state.turn.activePlayer;

  return getActionTypes(state)
    .filter((type) => reaction?.actionKinds.includes(type.kind) ?? true)
    .flatMap((type) => type.generate(state, { playerId }))
    .filter((action) => reaction !== undefined || canAffordAction(state, action));
}

/** Whether the player can do anything other than pass. */
export function hasLegalAction(state: GameState, playerId: PlayerId): boolean {
  return getActionTypes(state)
    .filter((type) => type.kind !== 'pass')
    .some((type) =>
      type.generate(state, { playerId }).some((action) => canAffordAction(state, action)),
    );
}

export function isGeneratedAction(
  state: GameState,
  type: ActionType,
  action: Action,
  playerId: PlayerId,
): boolean {
  const wanted = stableStringify(action);
  return type.generate(state, { playerId }).some((other) => stableStringify(other) === wanted);
}

function findLegalMove(state: GameState, action: Action, playerId: PlayerId): Move | undefined {
  const matches = generateLegalMoves(state, { playerId }).filter(
    (move) =>
      move.pieceId === action.pieceId &&
      action.to !== undefined &&
      isSameCoordinate(move.to, action.to) &&
      move.promotionTypeId === action.promotionTypeId &&
      move.castleSide === action.castleSide,
  );

  return matches[0];
}

function generateAbilityActions(state: GameState, playerId: PlayerId): readonly Action[] {
  return state.pieces
    .filter((piece) => piece.owner === playerId)
    .flatMap((piece) =>
      getPieceAbilities(state, piece)
        .filter((ability) => ability.kind === 'active')
        .flatMap((ability) => {
          const targets: (Coordinate | undefined)[] =
            ability.target === undefined ? [undefined] : getPlayableSquares(state);
          if (ability.target?.required === false) {
            targets.push(undefined);
          }

          return targets.flatMap((target) => {
            const input = {
              pieceId: piece.id,
              abilityId: ability.id,
              ...(target === undefined ? {} : { target }),
            };

            try {
              const validation = validateAbilityFor(state, input, playerId);
              return validation.valid ? [validation.action] : [];
            } catch (error) {
              // An effect that cannot apply to this target makes the action illegal.
              if (error instanceof ValidationError) {
                return [];
              }

              throw error;
            }
          });
        }),
    );
}

function getPlayableSquares(state: GameState): Coordinate[] {
  const squares: Coordinate[] = [];

  for (let rank = 1; rank <= state.board.ranks; rank += 1) {
    for (let file = 1; file <= state.board.files; file += 1) {
      if (isPlayableSquare(state.board, { file, rank })) {
        squares.push({ file, rank });
      }
    }
  }

  return squares;
}
