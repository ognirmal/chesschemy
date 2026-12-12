import type { AbilityContext, AbilityDefinition } from '../abilities/ability-definition.js';
import { checkTarget } from '../abilities/target-rules.js';
import { ChainDepthError, ValidationError } from '../core/errors.js';
import type { AbilityAction, Coordinate, GameState, Piece } from '../core/types.js';
import { getPieceType } from '../pieces/piece-type.js';
import { isInCheck } from '../rules/attack-detection.js';
import { hasAbilityCooldown } from '../statuses/status-effect.js';
import { getChangeEvents } from './change-events.js';
import type { GameEvent } from './game-event.js';
import { findPieceById } from '../movement/occupancy.js';

export const DEFAULT_CHAIN_DEPTH_LIMIT = 16;
export const MAX_CHAIN_DEPTH_LIMIT = 64;

interface QueuedEvent {
  readonly event: GameEvent;
  readonly chain: readonly string[];
}

interface Trigger {
  readonly source: Piece;
  readonly ability: AbilityDefinition;
}

/**
 * Resolves triggers first in, first out. For one event they run by priority,
 * active player first, board order, piece id and ability id. Events caused by a
 * trigger join the back of the queue, one level deeper in the chain.
 */
export function resolveTriggeredAbilities(
  state: GameState,
  events: readonly GameEvent[],
): GameState {
  const limit = Math.min(
    state.mode.chainDepthLimit ?? DEFAULT_CHAIN_DEPTH_LIMIT,
    MAX_CHAIN_DEPTH_LIMIT,
  );
  const queue: QueuedEvent[] = events.map((event) => ({ event, chain: [] }));
  let current = state;

  // The queue grows while it is being read; array iteration includes new entries.
  for (const { event, chain } of queue) {
    for (const trigger of collectTriggers(current, event)) {
      const source =
        findPieceById(current.pieces, trigger.source.id) ??
        (isSubject(event, trigger.source) ? trigger.source : undefined);

      if (source === undefined || !shouldResolve(current, source, trigger.ability, event)) {
        continue;
      }

      const nextChain = [...chain, `${source.id}:${trigger.ability.id}`];
      if (nextChain.length > limit) {
        throw new ChainDepthError(limit, nextChain);
      }

      const next = applyTrigger(current, source, trigger.ability, event);
      queue.push(
        ...getChangeEvents(current, next).map((caused) => ({ event: caused, chain: nextChain })),
      );
      current = next;
    }
  }

  return current;
}

function collectTriggers(state: GameState, event: GameEvent): readonly Trigger[] {
  const leaving = getLeavingPiece(event);
  const candidates =
    leaving !== undefined && findPieceById(state.pieces, leaving.id) === undefined
      ? [...state.pieces, leaving]
      : state.pieces;

  return candidates
    .flatMap((source) => {
      const type = getPieceType(state, source.typeId);
      const abilities = type?.getAbilities?.({ state, piece: source }) ?? type?.abilities ?? [];

      return abilities
        .filter(
          (ability) => ability.kind === 'triggered' && shouldResolve(state, source, ability, event),
        )
        .map((ability) => ({ source, ability }));
    })
    .sort((left, right) => compareTriggers(state, left, right));
}

function compareTriggers(state: GameState, left: Trigger, right: Trigger): number {
  const active = state.turn.activePlayer;

  return (
    (left.ability.priority ?? 0) - (right.ability.priority ?? 0) ||
    Number(right.source.owner === active) - Number(left.source.owner === active) ||
    left.source.position.rank - right.source.position.rank ||
    left.source.position.file - right.source.position.file ||
    left.source.id.localeCompare(right.source.id) ||
    left.ability.id.localeCompare(right.ability.id)
  );
}

function getLeavingPiece(event: GameEvent): Piece | undefined {
  return event.kind === 'piece:captured' || event.kind === 'piece:removed'
    ? event.piece
    : undefined;
}

function isSubject(event: GameEvent, piece: Piece): boolean {
  return getLeavingPiece(event)?.id === piece.id;
}

function shouldResolve(
  state: GameState,
  source: Piece,
  ability: AbilityDefinition,
  event: GameEvent,
): boolean {
  if (hasAbilityCooldown(source, ability.id)) {
    return false;
  }

  const context: AbilityContext = { state, source, ability, event };
  return ability.shouldTrigger?.(context) ?? ability.canActivate?.(context) === true;
}

function applyTrigger(
  state: GameState,
  source: Piece,
  ability: AbilityDefinition,
  event: GameEvent,
): GameState {
  const target: Coordinate | undefined = ability.resolveTarget?.({ state, source, ability, event });
  const action: AbilityAction = {
    kind: 'ability',
    pieceId: source.id,
    abilityId: ability.id,
    ...(target === undefined ? {} : { target }),
  };

  const problem = checkTarget(state, source, ability, target, 'Triggered ability');
  if (problem !== undefined) {
    throw new ValidationError(problem);
  }

  const effected = ability.effects.reduce(
    (next, effect) =>
      effect.apply({
        state: next,
        source,
        ability,
        action,
        event,
        ...(target === undefined ? {} : { target }),
      }),
    state,
  );

  if (
    ability.allowsSelfCheck !== true &&
    effected.mode.rules?.protectsRoyals !== false &&
    isInCheck(effected, source.owner)
  ) {
    throw new ValidationError(
      `Triggered ability ${ability.id} would leave ${source.owner}'s king in check.`,
    );
  }

  return effected;
}
