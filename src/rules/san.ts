import { isSameCoordinate } from '../core/coordinates.js';
import { ValidationError } from '../core/errors.js';
import { formatSquare } from '../core/squares.js';
import type { GameState, Piece, Move } from '../core/types.js';
import { applyMove } from './apply-move.js';
import { getGameOutcome } from './game-outcome.js';
import { isInCheck } from './attack-detection.js';
import { generateLegalMoves } from './legal-move-generation.js';

const sanPieceLetters: Readonly<Record<string, string>> = {
  bishop: 'B',
  king: 'K',
  knight: 'N',
  queen: 'Q',
  rook: 'R',
};

const promotionByLetter: Readonly<Record<string, string>> = {
  B: 'bishop',
  N: 'knight',
  Q: 'queen',
  R: 'rook',
};

export function parseSan(state: GameState, san: string): Move {
  const normalizedSan = normalizeSan(san);
  const matches = generateLegalMoves(state).filter(
    (move) => normalizeSan(formatSanBody(state, move)) === normalizedSan,
  );

  if (matches.length === 1 && matches[0] !== undefined) {
    return matches[0];
  }

  if (matches.length > 1) {
    throw new ValidationError(`SAN move is ambiguous: ${san}`);
  }

  throw new ValidationError(`SAN move is not legal: ${san}`);
}

export function formatSan(state: GameState, move: Move): string {
  return withCheckSuffix(state, move, formatSanBody(state, move));
}

function formatSanBody(state: GameState, move: Move): string {
  const piece = findMovingPiece(state, move);

  if (move.castleSide === 'kingSide') {
    return 'O-O';
  }

  if (move.castleSide === 'queenSide') {
    return 'O-O-O';
  }

  const pieceLetter = sanPieceLetters[piece.typeId] ?? '';
  const capture = isCapture(state, move);
  const disambiguation =
    piece.typeId === 'pawn'
      ? capture
        ? formatSquare(move.from)[0]
        : ''
      : getDisambiguation(state, move, piece, pieceLetter);
  const promotion =
    move.promotionTypeId === undefined ? '' : `=${sanPieceLetters[move.promotionTypeId] ?? ''}`;
  const destination = formatSquare(move.to);
  const captureMarker = capture ? 'x' : '';
  return [pieceLetter, disambiguation, captureMarker, destination, promotion].join('');
}

export function parseMoveNotation(state: GameState, san: string): Move {
  const normalizedSan = normalizeSan(san);

  if (isCoordinateMove(normalizedSan)) {
    return parseCoordinateMoveInput(state, normalizedSan);
  }

  return parseSan(state, normalizedSan);
}

function parseCoordinateMoveInput(state: GameState, input: string): Move {
  const from = input.slice(0, 2);
  const to = input.slice(2, 4);
  const promotionLetter = input.slice(4).toUpperCase();
  const promotionTypeId =
    promotionLetter.length === 0 ? undefined : promotionByLetter[promotionLetter];

  if (promotionLetter.length > 0 && promotionTypeId === undefined) {
    throw new ValidationError(`Invalid promotion piece: ${promotionLetter}`);
  }

  const matches = generateLegalMoves(state).filter(
    (move) =>
      formatSquare(move.from) === from &&
      formatSquare(move.to) === to &&
      optionalValueMatches(move.promotionTypeId, promotionTypeId),
  );

  if (matches.length === 1 && matches[0] !== undefined) {
    return matches[0];
  }

  throw new ValidationError(`Coordinate move is not legal: ${input}`);
}

function findMovingPiece(state: GameState, move: Move): Piece {
  const piece = state.pieces.find((candidate) => candidate.id === move.pieceId);

  if (piece === undefined) {
    throw new ValidationError(`Cannot format SAN for unknown piece: ${move.pieceId}`);
  }

  return piece;
}

function isCapture(state: GameState, move: Move): boolean {
  return (
    move.enPassantCaptureSquare !== undefined ||
    state.pieces.some((piece) => isSameCoordinate(piece.position, move.to))
  );
}

function getDisambiguation(
  state: GameState,
  move: Move,
  piece: Piece,
  pieceLetter: string,
): string {
  const competingMoves = generateLegalMoves(state).filter((candidate) => {
    if (candidate.pieceId === move.pieceId || !isSameCoordinate(candidate.to, move.to)) {
      return false;
    }

    const candidatePiece = state.pieces.find((other) => other.id === candidate.pieceId);
    return (
      candidatePiece?.owner === piece.owner &&
      sanPieceLetters[candidatePiece.typeId] === pieceLetter
    );
  });

  if (competingMoves.length === 0) {
    return '';
  }

  const needsFile = competingMoves.some((candidate) => candidate.from.file !== move.from.file);
  const needsRank = competingMoves.some((candidate) => candidate.from.rank !== move.from.rank);

  if (needsFile) {
    return formatSquare(move.from)[0] ?? '';
  }

  if (needsRank) {
    return String(move.from.rank);
  }

  return formatSquare(move.from);
}

function withCheckSuffix(state: GameState, move: Move, san: string): string {
  const nextState = applyMove(state, move);
  const outcome = getGameOutcome(nextState);

  if (outcome.kind === 'checkmate') {
    return `${san}#`;
  }

  return outcome.kind === 'active' && isInCheck(nextState, nextState.turn.activePlayer)
    ? `${san}+`
    : san;
}

function normalizeSan(san: string): string {
  return san
    .trim()
    .replace(/^0-0-0/u, 'O-O-O')
    .replace(/^0-0/u, 'O-O')
    .replace(/[+#]$/u, '');
}

function isCoordinateMove(input: string): boolean {
  return /^[a-h][1-8][a-h][1-8][bnqrBNQR]?$/u.test(input);
}

function optionalValueMatches<TValue>(
  moveValue: TValue | undefined,
  inputValue: TValue | undefined,
): boolean {
  return inputValue === undefined ? moveValue === undefined : moveValue === inputValue;
}
