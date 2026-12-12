import { chessState } from './support/chess-state.js';
import type { Coordinate, GameState, Piece, PlayerId } from '../src/index.js';
import {
  createCustomGame,
  createGame,
  formatFen,
  formatSan,
  generateLegalMoves,
  isInCheck,
  makeMove,
  parseFen,
  parseSan,
} from '../src/index.js';

/**
 * Regression tests for the bugs found in the 0.7 engine. Phase 1 recorded them as
 * failing tests; the Phase 2 core fixes them.
 */

const startFen = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const foolsMateFen = 'rnb1kbnr/pppp1ppp/8/4p3/6Pq/5P2/PPPPP2P/RNBQKBNR w KQkq - 1 3';
const stalemateFen = '7k/5Q2/6K1/8/8/8/8/8 b - - 0 1';

describe('regression: SAN disambiguation', () => {
  // Three queens can all reach e5. a1 shares a file with a5 and a rank with e1,
  // so neither the file nor the rank alone identifies it: SAN needs "Qa1e5".
  const state = gameState([
    piece('white-queen-a1', 'queen', 'white', { file: 1, rank: 1 }),
    piece('white-queen-a5', 'queen', 'white', { file: 1, rank: 5 }),
    piece('white-queen-e1', 'queen', 'white', { file: 5, rank: 1 }),
    piece('white-king', 'king', 'white', { file: 8, rank: 1 }),
    piece('black-king', 'king', 'black', { file: 8, rank: 6 }),
  ]);

  it('uses the full square when file and rank alone are both ambiguous', () => {
    const move = generateLegalMoves(state).find(
      (candidate) =>
        candidate.pieceId === 'white-queen-a1' &&
        candidate.to.file === 5 &&
        candidate.to.rank === 5,
    );

    if (move === undefined) {
      throw new Error('Expected a legal move from a1 to e5.');
    }

    expect(formatSan(state, move)).toBe('Qa1e5');
  });

  it('parses every formatted SAN move back to the same move', () => {
    const moves = generateLegalMoves(state).filter(
      (candidate) => candidate.to.file === 5 && candidate.to.rank === 5,
    );

    expect(moves).toHaveLength(3);

    for (const move of moves) {
      expect(parseSan(state, formatSan(state, move))).toEqual(move);
    }
  });
});

describe('regression: automatic draws', () => {
  it('draws the game when the halfmove clock reaches 100', () => {
    const state = parseFen('3k4/8/8/8/8/8/4R3/4K3 w - - 99 60');

    expect(makeMove(state, 'Ra2').result.kind).toBe('draw');
  });

  it('draws the game on the third occurrence of a position', () => {
    const shuffle = ['g1f3', 'g8f6', 'f3g1', 'f6g8'];
    let game = createGame();

    for (const move of [...shuffle, ...shuffle].slice(0, 7)) {
      game = makeMove(game, move);
      expect(game.result.kind).toBe('active');
    }

    game = makeMove(game, 'f6g8');

    expect(game.result.kind).toBe('draw');
  }, 60_000);
});

describe('regression: FEN and game results', () => {
  it('computes checkmate for a position parsed from FEN', () => {
    expect(parseFen(foolsMateFen).result).toEqual({
      kind: 'won',
      winner: 'black',
      reason: 'checkmate',
    });
  });

  it('computes stalemate for a position parsed from FEN', () => {
    expect(parseFen(stalemateFen).result.kind).toBe('draw');
  });

  it('formats FEN after the game has ended', () => {
    let game = createGame();

    for (const move of ['f3', 'e5', 'g4', 'Qh4#']) {
      game = makeMove(game, move);
    }

    expect(game.result.kind).toBe('won');
    expect(formatFen(game)).toBe(foolsMateFen);
  }, 60_000);

  it('formats the start position', () => {
    expect(formatFen(parseFen(startFen))).toBe(startFen);
  });
});

describe('regression: impossible castling rights and en passant are accepted', () => {
  it('rejects castling rights without rooks', () => {
    expect(() => parseFen('4k3/8/8/8/8/8/8/4K3 w KQkq - 0 1')).toThrow();
  });

  it('rejects castling rights when the king has left its home square', () => {
    expect(() => parseFen('r3k2r/8/8/8/8/8/8/R2K3R w KQ - 0 1')).toThrow();
  });

  it('rejects castling rights in a custom game state', () => {
    expect(() =>
      createCustomGame({
        board: { files: 8, ranks: 8 },
        pieces: [
          piece('white-king', 'king', 'white', { file: 5, rank: 1 }),
          piece('black-king', 'king', 'black', { file: 5, rank: 8 }),
        ],
        id: 'standard-chess',
        version: '0.1.0',
        displayName: 'Standard Chess',
        castlingRights: {
          black: { kingSide: false, queenSide: false },
          white: { kingSide: true, queenSide: true },
        },
      }),
    ).toThrow();
  });

  it('rejects an en passant square on the wrong rank', () => {
    expect(() => parseFen('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq e4 0 1')).toThrow();
  });

  it('rejects an en passant square for the wrong side to move', () => {
    expect(() => parseFen('4k3/8/8/8/4P3/8/8/4K3 w - e3 0 1')).toThrow();
  });

  it('rejects an en passant square without a pawn that just advanced', () => {
    expect(() => parseFen('4k3/8/8/8/8/8/8/4K3 b - e3 0 1')).toThrow();
  });

  it('rejects an en passant square that is occupied', () => {
    expect(() => parseFen('4k3/8/8/8/4P3/4n3/8/4K3 b - e3 0 1')).toThrow();
  });
});

describe('regression: frozen standard pieces', () => {
  const frozen = { statuses: [{ id: 'frozen', duration: 1 }] };

  const attackers: readonly (readonly [string, Piece])[] = [
    ['rook', piece('black-rook', 'rook', 'black', { file: 5, rank: 8 }, frozen)],
    ['bishop', piece('black-bishop', 'bishop', 'black', { file: 1, rank: 5 }, frozen)],
    ['queen', piece('black-queen', 'queen', 'black', { file: 5, rank: 4 }, frozen)],
    ['knight', piece('black-knight', 'knight', 'black', { file: 4, rank: 3 }, frozen)],
    ['pawn', piece('black-pawn', 'pawn', 'black', { file: 4, rank: 2 }, frozen)],
  ];

  for (const [name, attacker] of attackers) {
    it(`a frozen ${name} does not give check`, () => {
      const state = gameState([
        piece('white-king', 'king', 'white', { file: 5, rank: 1 }),
        piece('black-king', 'king', 'black', { file: 8, rank: 8 }),
        attacker,
      ]);

      expect(isInCheck(state, 'white')).toBe(false);
    });
  }

  it('an unfrozen attacker does give check', () => {
    const state = gameState([
      piece('white-king', 'king', 'white', { file: 5, rank: 1 }),
      piece('black-king', 'king', 'black', { file: 8, rank: 8 }),
      piece('black-rook', 'rook', 'black', { file: 5, rank: 8 }),
    ]);

    expect(isInCheck(state, 'white')).toBe(true);
  });

  it('a frozen rook cannot take part in castling', () => {
    const state = gameState(
      [
        piece('white-king', 'king', 'white', { file: 5, rank: 1 }),
        piece('white-rook', 'rook', 'white', { file: 8, rank: 1 }, frozen),
        piece('black-king', 'king', 'black', { file: 5, rank: 8 }),
      ],
      { white: { kingSide: true, queenSide: false } },
    );

    expect(generateLegalMoves(state).some((move) => move.castleSide === 'kingSide')).toBe(false);
  });

  it('an unfrozen rook can castle', () => {
    const state = gameState(
      [
        piece('white-king', 'king', 'white', { file: 5, rank: 1 }),
        piece('white-rook', 'rook', 'white', { file: 8, rank: 1 }),
        piece('black-king', 'king', 'black', { file: 5, rank: 8 }),
      ],
      { white: { kingSide: true, queenSide: false } },
    );

    expect(generateLegalMoves(state).some((move) => move.castleSide === 'kingSide')).toBe(true);
  });
});

function gameState(
  pieces: readonly Piece[],
  castling: Partial<Record<PlayerId, { kingSide: boolean; queenSide: boolean }>> = {},
): GameState {
  return chessState({ pieces, castlingRights: castling });
}

function piece(
  id: string,
  typeId: string,
  owner: PlayerId,
  position: Coordinate,
  state?: Record<string, unknown>,
): Piece {
  return { id, typeId, owner, position, ...(state === undefined ? {} : { state }) };
}
