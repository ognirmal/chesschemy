import { ValidationError } from '../core/errors.js';
import type {
  Coordinate,
  GameState,
  MoveAction,
  Piece,
  PlayerId,
  Move,
  StandardChessState,
} from '../core/types.js';
import type { GameEvent } from '../events/game-event.js';
import { findPieceAt } from '../movement/occupancy.js';
import { getCastlingRookMove, updateCastlingRights } from './castling.js';

const allowedPromotionTypeIds = new Set(['queen', 'rook', 'bishop', 'knight']);

export function applyMove(state: GameState, move: Move): GameState {
  const movingPiece = state.pieces.find((piece) => piece.id === move.pieceId);

  if (movingPiece === undefined) {
    throw new ValidationError(`Cannot move unknown piece: ${move.pieceId}`);
  }

  validatePromotion(movingPiece, move, state.board.ranks);

  const capturedPiece = findCapturedPiece(state, move);
  if (capturedPiece?.owner === movingPiece.owner) {
    throw new ValidationError(`Cannot capture a friendly piece: ${capturedPiece.id}`);
  }

  if (capturedPiece?.typeId === 'king') {
    throw new ValidationError(`Cannot capture a king: ${capturedPiece.id}`);
  }

  const nextPieces = state.pieces
    .filter((piece) => piece.id !== capturedPiece?.id)
    .map((piece) => movePieceForAction(state, movingPiece, piece, move));

  const nextStandard = updateStandardChessState(state, movingPiece, capturedPiece, move);

  return {
    ...state,
    pieces: nextPieces,
    ...(nextStandard === undefined ? {} : { standard: nextStandard }),
    turn: {
      activePlayer: getNextPlayer(state, movingPiece.owner),
      fullMove: movingPiece.owner === 'black' ? state.turn.fullMove + 1 : state.turn.fullMove,
      halfMoveClock: shouldResetHalfMoveClock(movingPiece, capturedPiece)
        ? 0
        : state.turn.halfMoveClock + 1,
    },
    history: [...state.history, toMoveAction(move)],
  };
}

export function getMoveEvents(state: GameState, move: Move): readonly GameEvent[] {
  const movingPiece = state.pieces.find((piece) => piece.id === move.pieceId);

  if (movingPiece === undefined) {
    throw new ValidationError(`Cannot build move events for unknown piece: ${move.pieceId}`);
  }

  const action = toMoveAction(move);
  const capturedPiece = findCapturedPiece(state, move);
  const events: GameEvent[] = [
    { kind: 'action:accepted', action },
    {
      kind: 'piece:moved',
      action,
      piece: movingPiece,
      from: move.from,
      to: move.to,
    },
  ];

  if (capturedPiece !== undefined) {
    events.push({
      kind: 'piece:captured',
      piece: capturedPiece,
      byPiece: movingPiece,
      at: capturedPiece.position,
    });
  }

  events.push({
    kind: 'turn:ended',
    previousPlayer: movingPiece.owner,
    nextPlayer: getNextPlayer(state, movingPiece.owner),
  });

  return events;
}

function movePiece(piece: Piece, move: Move): Piece {
  return {
    ...piece,
    typeId: move.promotionTypeId ?? piece.typeId,
    position: move.to,
  };
}

function findCapturedPiece(state: GameState, move: Move): Piece | undefined {
  if (move.enPassantCaptureSquare !== undefined) {
    return findPieceAt(state.pieces, move.enPassantCaptureSquare);
  }

  return findPieceAt(state.pieces, move.to);
}

function movePieceForAction(state: GameState, movingPiece: Piece, piece: Piece, move: Move): Piece {
  if (piece.id === movingPiece.id) {
    return movePiece(piece, move);
  }

  const rookMove = getRookMoveForCastle(state, movingPiece, move);
  if (rookMove !== undefined && sameSquare(piece.position, rookMove.rookFrom)) {
    return {
      ...piece,
      position: rookMove.rookTo,
    };
  }

  return piece;
}

function getRookMoveForCastle(
  state: GameState,
  movingPiece: Piece,
  move: Move,
): { readonly rookFrom: Coordinate; readonly rookTo: Coordinate } | undefined {
  if (movingPiece.typeId !== 'king' || move.castleSide === undefined) {
    return undefined;
  }

  return getCastlingRookMove(state, movingPiece.owner, move.castleSide);
}

function toMoveAction(move: Move): MoveAction {
  return {
    kind: 'move',
    pieceId: move.pieceId,
    to: move.to,
    ...(move.castleSide === undefined ? {} : { castleSide: move.castleSide }),
    ...(move.promotionTypeId === undefined ? {} : { promotionTypeId: move.promotionTypeId }),
  };
}

function updateStandardChessState(
  state: GameState,
  movingPiece: Piece,
  capturedPiece: Piece | undefined,
  move: Move,
): StandardChessState | undefined {
  const nextStandard = updateCastlingRights(state, movingPiece, capturedPiece);
  if (nextStandard === undefined) {
    return undefined;
  }

  const enPassantTarget =
    movingPiece.typeId === 'pawn' && Math.abs(move.to.rank - move.from.rank) === 2
      ? {
          file: move.from.file,
          rank: (move.from.rank + move.to.rank) / 2,
        }
      : undefined;

  return {
    castlingRights: nextStandard.castlingRights,
    ...(enPassantTarget === undefined ? {} : { enPassantTarget }),
  };
}

function validatePromotion(movingPiece: Piece, move: Move, boardRanks: number): void {
  if (move.promotionTypeId === undefined) {
    return;
  }

  if (movingPiece.typeId !== 'pawn') {
    throw new ValidationError('Only pawns can promote.');
  }

  if (!allowedPromotionTypeIds.has(move.promotionTypeId)) {
    throw new ValidationError(`Invalid promotion piece: ${move.promotionTypeId}`);
  }

  const promotionRank = movingPiece.owner === 'black' ? 1 : boardRanks;
  if (move.to.rank !== promotionRank) {
    throw new ValidationError('Pawn promotion must end on the final rank.');
  }
}

function sameSquare(left: Coordinate, right: Coordinate): boolean {
  return left.file === right.file && left.rank === right.rank;
}

function shouldResetHalfMoveClock(movingPiece: Piece, capturedPiece: Piece | undefined): boolean {
  return movingPiece.typeId === 'pawn' || capturedPiece !== undefined;
}

function getNextPlayer(state: GameState, currentPlayer: PlayerId): PlayerId {
  if (currentPlayer === 'white') {
    return 'black';
  }

  if (currentPlayer === 'black') {
    return 'white';
  }

  const players = [...new Set(state.pieces.map((piece) => piece.owner))].sort();
  return players.find((player) => player !== currentPlayer) ?? currentPlayer;
}
