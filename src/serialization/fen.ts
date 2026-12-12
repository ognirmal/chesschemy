import { ValidationError } from '../core/errors.js';
import type { CastlingRights, Coordinate, GameState, Piece, PlayerId } from '../core/types.js';
import { buildState, startState } from '../core/state.js';
import { getStandardData } from '../modes/standard/standard-data.js';
import { standardMode } from '../modes/standard/standard-mode.js';
import { validateGameState } from '../validation/validate-game-state.js';

const STARTING_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

const typeIdToFenPiece = new Map([
  ['king', 'k'],
  ['queen', 'q'],
  ['rook', 'r'],
  ['bishop', 'b'],
  ['knight', 'n'],
  ['pawn', 'p'],
]);

const fenPieceToTypeId = new Map(
  [...typeIdToFenPiece.entries()].map(([typeId, fenPiece]) => [fenPiece, typeId]),
);

export function formatFen(state: GameState): string {
  validateGameState(state);
  validateFenSerializableState(state);

  return [
    serializePiecePlacement(state),
    serializeActiveColor(state.turn.activePlayer),
    serializeCastlingRights(state),
    serializeEnPassantTarget(getStandardData(state).enPassantTarget),
    String(state.turn.halfMoveClock),
    String(state.turn.number),
  ].join(' ');
}

export function parseFen(fen: string): GameState {
  const fields = fen.trim().split(/\s+/u);
  if (fields.length !== 6) {
    throw new ValidationError('FEN must contain exactly 6 fields.');
  }

  const [placement, activeColor, castling, enPassant, halfMoveClock, fullMove] = fields;

  if (
    placement === undefined ||
    activeColor === undefined ||
    castling === undefined ||
    enPassant === undefined ||
    halfMoveClock === undefined ||
    fullMove === undefined
  ) {
    throw new ValidationError('FEN must contain exactly 6 fields.');
  }

  return startState(
    buildState(standardMode, {
      pieces: deserializePiecePlacement(placement),
      activePlayer: deserializeActiveColor(activeColor),
      halfMoveClock: deserializeClock(halfMoveClock, 'halfmove clock', 0),
      turnNumber: deserializeClock(fullMove, 'fullmove number', 1),
      data: {
        castlingRights: deserializeCastlingRights(castling),
        ...(enPassant === '-' ? {} : { enPassantTarget: deserializeSquare(enPassant) }),
      },
    }),
  );
}

export { STARTING_FEN };

/** FEN has no field for any other mode data, so writing it would silently lose it. */
function validateFenData(state: GameState): void {
  const { castlingFiles } = getStandardData(state);
  const extra = Object.keys(state.data).find(
    (key) => key !== 'castlingRights' && key !== 'enPassantTarget' && key !== 'castlingFiles',
  );

  if (extra !== undefined) {
    throw new ValidationError(`FEN serialization does not support game data: ${extra}.`);
  }

  const movedRooks = Object.values(castlingFiles ?? {}).some(
    (files) => files.kingSide !== 8 || files.queenSide !== 1,
  );
  if (movedRooks) {
    throw new ValidationError('FEN serialization does not support Chess960 rook files.');
  }
}

function validateFenSerializableState(state: GameState): void {
  validateFenData(state);

  if (state.board.files !== 8 || state.board.ranks !== 8) {
    throw new ValidationError('FEN serialization only supports 8x8 boards.');
  }

  if (state.turn.activePlayer !== 'white' && state.turn.activePlayer !== 'black') {
    throw new ValidationError(
      `FEN serialization does not support player: ${state.turn.activePlayer}.`,
    );
  }

  for (const piece of state.pieces) {
    if (piece.owner !== 'white' && piece.owner !== 'black') {
      throw new ValidationError(`FEN serialization does not support piece owner: ${piece.owner}.`);
    }

    if (!typeIdToFenPiece.has(piece.typeId)) {
      throw new ValidationError(`FEN serialization does not support piece type: ${piece.typeId}.`);
    }
  }
}

function serializePiecePlacement(state: GameState): string {
  const ranks: string[] = [];

  for (let rank = 8; rank >= 1; rank -= 1) {
    let rankText = '';
    let emptyCount = 0;

    for (let file = 1; file <= 8; file += 1) {
      const piece = state.pieces.find(
        (candidate) => candidate.position.file === file && candidate.position.rank === rank,
      );

      if (piece === undefined) {
        emptyCount += 1;
        continue;
      }

      if (emptyCount > 0) {
        rankText += String(emptyCount);
        emptyCount = 0;
      }

      rankText += serializePiece(piece);
    }

    if (emptyCount > 0) {
      rankText += String(emptyCount);
    }

    ranks.push(rankText);
  }

  return ranks.join('/');
}

function serializePiece(piece: Piece): string {
  const fenPiece = typeIdToFenPiece.get(piece.typeId);
  if (fenPiece === undefined) {
    throw new ValidationError(`FEN serialization does not support piece type: ${piece.typeId}.`);
  }

  return piece.owner === 'white' ? fenPiece.toUpperCase() : fenPiece;
}

function serializeActiveColor(activePlayer: PlayerId): string {
  return activePlayer === 'white' ? 'w' : 'b';
}

function serializeCastlingRights(state: GameState): string {
  const rights = getStandardData(state).castlingRights;
  if (rights === undefined) {
    return '-';
  }

  const text = [
    rights.white?.kingSide === true ? 'K' : '',
    rights.white?.queenSide === true ? 'Q' : '',
    rights.black?.kingSide === true ? 'k' : '',
    rights.black?.queenSide === true ? 'q' : '',
  ].join('');

  return text.length === 0 ? '-' : text;
}

function serializeEnPassantTarget(target: Coordinate | undefined): string {
  return target === undefined ? '-' : serializeSquare(target);
}

function serializeSquare(coordinate: Coordinate): string {
  return `${String.fromCharCode('a'.charCodeAt(0) + coordinate.file - 1)}${String(coordinate.rank)}`;
}

function deserializePiecePlacement(placement: string): readonly Piece[] {
  const ranks = placement.split('/');
  if (ranks.length !== 8) {
    throw new ValidationError('FEN piece placement must contain 8 ranks.');
  }

  const pieces: Piece[] = [];

  ranks.forEach((rankText, rankIndex) => {
    const rank = 8 - rankIndex;
    let file = 1;

    for (const char of rankText) {
      if (/^[1-8]$/u.test(char)) {
        file += Number(char);
        continue;
      }

      const typeId = fenPieceToTypeId.get(char.toLowerCase());
      if (typeId === undefined) {
        throw new ValidationError(`Invalid FEN piece: ${char}.`);
      }

      if (file > 8) {
        throw new ValidationError(`FEN rank ${String(rank)} contains too many files.`);
      }

      const owner = char === char.toUpperCase() ? 'white' : 'black';
      pieces.push({
        id: `${owner}-${typeId}-${String(file)}-${String(rank)}`,
        typeId: typeId,
        owner,
        position: { file, rank },
      });
      file += 1;
    }

    if (file !== 9) {
      throw new ValidationError(`FEN rank ${String(rank)} must contain 8 files.`);
    }
  });

  return pieces;
}

function deserializeActiveColor(activeColor: string): PlayerId {
  if (activeColor === 'w') {
    return 'white';
  }

  if (activeColor === 'b') {
    return 'black';
  }

  throw new ValidationError(`Invalid FEN active color: ${activeColor}.`);
}

function deserializeCastlingRights(castling: string): Readonly<Record<PlayerId, CastlingRights>> {
  if (castling === '-') {
    return {
      black: { kingSide: false, queenSide: false },
      white: { kingSide: false, queenSide: false },
    };
  }

  if (!/^(?!.*(.).*\1)[KQkq]+$/u.test(castling)) {
    throw new ValidationError(`Invalid FEN castling rights: ${castling}.`);
  }

  return {
    black: {
      kingSide: castling.includes('k'),
      queenSide: castling.includes('q'),
    },
    white: {
      kingSide: castling.includes('K'),
      queenSide: castling.includes('Q'),
    },
  };
}

function deserializeSquare(square: string): Coordinate {
  if (!/^[a-h][1-8]$/u.test(square)) {
    throw new ValidationError(`Invalid FEN square: ${square}.`);
  }

  return {
    file: square.charCodeAt(0) - 'a'.charCodeAt(0) + 1,
    rank: Number(square[1]),
  };
}

function deserializeClock(value: string, label: string, minimum: number): number {
  if (!/^\d+$/u.test(value)) {
    throw new ValidationError(`Invalid FEN ${label}: ${value}.`);
  }

  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed) || parsed < minimum) {
    throw new ValidationError(`Invalid FEN ${label}: ${value}.`);
  }

  return parsed;
}
