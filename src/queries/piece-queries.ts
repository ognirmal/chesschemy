import { isCoordinateInsideBoard, isSameCoordinate } from '../core/coordinates.js';
import { formatSquare, toCoordinate } from '../core/squares.js';
import type { Coordinate, GameState, Piece, PlayerId, Move } from '../core/types.js';
import type { SquareInput } from '../core/squares.js';
import { generateLegalMoves } from '../rules/legal-move-generation.js';

export interface PieceQueryOptions {
  readonly playerId?: PlayerId;
}

export function getPieceAt(state: GameState, square: SquareInput): Piece | undefined {
  const coordinate = toOptionalCoordinate(square);

  if (coordinate === undefined) {
    return undefined;
  }

  if (!isCoordinateInsideBoard(coordinate, state.board)) {
    return undefined;
  }

  return state.pieces.find((piece) => isSameCoordinate(piece.position, coordinate));
}

export function getPieceById(state: GameState, pieceId: string): Piece | undefined {
  return state.pieces.find((piece) => piece.id === pieceId);
}

export function getPiecesForPlayer(state: GameState, playerId: PlayerId): readonly Piece[] {
  return state.pieces.filter((piece) => piece.owner === playerId);
}

export function getActivePlayerPieces(state: GameState): readonly Piece[] {
  return getPiecesForPlayer(state, state.turn.activePlayer);
}

export function isOccupied(state: GameState, square: SquareInput): boolean {
  return getPieceAt(state, square) !== undefined;
}

export function isOccupiedByPlayer(
  state: GameState,
  square: SquareInput,
  playerId: PlayerId,
): boolean {
  return getPieceAt(state, square)?.owner === playerId;
}

export function isOccupiedByOpponent(
  state: GameState,
  square: SquareInput,
  playerId: PlayerId = state.turn.activePlayer,
): boolean {
  const piece = getPieceAt(state, square);
  return piece !== undefined && piece.owner !== playerId;
}

export function getLegalMovesForPiece(state: GameState, pieceId: string): readonly Move[] {
  return generateLegalMoves(state).filter((move) => move.pieceId === pieceId);
}

export function getLegalMoves(state: GameState, square: SquareInput): readonly Move[] {
  const piece = getPieceAt(state, square);
  if (piece === undefined) {
    return [];
  }

  return getLegalMovesForPiece(state, piece.id);
}

export function getLegalDestinations(state: GameState, square: SquareInput): readonly string[] {
  return getLegalMoves(state, square).map((move) => formatSquare(move.to));
}

export function getLegalDestinationsForPiece(
  state: GameState,
  pieceId: string,
): readonly Coordinate[] {
  return getLegalMovesForPiece(state, pieceId).map((move) => move.to);
}

function toOptionalCoordinate(square: SquareInput): Coordinate | undefined {
  try {
    return toCoordinate(square);
  } catch {
    return undefined;
  }
}
