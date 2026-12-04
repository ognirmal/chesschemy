import type { Coordinate, GameState, Piece, PlayerId } from '../../src/index.js';
import { formatSan, createGame, makeMove, getPieceAt, validateMove } from '../../src/index.js';

describe('SAN and one-string move input', () => {
  it('applies pawn, coordinate, and piece moves from one string', () => {
    let game = createGame();

    game = makeMove(game, 'e4');
    expect(getPieceAt(game, 'e4')?.id).toBe('white-pawn-5');

    game = makeMove(game, 'e7e5');
    expect(getPieceAt(game, 'e5')?.id).toBe('black-pawn-5');

    game = makeMove(game, 'Nf3');
    expect(getPieceAt(game, 'f3')?.id).toBe('white-knight-7');
  });

  it('applies captures and castling from SAN', () => {
    let game = createGame();

    game = makeMove(game, 'e4');
    game = makeMove(game, 'd5');
    game = makeMove(game, 'exd5');

    expect(getPieceAt(game, 'd5')?.id).toBe('white-pawn-5');

    game = createGame();
    game = makeMove(game, 'e4');
    game = makeMove(game, 'e5');
    game = makeMove(game, 'Nf3');
    game = makeMove(game, 'Nc6');
    game = makeMove(game, 'Bc4');
    game = makeMove(game, 'Nf6');
    game = makeMove(game, 'O-O');

    expect(getPieceAt(game, 'g1')?.typeId).toBe('king');
    expect(getPieceAt(game, 'f1')?.typeId).toBe('rook');
  }, 10_000);

  it('applies promotion from SAN', () => {
    const game = gameState([
      piece('white-pawn', 'pawn', 'white', { file: 1, rank: 7 }),
      piece('white-king', 'king', 'white', { file: 5, rank: 1 }),
      piece('black-king', 'king', 'black', { file: 5, rank: 8 }),
    ]);

    const nextGame = makeMove(game, 'a8=Q');

    expect(getPieceAt(nextGame, 'a8')?.typeId).toBe('queen');
  });

  it('accepts checkmate suffixes in SAN', () => {
    let game = createGame();

    game = makeMove(game, 'f3');
    game = makeMove(game, 'e5');
    game = makeMove(game, 'g4');

    expect(validateMove(game, 'Qh4#')).toMatchObject({ valid: true });

    game = makeMove(game, 'Qh4#');
    expect(game.result).toEqual({
      kind: 'won',
      winner: 'black',
      reason: 'checkmate',
    });
  });

  it('formats legal moves as SAN', () => {
    const game = createGame();
    const validation = validateMove(game, 'e4');

    if (!validation.valid) {
      throw new Error(validation.reason);
    }

    expect(formatSan(game, validation.move)).toBe('e4');
  });
});

function gameState(pieces: readonly Piece[], activePlayer: PlayerId = 'white'): GameState {
  return {
    board: { files: 8, ranks: 8 },
    pieces,
    turn: {
      activePlayer,
      fullMove: 1,
      halfMoveClock: 0,
    },
    ruleset: {
      id: 'standard-chess',
      version: '0.1.0',
      displayName: 'Standard Chess',
    },
    standard: {
      castlingRights: {
        black: { kingSide: false, queenSide: false },
        white: { kingSide: false, queenSide: false },
      },
    },
    history: [],
    result: { kind: 'active' },
  };
}

function piece(id: string, typeId: string, owner: PlayerId, position: Coordinate): Piece {
  return {
    id,
    typeId: typeId,
    owner,
    position,
  };
}
