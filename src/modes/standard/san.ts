import { isSameCoordinate } from '../../core/coordinates.js';
import { ValidationError } from '../../core/errors.js';
import { formatSquare } from '../../core/squares.js';
import type { GameState, Move, Piece } from '../../core/types.js';
import { findPieceAt, findPieceById } from '../../movement/occupancy.js';
import { applyMove } from '../../rules/apply-move.js';
import { hasLegalAction } from '../../rules/actions.js';
import { isInCheck } from '../../rules/attack-detection.js';
import { generateLegalMoves } from '../../rules/legal-move-generation.js';

const sanPieceLetters: Readonly<Record<string, string>> = {
  bishop: 'B',
  king: 'K',
  knight: 'N',
  queen: 'Q',
  rook: 'R',
};

const promotionByLetter: Readonly<Record<string, string>> = {
  B: 'bishop',
  K: 'king', // only reachable in variants that allow it, such as antichess
  N: 'knight',
  Q: 'queen',
  R: 'rook',
};

export function parseSan(state: GameState, san: string): Move {
  const wanted = normalizeSan(san);
  const matches = generateLegalMoves(state).filter(
    (move) => normalizeSan(formatSanBody(state, move)) === wanted,
  );
  const [match] = matches;

  if (matches.length === 1 && match !== undefined) {
    return match;
  }

  throw new ValidationError(
    `SAN move is ${matches.length > 1 ? 'ambiguous' : 'not legal'}: ${san}`,
  );
}

export function formatSan(state: GameState, move: Move): string {
  const body = formatSanBody(state, move);
  const next = applyMove(state, move);

  if (!isInCheck(next)) {
    return body;
  }

  return `${body}${hasLegalAction(next, next.turn.activePlayer) ? '+' : '#'}`;
}

/** Accepts SAN (`Nf3`) or coordinate notation (`g1f3`, `e7e8q`). */
export function parseMoveNotation(state: GameState, notation: string): Move {
  const text = normalizeSan(notation);

  return /^[a-h][1-8][a-h][1-8][bknqrBKNQR]?$/u.test(text)
    ? parseCoordinateMove(state, text)
    : parseSan(state, text);
}

function parseCoordinateMove(state: GameState, input: string): Move {
  const from = input.slice(0, 2);
  const to = input.slice(2, 4);
  const promotion = promotionByLetter[input.slice(4).toUpperCase()];
  const matches = generateLegalMoves(state).filter(
    (move) =>
      formatSquare(move.from) === from &&
      formatSquare(move.to) === to &&
      move.promotionTypeId === promotion,
  );
  const [match] = matches;

  if (match !== undefined) {
    return match;
  }

  throw new ValidationError(`Coordinate move is not legal: ${input}`);
}

function formatSanBody(state: GameState, move: Move): string {
  if (move.castleSide !== undefined) {
    return move.castleSide === 'kingSide' ? 'O-O' : 'O-O-O';
  }

  const piece = findPieceById(state.pieces, move.pieceId);
  if (piece === undefined) {
    throw new ValidationError(`Cannot format SAN for unknown piece: ${move.pieceId}`);
  }

  const isCapture =
    move.captureSquare !== undefined || findPieceAt(state.pieces, move.to) !== undefined;
  const letter = sanPieceLetters[piece.typeId] ?? '';
  let origin = '';

  if (piece.typeId === 'pawn') {
    origin = isCapture ? formatSquare(move.from).slice(0, 1) : '';
  } else {
    origin = disambiguate(state, move, piece);
  }

  const promotion =
    move.promotionTypeId === undefined ? '' : `=${sanPieceLetters[move.promotionTypeId] ?? ''}`;

  return `${letter}${origin}${isCapture ? 'x' : ''}${formatSquare(move.to)}${promotion}`;
}

/** The file if it is unique, else the rank if it is unique, else the whole square. */
function disambiguate(state: GameState, move: Move, piece: Piece): string {
  const rivals = generateLegalMoves(state).filter(
    (other) =>
      other.pieceId !== move.pieceId &&
      isSameCoordinate(other.to, move.to) &&
      sanPieceLetters[findPieceAt(state.pieces, other.from)?.typeId ?? ''] ===
        sanPieceLetters[piece.typeId],
  );
  const square = formatSquare(move.from);

  if (rivals.length === 0) {
    return '';
  }

  if (rivals.every((other) => other.from.file !== move.from.file)) {
    return square.slice(0, 1);
  }

  return rivals.every((other) => other.from.rank !== move.from.rank)
    ? String(move.from.rank)
    : square;
}

function normalizeSan(san: string): string {
  return san
    .trim()
    .replace(/^0-0-0/u, 'O-O-O')
    .replace(/^0-0/u, 'O-O')
    .replace(/[+#]$/u, '');
}
