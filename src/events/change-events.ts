import { isSameCoordinate } from '../core/coordinates.js';
import type { GameState } from '../core/types.js';
import { getPieceStatuses } from '../statuses/status-effect.js';
import type { GameEvent } from './game-event.js';

/** The events that describe how the pieces differ between two states. */
export function getChangeEvents(before: GameState, after: GameState): readonly GameEvent[] {
  if (before.pieces === after.pieces) {
    return [];
  }

  const previous = new Map(before.pieces.map((piece) => [piece.id, piece]));
  const events: GameEvent[] = [];

  for (const piece of after.pieces) {
    const old = previous.get(piece.id);
    previous.delete(piece.id);

    if (old === undefined) {
      events.push({ kind: 'piece:added', piece });
      continue;
    }

    if (!isSameCoordinate(old.position, piece.position)) {
      events.push({ kind: 'piece:moved', piece, from: old.position, to: piece.position });
    }

    const oldStatusIds = new Set(getPieceStatuses(old).map((status) => status.id));
    for (const status of getPieceStatuses(piece)) {
      if (!oldStatusIds.has(status.id)) {
        events.push({ kind: 'status:added', piece, statusId: status.id });
      }
    }
  }

  for (const piece of previous.values()) {
    events.push({ kind: 'piece:removed', piece });
  }

  return events;
}
