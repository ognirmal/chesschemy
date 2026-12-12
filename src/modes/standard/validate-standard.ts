import { isPlayableSquare } from '../../core/coordinates.js';
import { ValidationError } from '../../core/errors.js';
import { getOpponent } from '../../core/mode.js';
import type { CastlingSide, GameState, Piece } from '../../core/types.js';
import { findPieceAt } from '../../movement/occupancy.js';
import { isInCheck } from '../../rules/attack-detection.js';
import { isJsonObject } from '../../validation/json-values.js';
import { findCastlingKing, getCastlingRookFile } from './castling.js';
import { getForwardDirection, getHomeRank, getStandardData } from './standard-data.js';

export function validateStandardState(state: GameState): void {
  validateKings(state);
  validateCastlingRights(state);
  validateEnPassantTarget(state);
}

function validateKings(state: GameState): void {
  const players = getPlayersOnBoard(state);

  if (players.length !== 2) {
    throw new ValidationError('Chesschemy requires exactly two players.');
  }

  const kings = players.map((playerId) => {
    const owned = state.pieces.filter(
      (piece) => piece.owner === playerId && piece.typeId === 'king',
    );
    const [king] = owned;

    if (owned.length !== 1 || king === undefined) {
      throw new ValidationError(
        `Player ${playerId} must have exactly one king; found ${String(owned.length)}.`,
      );
    }

    return king;
  });

  const [first, second] = kings;
  if (first !== undefined && second !== undefined && areAdjacent(first, second)) {
    throw new ValidationError('Kings cannot occupy adjacent squares.');
  }

  if (players.every((playerId) => isInCheck(state, playerId))) {
    throw new ValidationError('Both kings cannot be in check.');
  }
}

export function validateCastlingRights(state: GameState): void {
  const castlingRights: unknown = state.data.castlingRights;
  if (castlingRights === undefined) {
    return;
  }

  if (!isJsonObject(castlingRights)) {
    throw new ValidationError('Standard castling rights must be a JSON object.');
  }

  const players = [...state.mode.players].sort();
  const listed = Object.keys(castlingRights).sort();
  if (listed.length !== players.length || listed.some((id, index) => id !== players[index])) {
    throw new ValidationError('Standard castling rights must match the current players.');
  }

  for (const [playerId, rights] of Object.entries(castlingRights)) {
    if (
      !isJsonObject(rights) ||
      typeof rights.kingSide !== 'boolean' ||
      typeof rights.queenSide !== 'boolean'
    ) {
      throw new ValidationError(
        `Standard castling rights for ${playerId} must include boolean kingSide and queenSide values.`,
      );
    }

    for (const side of ['kingSide', 'queenSide'] satisfies CastlingSide[]) {
      if (rights[side] !== true) {
        continue;
      }

      const king = findCastlingKing(state, playerId);
      const rook = findPieceAt(state.pieces, {
        file: getCastlingRookFile(state, playerId, side),
        rank: getHomeRank(state, playerId),
      });

      if (king === undefined || rook?.owner !== playerId || rook.typeId !== 'rook') {
        throw new ValidationError(
          `Castling rights for ${playerId} ${side} need the king and rook on their home squares.`,
        );
      }
    }
  }
}

export function validateEnPassantTarget(state: GameState): void {
  const target = getStandardData(state).enPassantTarget;
  if (target === undefined) {
    return;
  }

  if (!isPlayableSquare(state.board, target)) {
    throw new ValidationError('Standard en passant target must be inside the board.');
  }

  // The pawn that just advanced belongs to the player who is not on turn.
  const mover = getOpponent(state, state.turn.activePlayer);
  const forward = getForwardDirection(state, mover);
  const expectedRank = getHomeRank(state, mover) + 2 * forward;
  const pawn = findPieceAt(state.pieces, { file: target.file, rank: target.rank + forward });
  const origin = findPieceAt(state.pieces, { file: target.file, rank: target.rank - forward });

  if (
    target.rank !== expectedRank ||
    findPieceAt(state.pieces, target) !== undefined ||
    origin !== undefined ||
    pawn?.owner !== mover ||
    pawn.typeId !== 'pawn'
  ) {
    throw new ValidationError(
      'Standard en passant target needs a pawn that just advanced two squares.',
    );
  }
}

function getPlayersOnBoard(state: GameState): readonly string[] {
  return [...new Set(state.pieces.map((piece) => piece.owner))].sort();
}

function areAdjacent(first: Piece, second: Piece): boolean {
  return (
    Math.abs(first.position.file - second.position.file) <= 1 &&
    Math.abs(first.position.rank - second.position.rank) <= 1
  );
}
