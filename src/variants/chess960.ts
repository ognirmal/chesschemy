import { ValidationError } from '../core/index.js';
import type { GameMode, GameSetup } from '../core/index.js';
import { createStandardMode, createStandardSetup } from '../modes/index.js';
import { VARIANT_VERSION } from './shared.js';

// The two knights take two of the five squares left after bishops and queen.
const knightPlacements: readonly (readonly [number, number])[] = [
  [0, 1],
  [0, 2],
  [0, 3],
  [0, 4],
  [1, 2],
  [1, 3],
  [1, 4],
  [2, 3],
  [2, 4],
  [3, 4],
];

/**
 * The back rank of one of the 960 starting positions, in Scharnagl's numbering.
 * Position 518 is standard chess.
 */
export function getChess960BackRank(positionNumber: number): readonly string[] {
  if (!Number.isInteger(positionNumber) || positionNumber < 0 || positionNumber > 959) {
    throw new ValidationError('A Chess960 position number is a whole number from 0 to 959.');
  }

  const rank = new Array<string | undefined>(8).fill(undefined);
  const freeFiles = (): number[] =>
    rank.flatMap((piece, file) => (piece === undefined ? [file] : []));
  const place = (file: number | undefined, typeId: string): void => {
    if (file !== undefined) {
      rank[file] = typeId;
    }
  };

  place(2 * (positionNumber % 4) + 1, 'bishop');
  let rest = Math.floor(positionNumber / 4);
  place(2 * (rest % 4), 'bishop');
  rest = Math.floor(rest / 4);
  place(freeFiles()[rest % 6], 'queen');

  const empty = freeFiles();
  for (const index of knightPlacements[Math.floor(rest / 6)] ?? []) {
    place(empty[index], 'knight');
  }

  // The last three squares always read rook, king, rook.
  const [left, king, right] = freeFiles();
  place(left, 'rook');
  place(king, 'king');
  place(right, 'rook');

  return rank.map((typeId) => typeId ?? '');
}

/** The starting position with this number, including where castling rooks stand. */
export function createChess960Setup(positionNumber: number): GameSetup {
  const backRank = getChess960BackRank(positionNumber);
  const setup = createStandardSetup(backRank);
  const files = {
    queenSide: backRank.indexOf('rook') + 1,
    kingSide: backRank.lastIndexOf('rook') + 1,
  };

  return { ...setup, data: { ...setup.data, castlingFiles: { white: files, black: files } } };
}

/**
 * Chess960. `createGame({ mode: chess960Mode, seed })` draws a position; pass
 * `setup: createChess960Setup(n)` to choose one. Castle with `O-O` and `O-O-O`.
 */
export const chess960Mode: GameMode = createStandardMode({
  id: 'chess960',
  version: VARIANT_VERSION,
  displayName: 'Chess960',
  setup: ({ random }) => createChess960Setup(random.nextInteger(960)),
});
