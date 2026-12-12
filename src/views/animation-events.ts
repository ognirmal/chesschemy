import { isSameCoordinate } from '../core/coordinates.js';
import { ValidationError } from '../core/errors.js';
import type { Action, Coordinate, GameResult, GameState, Piece, PlayerId } from '../core/types.js';
import { isInCheck } from '../rules/attack-detection.js';
import { getPieceStatuses } from '../statuses/status-effect.js';
import { getPlayerView, isHiddenInformationMode } from './player-view.js';

/** One thing a UI should show, in the order to show it. */
export type AnimationEvent =
  | {
      readonly type: 'move';
      readonly pieceId: string;
      readonly from: Coordinate;
      readonly to: Coordinate;
    }
  /** A piece taken by the piece that moved. */
  | { readonly type: 'capture'; readonly piece: Piece; readonly at: Coordinate }
  /** A piece that left the board some other way: an ability, an explosion, fog. */
  | { readonly type: 'remove'; readonly piece: Piece; readonly at: Coordinate }
  | { readonly type: 'add'; readonly piece: Piece; readonly at: Coordinate }
  | {
      readonly type: 'transform';
      readonly pieceId: string;
      readonly fromTypeId: string;
      readonly toTypeId: string;
    }
  | {
      readonly type: 'status';
      readonly pieceId: string;
      readonly added: readonly string[];
      readonly removed: readonly string[];
    }
  | { readonly type: 'turn'; readonly activePlayer: PlayerId }
  | { readonly type: 'check'; readonly playerId: PlayerId }
  | { readonly type: 'game-over'; readonly result: GameResult };

/**
 * What happened between a state and the one after its next action. Use it for
 * spectators and open games. In a mode with hidden information send each player
 * `getPlayerAnimationEvents` instead.
 */
export function getAnimationEvents(before: GameState, after: GameState): readonly AnimationEvent[] {
  const action = after.history[before.history.length];
  if (action === undefined || after.history.length !== before.history.length + 1) {
    throw new ValidationError('Animation events need a state and the state one action later.');
  }

  const events = [
    ...diffPieces(before.pieces, after.pieces, action),
    ...getMatchEvents(before, after),
  ];
  if (before.turn.activePlayer !== after.turn.activePlayer && isInCheck(after)) {
    const check: AnimationEvent = { type: 'check', playerId: after.turn.activePlayer };
    const end = events.findIndex((event) => event.type === 'game-over');
    events.splice(end === -1 ? events.length : end, 0, check);
  }

  return events;
}

/** The same, limited to what this player could see before and after the action. */
export function getPlayerAnimationEvents(
  before: GameState,
  after: GameState,
  playerId: PlayerId,
): readonly AnimationEvent[] {
  if (!isHiddenInformationMode(before.mode)) {
    return getAnimationEvents(before, after);
  }

  return [
    ...diffPieces(
      getPlayerView(before, playerId).pieces,
      getPlayerView(after, playerId).pieces,
      undefined,
    ),
    ...getMatchEvents(before, after),
  ];
}

function getMatchEvents(before: GameState, after: GameState): AnimationEvent[] {
  const events: AnimationEvent[] = [];
  if (before.turn.activePlayer !== after.turn.activePlayer) {
    events.push({ type: 'turn', activePlayer: after.turn.activePlayer });
  }

  if (before.result.kind === 'active' && after.result.kind !== 'active') {
    events.push({ type: 'game-over', result: after.result });
  }

  return events;
}

function diffPieces(
  before: readonly Piece[],
  after: readonly Piece[],
  action: Action | undefined,
): AnimationEvent[] {
  const next = new Map(after.map((piece) => [piece.id, piece]));
  const previous = new Map(before.map((piece) => [piece.id, piece]));
  const mover = action?.kind === 'move' ? previous.get(action.pieceId ?? '') : undefined;
  const destination = action?.to;
  const captured = findCaptured(
    before.filter((piece) => !next.has(piece.id) && piece.owner !== mover?.owner),
    mover,
    destination,
  );

  const moves: AnimationEvent[] = [];
  const departures: AnimationEvent[] = [];
  const changes: AnimationEvent[] = [];

  for (const piece of before) {
    const now = next.get(piece.id);
    if (now !== undefined) {
      if (!isSameCoordinate(piece.position, now.position)) {
        moves.push({ type: 'move', pieceId: piece.id, from: piece.position, to: now.position });
      }

      changes.push(...diffPiece(piece, now));
      continue;
    }

    // A piece can move and vanish in one action, as in an atomic capture.
    const vanishedMover = piece.id === mover?.id && destination !== undefined;
    if (vanishedMover) {
      moves.push({ type: 'move', pieceId: piece.id, from: piece.position, to: destination });
    }

    departures.push({
      type: piece.id === captured?.id ? 'capture' : 'remove',
      piece,
      at: vanishedMover ? destination : piece.position,
    });
  }

  const arrivals = after
    .filter((piece) => !previous.has(piece.id))
    .map((piece): AnimationEvent => ({ type: 'add', piece, at: piece.position }));

  departures.sort(
    (left, right) => Number(right.type === 'capture') - Number(left.type === 'capture'),
  );
  return [...moves, ...departures, ...arrivals, ...changes];
}

/** The piece on the destination, or the one passed en passant. */
function findCaptured(
  gone: readonly Piece[],
  mover: Piece | undefined,
  to: Coordinate | undefined,
): Piece | undefined {
  if (mover === undefined || to === undefined) {
    return undefined;
  }

  return (
    gone.find((piece) => isSameCoordinate(piece.position, to)) ??
    gone.find((piece) =>
      isSameCoordinate(piece.position, { file: to.file, rank: mover.position.rank }),
    )
  );
}

function diffPiece(before: Piece, after: Piece): readonly AnimationEvent[] {
  const events: AnimationEvent[] = [];
  if (before.typeId !== after.typeId) {
    events.push({
      type: 'transform',
      pieceId: after.id,
      fromTypeId: before.typeId,
      toTypeId: after.typeId,
    });
  }

  const old = getPieceStatuses(before).map((status) => status.id);
  const current = getPieceStatuses(after).map((status) => status.id);
  const added = current.filter((id) => !old.includes(id));
  const removed = old.filter((id) => !current.includes(id));
  if (added.length > 0 || removed.length > 0) {
    events.push({ type: 'status', pieceId: after.id, added, removed });
  }

  return events;
}
