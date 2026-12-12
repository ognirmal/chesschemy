import { ValidationError } from '../core/errors.js';
import type { Resolution } from '../core/mode.js';
import type { GameState, Move, MoveAction, Piece } from '../core/types.js';
import { getChangeEvents } from '../events/change-events.js';
import type { GameEvent } from '../events/game-event.js';
import { findPieceAt, findPieceById } from '../movement/occupancy.js';
import { isRoyalPiece } from '../pieces/piece-type.js';
import { endTurn } from './turn-flow.js';

/** Moves the pieces and updates mode data, without ending the turn. */
export function performMove(state: GameState, move: Move): Resolution {
  const mover = findPieceById(state.pieces, move.pieceId);
  if (mover === undefined) {
    throw new ValidationError(`Cannot move unknown piece: ${move.pieceId}`);
  }

  state.mode.rules?.validateMove?.(state, move);

  const captured = findCapturedPiece(state, move);
  if (captured?.owner === mover.owner) {
    throw new ValidationError(`Cannot capture a friendly piece: ${captured.id}`);
  }

  if (
    captured !== undefined &&
    state.mode.rules?.protectsRoyals !== false &&
    isRoyalPiece(state, captured)
  ) {
    throw new ValidationError(`Cannot capture a king: ${captured.id}`);
  }

  const pieces = state.pieces
    .filter((piece) => piece.id !== captured?.id)
    .map((piece) => {
      if (piece.id === mover.id) {
        return { ...piece, typeId: move.promotionTypeId ?? piece.typeId, position: move.to };
      }

      return piece.id === move.companion?.pieceId
        ? { ...piece, position: move.companion.to }
        : piece;
    });

  const resetsClock =
    state.mode.rules?.resetsHalfMoveClock?.(state, move, captured) ?? captured !== undefined;

  const moved: GameState = {
    ...state,
    pieces,
    data: state.mode.rules?.updateData?.(state, move, captured) ?? state.data,
    turn: { ...state.turn, halfMoveClock: resetsClock ? 0 : state.turn.halfMoveClock + 1 },
  };
  const next = state.mode.rules?.afterMove?.(state, move, moved) ?? moved;

  const events: GameEvent[] = [
    { kind: 'piece:moved', action: toMoveAction(move), piece: mover, from: move.from, to: move.to },
  ];
  if (captured !== undefined) {
    events.push({ kind: 'piece:captured', piece: captured, byPiece: mover, at: captured.position });
  }

  if (next !== moved) {
    events.push(...getChangeEvents(moved, next));
  }

  return { state: next, events };
}

/**
 * The position after a move, with the turn passed on. Triggers and objectives do
 * not run: use this for search and analysis, and `applyAction` to play.
 */
export function applyMove(state: GameState, move: Move): GameState {
  const performed = performMove(state, move).state;
  return endTurn({ ...performed, history: [...performed.history, toMoveAction(move)] });
}

export function toMoveAction(move: MoveAction): MoveAction {
  return {
    kind: 'move',
    pieceId: move.pieceId,
    to: move.to,
    ...(move.castleSide === undefined ? {} : { castleSide: move.castleSide }),
    ...(move.promotionTypeId === undefined ? {} : { promotionTypeId: move.promotionTypeId }),
  };
}

function findCapturedPiece(state: GameState, move: Move): Piece | undefined {
  const occupant = findPieceAt(state.pieces, move.captureSquare ?? move.to);
  return occupant?.id === move.pieceId || occupant?.id === move.companion?.pieceId
    ? undefined
    : occupant;
}
