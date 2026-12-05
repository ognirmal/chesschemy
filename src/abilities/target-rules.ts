import { isPlayableSquare, isSameCoordinate } from '../core/coordinates.js';
import type { AbilityAction, Coordinate, GameState, Piece } from '../core/types.js';
import { findPieceAt } from '../movement/occupancy.js';
import type {
  AbilityDefinition,
  AbilityTargetOccupancy,
  AbilityTargetRules,
} from './ability-definition.js';

/** Returns why `target` breaks the ability's target rules, or undefined if it is fine. */
export function checkTarget(
  state: GameState,
  source: Piece,
  ability: AbilityDefinition,
  target: Coordinate | undefined,
  label: 'Ability' | 'Triggered ability',
): string | undefined {
  const rules = ability.target;
  const name = `${label.toLowerCase()} ${ability.id}`;

  if (target === undefined) {
    return rules === undefined || rules.required === false
      ? undefined
      : `${label} ${ability.id} requires a target.`;
  }

  if (!isPlayableSquare(state.board, target)) {
    return `Target is outside the board: ${String(target.file)},${String(target.rank)}`;
  }

  if (rules === undefined) {
    return undefined;
  }

  if (rules.includeSelf !== true && isSameCoordinate(source.position, target)) {
    return `${label} ${ability.id} cannot target its source square.`;
  }

  if (rules.range !== undefined && getDistance(source.position, target, rules) > rules.range) {
    return `Target is out of range for ${name}.`;
  }

  const occupancy = rules.occupancy ?? 'any';
  if (!matchesOccupancy(occupancy, source, findPieceAt(state.pieces, target))) {
    return `Target does not satisfy ${occupancy} occupancy for ${name}.`;
  }

  const action: AbilityAction = {
    kind: 'ability',
    pieceId: source.id,
    abilityId: ability.id,
    target,
  };

  return rules.validate?.({ state, source, ability, action, target }) === false
    ? `Target is invalid for ${name}.`
    : undefined;
}

function matchesOccupancy(
  occupancy: AbilityTargetOccupancy,
  source: Piece,
  target: Piece | undefined,
): boolean {
  switch (occupancy) {
    case 'any':
      return true;
    case 'empty':
      return target === undefined;
    case 'occupied':
      return target !== undefined;
    case 'enemy':
      return target !== undefined && target.owner !== source.owner;
    case 'friendly':
      return target?.owner === source.owner;
  }
}

function getDistance(source: Coordinate, target: Coordinate, rules: AbilityTargetRules): number {
  const files = Math.abs(target.file - source.file);
  const ranks = Math.abs(target.rank - source.rank);
  return rules.distance === 'manhattan' ? files + ranks : Math.max(files, ranks);
}
