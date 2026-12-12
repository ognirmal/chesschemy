import { ValidationError } from '../core/errors.js';
import type { AbilityAction, Coordinate, GameState, Piece, PlayerId } from '../core/types.js';
import { getPieceType } from '../pieces/piece-type.js';
import { applyAction, checkActionWindow } from '../rules/apply-action.js';
import { isInCheck } from '../rules/attack-detection.js';
import { hasAbilityCooldown, hasPieceStatus } from '../statuses/status-effect.js';
import type { AbilityDefinition } from './ability-definition.js';
import { checkTarget } from './target-rules.js';
import { findPieceById } from '../movement/occupancy.js';

export interface AbilityInput {
  readonly pieceId: string;
  readonly abilityId: string;
  readonly target?: Coordinate;
}

export type AbilityValidationResult =
  | { readonly valid: true; readonly action: AbilityAction; readonly ability: AbilityDefinition }
  | { readonly valid: false; readonly reason: string };

export function validateAbility(state: GameState, input: AbilityInput): AbilityValidationResult {
  const action = toAbilityAction(input);
  const reason = checkActionWindow(state, action);

  return reason === undefined
    ? validateAbilityFor(state, input, state.turn.awaiting?.player ?? state.turn.activePlayer)
    : { valid: false, reason };
}

export function activateAbility(state: GameState, input: AbilityInput): GameState {
  const validation = validateAbility(state, input);

  if (!validation.valid) {
    throw new ValidationError(validation.reason);
  }

  return applyAction(state, validation.action);
}

/** Checks the ability itself, for the player who is allowed to act now. */
export function validateAbilityFor(
  state: GameState,
  input: AbilityInput,
  playerId: PlayerId,
): AbilityValidationResult {
  const fail = (reason: string): AbilityValidationResult => ({ valid: false, reason });

  const source = findPieceById(state.pieces, input.pieceId);
  if (source === undefined) {
    return fail(`Unknown piece: ${input.pieceId}`);
  }

  if (source.owner !== playerId) {
    return fail(`Piece ${input.pieceId} does not belong to the active player.`);
  }

  if (getPieceType(state, source.typeId) === undefined) {
    return fail(`Unknown piece type: ${source.typeId}`);
  }

  const ability = getPieceAbilities(state, source).find(
    (candidate) => candidate.id === input.abilityId,
  );
  if (ability === undefined) {
    return fail(`Piece ${input.pieceId} does not have ability: ${input.abilityId}`);
  }

  if (ability.kind !== 'active') {
    return fail(`Ability ${input.abilityId} is not active.`);
  }

  if (hasPieceStatus(source, 'frozen')) {
    return fail(`Piece ${input.pieceId} is frozen.`);
  }

  if (hasAbilityCooldown(source, ability.id)) {
    return fail(`Ability ${input.abilityId} is on cooldown.`);
  }

  const problem = checkTarget(state, source, ability, input.target, 'Ability');
  if (problem !== undefined) {
    return fail(problem);
  }

  const action = toAbilityAction(input);
  const context = {
    state,
    source,
    ability,
    action,
    ...(input.target === undefined ? {} : { target: input.target }),
  };
  if (ability.canActivate?.(context) === false) {
    return fail(`Ability ${input.abilityId} cannot be activated.`);
  }

  const effected = applyAbilityEffects(state, source, ability, action);
  if (
    ability.allowsSelfCheck !== true &&
    state.mode.rules?.protectsRoyals !== false &&
    isInCheck(effected, source.owner)
  ) {
    return fail(`Ability ${input.abilityId} would leave ${source.owner}'s king in check.`);
  }

  return { valid: true, action, ability };
}

export function applyAbilityEffects(
  state: GameState,
  source: Piece,
  ability: AbilityDefinition,
  action: AbilityAction,
): GameState {
  return ability.effects.reduce(
    (next, effect) =>
      effect.apply({
        state: next,
        source,
        ability,
        action,
        ...(action.target === undefined ? {} : { target: action.target }),
      }),
    state,
  );
}

export function getPieceAbilities(state: GameState, source: Piece): readonly AbilityDefinition[] {
  const type = getPieceType(state, source.typeId);
  return type?.getAbilities?.({ state, piece: source }) ?? type?.abilities ?? [];
}

function toAbilityAction(input: AbilityInput): AbilityAction {
  return {
    kind: 'ability',
    pieceId: input.pieceId,
    abilityId: input.abilityId,
    ...(input.target === undefined ? {} : { target: input.target }),
  };
}
