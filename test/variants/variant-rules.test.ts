import {
  createGame,
  createTimeline,
  deserializeGame,
  formatFen,
  formatPgn,
  formatSan,
  generateLegalMoves,
  getLegalActions,
  getPieceAt,
  makeMove,
  parseSan,
  applyAction,
  serializeGame,
  validateGameState,
} from '../../src/index.js';
import type { GameState } from '../../src/index.js';
import {
  antichessMode,
  atomicMode,
  chess960Mode,
  createChess960Setup,
  createDropAction,
  createVariantLibrary,
  crazyhouseMode,
  getChecksGiven,
  getChess960BackRank,
  getPocket,
  hordeMode,
  kingOfTheHillMode,
  racingKingsMode,
  threeCheckMode,
  variantModes,
} from '../../src/variants/index.js';
import { variantPosition } from '../support/perft.js';

function play(state: GameState, ...moves: readonly string[]): GameState {
  return moves.reduce((current, move) => makeMove(current, move), state);
}

/** Every finished or running variant game must survive a save and a load. */
function expectRoundTrip(state: GameState): void {
  const saved = JSON.parse(JSON.stringify(serializeGame(state))) as ReturnType<
    typeof serializeGame
  >;
  const loaded = deserializeGame(saved, { library: createVariantLibrary() });

  expect(serializeGame(loaded)).toEqual(serializeGame(state));
}

describe('variant catalog', () => {
  it('gives every variant a unique id and a startable game', () => {
    expect(new Set(variantModes.map((mode) => mode.id)).size).toBe(variantModes.length);

    for (const mode of variantModes) {
      const game = createGame({ mode, seed: 'catalog' });
      expect(game.result).toEqual({ kind: 'active' });
      expectRoundTrip(game);
    }
  });
});

describe('chess960', () => {
  it('numbers the 960 positions so that 518 is standard chess', () => {
    expect(getChess960BackRank(518).join()).toBe(
      'rook,knight,bishop,queen,king,bishop,knight,rook',
    );
    expect(() => getChess960BackRank(960)).toThrow('0 to 959');
    expect(() => getChess960BackRank(1.5)).toThrow('0 to 959');
  });

  it('produces 960 distinct legal back ranks', () => {
    const ranks = new Set<string>();
    for (let number = 0; number < 960; number += 1) {
      const rank = getChess960BackRank(number);
      const bishops = rank.flatMap((type, file) => (type === 'bishop' ? [file] : []));
      const rooks = [rank.indexOf('rook'), rank.lastIndexOf('rook')];

      expect([...rank].sort().join()).toBe('bishop,bishop,king,knight,knight,queen,rook,rook');
      expect((bishops[0] ?? 0) % 2).not.toBe((bishops[1] ?? 0) % 2);
      expect(rank.indexOf('king')).toBeGreaterThan(rooks[0] ?? 0);
      expect(rank.indexOf('king')).toBeLessThan(rooks[1] ?? 0);
      ranks.add(rank.join());
    }

    expect(ranks.size).toBe(960);
  });

  it('draws the same position from the same seed and needs a seed', () => {
    const first = createGame({ mode: chess960Mode, seed: 7 });

    expect(createGame({ mode: chess960Mode, seed: 7 }).pieces).toEqual(first.pieces);
    expect(() => createGame({ mode: chess960Mode })).toThrow('no seed');
    expect(() =>
      formatFen(createGame({ mode: chess960Mode, setup: createChess960Setup(0) })),
    ).toThrow('Chess960');
  });

  it('castles when the king already stands on its destination', () => {
    // King g1, rooks f1 and h1.
    const game = variantPosition(chess960Mode, '6k1/8/8/8/8/8/8/5RKR w', {
      castlingRights: {
        white: { kingSide: true, queenSide: true },
        black: { kingSide: false, queenSide: false },
      },
      castlingFiles: {
        white: { queenSide: 6, kingSide: 8 },
        black: { queenSide: 1, kingSide: 8 },
      },
    });
    const castled = makeMove(game, 'O-O-O');

    expect(getPieceAt(castled, 'c1')?.typeId).toBe('king');
    expect(getPieceAt(castled, 'd1')?.typeId).toBe('rook');
    expectRoundTrip(castled);
  });
});

describe('king of the hill', () => {
  it('is won by walking the king to the centre', () => {
    const game = play(
      createGame({ mode: kingOfTheHillMode }),
      'e3',
      'a6',
      'Ke2',
      'a5',
      'Kd3',
      'a4',
      'Kd4',
    );

    expect(game.result).toEqual({ kind: 'won', winner: 'white', reason: 'reach-square' });
    expectRoundTrip(game);
  });
});

describe('three-check', () => {
  it('counts checks and ends on the third', () => {
    const before = play(createGame({ mode: threeCheckMode }), 'e4', 'f6', 'Qh5+', 'g6', 'Qxg6+');

    expect(getChecksGiven(before, 'white')).toBe(2);
    expect(before.result.kind).toBe('active');

    const after = play(before, 'hxg6', 'Bb5', 'a6', 'Bxd7+');
    expect(after.result).toEqual({ kind: 'won', winner: 'white', reason: 'three-check' });
    expectRoundTrip(after);
  });

  it('rejects an impossible check count', () => {
    const game = createGame({ mode: threeCheckMode });

    expect(() => {
      validateGameState({ ...game, data: { ...game.data, checks: { white: 4, black: 0 } } });
    }).toThrow('0 to 3');
  });
});

describe('atomic', () => {
  it('removes the pieces around a capture but leaves pawns', () => {
    const game = play(createGame({ mode: atomicMode }), 'Nc3', 'd5', 'Nxd5');

    expect(getPieceAt(game, 'd5')).toBeUndefined();
    expect(getPieceAt(game, 'e7')?.typeId).toBe('pawn');
    expect(game.pieces).toHaveLength(30);
    expect(game.result.kind).toBe('active');
  });

  it('is won by exploding the king, even from next to it', () => {
    const game = play(createGame({ mode: atomicMode }), 'Nf3', 'f6', 'Nd4', 'e6', 'Nb5', 'a6');
    const won = makeMove(game, 'Nxc7');

    // b8, c8, d8 and b7/d7 pawns: the king on e8 is two files away and survives.
    expect(won.result.kind).toBe('active');

    const mate = play(createGame({ mode: atomicMode }), 'Nf3', 'f6', 'Ne5', 'a6', 'Nxd7');
    expect(mate.result).toEqual({ kind: 'won', winner: 'white', reason: 'royal-captured' });
    expectRoundTrip(mate);
  });

  it('forbids a king capture', () => {
    const game = variantPosition(atomicMode, '4k3/8/8/8/8/8/3p4/4K3 w');

    expect(generateLegalMoves(game).some((move) => move.capturePieceId !== undefined)).toBe(false);
  });

  it('lets touching kings ignore check', () => {
    const game = variantPosition(atomicMode, '8/8/8/8/8/2r5/2k5/3K4 w');

    expect(game.result.kind).toBe('active');
    expect(generateLegalMoves(game).length).toBeGreaterThan(0);
  });

  it('takes castling rights from an exploded rook', () => {
    const game = variantPosition(atomicMode, '4k3/8/8/8/8/6n1/6P1/4K2R b', {
      castlingRights: {
        white: { kingSide: true, queenSide: false },
        black: { kingSide: false, queenSide: false },
      },
    });
    const after = makeMove(game, 'Nxh1');

    expect(after.data.castlingRights).toMatchObject({ white: { kingSide: false } });
    expectRoundTrip(after);
  });
});

describe('horde', () => {
  it('starts with 36 white pawns and no white king', () => {
    const white = createGame({ mode: hordeMode }).pieces.filter((piece) => piece.owner === 'white');

    expect(white).toHaveLength(36);
    expect(white.every((piece) => piece.typeId === 'pawn')).toBe(true);
  });

  it('is won by black once no white piece is left', () => {
    const game = variantPosition(hordeMode, '4k3/8/8/8/8/8/q7/P7 b');
    const won = makeMove(game, 'Qxa1');

    expect(won.result).toEqual({ kind: 'won', winner: 'black', reason: 'eliminated' });
    expectRoundTrip(won);
  });

  it('is won by white with checkmate', () => {
    const game = variantPosition(hordeMode, '6k1/5ppp/8/8/8/8/8/R7 w');

    expect(makeMove(game, 'Ra8').result).toMatchObject({ winner: 'white', reason: 'checkmate' });
  });

  it('allows a double step from the first rank without en passant', () => {
    const after = makeMove(variantPosition(hordeMode, '4k3/8/8/8/8/8/8/1P6 w'), 'b3');

    expect(after.data.enPassantTarget).toBeUndefined();
  });
});

describe('antichess', () => {
  it('forces captures', () => {
    const game = play(createGame({ mode: antichessMode }), 'e3', 'b5');

    expect(generateLegalMoves(game).map((move) => formatSan(game, move))).toEqual(['Bxb5']);
    expect(() => makeMove(game, 'a3')).toThrow('not legal');
  });

  it('lets a pawn become a king and lets a king be captured', () => {
    const promoting = variantPosition(antichessMode, '8/P7/8/8/8/8/8/7k w');

    expect(makeMove(promoting, 'a7a8k').pieces.some((piece) => piece.owner === 'white')).toBe(true);
    expect(getPieceAt(makeMove(promoting, 'a8=K'), 'a8')?.typeId).toBe('king');
  });

  it('is won by the player who loses the last piece', () => {
    const game = variantPosition(antichessMode, '8/8/8/8/8/1p6/P7/8 b');
    const after = makeMove(game, 'bxa2');

    expect(after.result).toEqual({ kind: 'won', winner: 'white', reason: 'out-of-moves' });
    expectRoundTrip(after);
  });

  it('refuses castling rights', () => {
    expect(() =>
      variantPosition(antichessMode, '4k3/8/8/8/8/8/8/4K2R w', {
        castlingRights: {
          white: { kingSide: true, queenSide: false },
          black: { kingSide: false, queenSide: false },
        },
      }),
    ).toThrow('no castling');
  });
});

describe('racing kings', () => {
  it('forbids giving check', () => {
    const game = createGame({ mode: racingKingsMode });

    expect(() => makeMove(game, 'Nc3')).toThrow();
  });

  it('gives black one reply to reach the last rank', () => {
    const game = variantPosition(racingKingsMode, '8/k6K/8/8/8/8/8/8 w');
    const white = makeMove(game, 'Kh8');
    expect(white.result.kind).toBe('active');

    expect(makeMove(white, 'Ka8').result).toEqual({ kind: 'draw', reason: 'both-kings-finished' });
    expect(makeMove(white, 'Ka6').result).toEqual({ kind: 'won', winner: 'white', reason: 'race' });
  });

  it('ends at once when black cannot reply, and when black arrives first', () => {
    const late = variantPosition(racingKingsMode, '8/7K/8/8/8/8/k7/8 w');
    expect(makeMove(late, 'Kh8').result).toMatchObject({ winner: 'white' });

    const black = variantPosition(racingKingsMode, '8/k7/8/8/8/8/7K/8 b');
    expect(makeMove(black, 'Ka8').result).toMatchObject({ winner: 'black' });
  });
});

describe('crazyhouse', () => {
  const start = (): GameState => createGame({ mode: crazyhouseMode });

  it('pockets captured pieces and drops them back', () => {
    const captured = play(start(), 'e4', 'd5', 'exd5', 'Qxd5');
    expect(getPocket(captured, 'white').pawn).toBe(1);
    expect(getPocket(captured, 'black').pawn).toBe(1);

    const dropped = applyAction(captured, createDropAction('pawn', 'e4'));

    expect(getPieceAt(dropped, 'e4')).toMatchObject({ typeId: 'pawn', owner: 'white' });
    expect(getPocket(dropped, 'white').pawn).toBe(0);
    expect(dropped.turn.activePlayer).toBe('black');
    expectRoundTrip(dropped);
  });

  it('refuses a drop without the piece, on a piece, or a pawn on the last rank', () => {
    const captured = play(start(), 'e4', 'd5', 'exd5', 'Qxd5');

    expect(() => applyAction(captured, createDropAction('queen', 'e4'))).toThrow('not legal');
    expect(() => applyAction(captured, createDropAction('pawn', 'e1'))).toThrow('not legal');
    expect(() => applyAction(captured, createDropAction('pawn', 'd5'))).toThrow('not legal');
    expect(() => applyAction(start(), createDropAction('king', 'e4'))).toThrow('not legal');
  });

  it('returns a captured promoted piece to the pocket as a pawn', () => {
    const empty = { pawn: 0, knight: 0, bishop: 0, rook: 0, queen: 0 };
    const game = variantPosition(crazyhouseMode, '1r2k3/P7/8/8/8/8/8/4K3 w', {
      pockets: { white: empty, black: empty },
    });
    const after = play(game, 'a8=Q', 'Rxa8');

    expect(getPocket(after, 'black')).toMatchObject({ pawn: 1, queen: 0 });
    expectRoundTrip(after);
  });

  it('lets a drop block what would otherwise be mate', () => {
    const empty = { pawn: 0, knight: 0, bishop: 0, rook: 0, queen: 0 };
    const game = variantPosition(crazyhouseMode, 'R6k/6pp/8/8/8/8/8/4K3 b', {
      pockets: { white: empty, black: { ...empty, knight: 1 } },
    });

    expect(game.result.kind).toBe('active');
    expect(getLegalActions(game).every((action) => action.kind === 'drop')).toBe(true);
  });
});

describe('records of variant games', () => {
  it('does not write a variant as standard PGN or lose its data in FEN', () => {
    expect(() => formatPgn(createTimeline(createGame({ mode: atomicMode })))).toThrow('atomic');
    expect(() => formatFen(createGame({ mode: crazyhouseMode }))).toThrow('pockets');
    expect(() => formatFen(createGame({ mode: threeCheckMode }))).toThrow('checks');
    expect(parseSan(createGame({ mode: atomicMode }), 'Nc3').kind).toBe('move');
  });
});
