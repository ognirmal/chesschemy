import type { AbilityContext } from '../abilities/ability-definition.js';
import type { Coordinate, Piece } from '../core/types.js';
import type { GameEvent } from './game-event.js';
import { findPieceById } from '../movement/occupancy.js';

/** Which piece of an event a rule talks about. */
export type EventPieceRole = 'subject' | 'capturer';

/** A square an event points to, for triggered abilities that need a target. */
export type EventSquare =
  'source' | 'event-piece' | 'event-capturer' | 'event-from' | 'event-to' | 'event-at';

/**
 * The piece an event is about: the moved, captured, added or removed piece (the
 * subject), or the piece that made a capture (the capturer).
 */
export function getEventPiece(event: GameEvent, role: EventPieceRole): Piece | undefined {
  if (role === 'capturer') {
    return event.kind === 'piece:captured' ? event.byPiece : undefined;
  }

  switch (event.kind) {
    case 'piece:moved':
    case 'piece:captured':
    case 'piece:added':
    case 'piece:removed':
    case 'status:added':
      return event.piece;
    default:
      return undefined;
  }
}

/**
 * Resolves an `EventSquare` for an ability that was triggered by `context.event`.
 * Pieces are looked up in the current state, so a piece that moved since the event
 * was recorded is found where it stands now. Returns undefined when the event has
 * no such square.
 */
export function getEventSquare(
  context: AbilityContext,
  square: EventSquare,
): Coordinate | undefined {
  const { event, state, source } = context;

  if (square === 'source') {
    return findPieceById(state.pieces, source.id)?.position ?? source.position;
  }

  if (event === undefined) {
    return undefined;
  }

  switch (square) {
    case 'event-piece':
    case 'event-capturer': {
      const piece = getEventPiece(event, square === 'event-piece' ? 'subject' : 'capturer');
      return piece === undefined
        ? undefined
        : (findPieceById(state.pieces, piece.id)?.position ?? piece.position);
    }
    case 'event-from':
      return event.kind === 'piece:moved' ? event.from : undefined;
    case 'event-to':
      return event.kind === 'piece:moved' ? event.to : undefined;
    case 'event-at':
      return event.kind === 'piece:captured' ? event.at : undefined;
  }
}
