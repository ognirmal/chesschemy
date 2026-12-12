import { getOpponent } from '../core/mode.js';
import { getEventPiece } from '../events/event-targets.js';
import type { EventPieceRole } from '../events/event-targets.js';
import { hasPieceStatus } from '../statuses/status-effect.js';
import type { AbilityContext } from './ability-definition.js';
import { findPieceById } from '../movement/occupancy.js';

/** A pure yes-or-no question about the state an ability is used in. */
export type Condition = (context: AbilityContext) => boolean;

/** True when every condition holds. With no conditions it is always true. */
export function allOf(...conditions: readonly Condition[]): Condition {
  return (context) => conditions.every((condition) => condition(context));
}

/** True when at least one condition holds. With no conditions it is never true. */
export function anyOf(...conditions: readonly Condition[]): Condition {
  return (context) => conditions.some((condition) => condition(context));
}

export function negate(condition: Condition): Condition {
  return (context) => !condition(context);
}

/** The source piece carries the status. */
export function hasSourceStatus(statusId: string): Condition {
  return ({ source, state }) =>
    hasPieceStatus(findPieceById(state.pieces, source.id) ?? source, statusId);
}

/** The current turn has at least `atLeast` of the resource (default 1). */
export function hasResource(resource: string, atLeast = 1): Condition {
  return ({ state }) => (state.turn.resources[resource] ?? 0) >= atLeast;
}

/** It is the turn of the source's owner (`own`) or of the other player (`enemy`). */
export function isTurnOf(side: 'own' | 'enemy'): Condition {
  return ({ state, source }) =>
    state.turn.activePlayer === (side === 'own' ? source.owner : getOpponent(state, source.owner));
}

export interface EventPieceMatch {
  /** The piece the event is about, or the piece that captured. */
  readonly role: EventPieceRole;
  /** Whose piece it must be, seen from the source. */
  readonly owner?: 'own' | 'enemy';
  /** Allowed piece type ids. */
  readonly types?: readonly string[];
  /** Whether the piece must be (true) or must not be (false) the source itself. */
  readonly isSource?: boolean;
}

/** The event has the piece in `role`, and the piece fits every given field. */
export function matchesEventPiece(match: EventPieceMatch): Condition {
  return ({ event, source }) => {
    const piece = event === undefined ? undefined : getEventPiece(event, match.role);
    if (piece === undefined) {
      return false;
    }

    return (
      (match.owner === undefined || (piece.owner === source.owner) === (match.owner === 'own')) &&
      (match.types === undefined || match.types.includes(piece.typeId)) &&
      (match.isSource === undefined || (piece.id === source.id) === match.isSource)
    );
  };
}
