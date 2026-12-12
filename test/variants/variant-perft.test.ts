import {
  antichessMode,
  atomicMode,
  chess960Mode,
  crazyhouseMode,
  hordeMode,
  kingOfTheHillMode,
  racingKingsMode,
  threeCheckMode,
} from '../../src/variants/index.js';
import { createGame } from '../../src/index.js';
import type { GameState } from '../../src/index.js';
import { perft, variantPosition } from '../support/perft.js';

/**
 * Reference node counts published by other variant engines (python-chess,
 * shakmaty and Fairy-Stockfish test suites). A mismatch means a rule is wrong.
 */
interface Case {
  readonly name: string;
  readonly state: () => GameState;
  readonly nodes: readonly number[];
}

/** A Chess960 position whose rooks may still castle from the given files. */
function chess960Position(fen: string, white: [number, number], black: [number, number]) {
  const [whiteQueenSide, whiteKingSide] = white;
  const [blackQueenSide, blackKingSide] = black;
  const both = { kingSide: true, queenSide: true };

  return variantPosition(chess960Mode, fen, {
    castlingRights: { white: both, black: both },
    castlingFiles: {
      white: { queenSide: whiteQueenSide, kingSide: whiteKingSide },
      black: { queenSide: blackQueenSide, kingSide: blackKingSide },
    },
  });
}

/** A crazyhouse position with bare kings and pieces in hand. */
function pocketPosition(
  white: Readonly<Record<string, number>>,
  black: Readonly<Record<string, number>>,
) {
  const empty = { pawn: 0, knight: 0, bishop: 0, rook: 0, queen: 0 };
  return variantPosition(crazyhouseMode, '2k5/8/8/8/8/8/8/4K3 w', {
    pockets: { white: { ...empty, ...white }, black: { ...empty, ...black } },
  });
}

const oneOfEach = { queen: 1, rook: 1, bishop: 1, knight: 1, pawn: 1 };

const cases: readonly Case[] = [
  {
    name: 'atomic start',
    state: () => createGame({ mode: atomicMode }),
    nodes: [20, 400, 8902, 197326],
  },
  {
    name: 'antichess start',
    state: () => createGame({ mode: antichessMode }),
    nodes: [20, 400, 8067, 153299],
  },
  {
    name: 'racing kings start',
    state: () => createGame({ mode: racingKingsMode }),
    nodes: [21, 421, 11264],
  },
  {
    name: 'horde start',
    state: () => createGame({ mode: hordeMode }),
    nodes: [8, 128, 1274, 23310],
  },
  {
    name: 'king of the hill start',
    state: () => createGame({ mode: kingOfTheHillMode }),
    nodes: [20, 400, 8902],
  },
  {
    name: 'three-check start',
    state: () => createGame({ mode: threeCheckMode }),
    nodes: [20, 400, 8902],
  },
  {
    name: 'crazyhouse start',
    state: () => createGame({ mode: crazyhouseMode }),
    nodes: [20, 400, 8902],
  },
  {
    name: 'crazyhouse queen and knight in hand',
    state: () => pocketPosition({ queen: 1 }, { knight: 1 }),
    nodes: [67, 3083],
  },
  {
    name: 'crazyhouse every piece in hand',
    state: () => pocketPosition(oneOfEach, oneOfEach),
    nodes: [301, 75353],
  },
  {
    name: 'chess960 position with castling',
    state: () =>
      chess960Position('bqnb1rkr/pp3ppp/3ppn2/2p5/5P2/P2P4/NPP1P1PP/BQ1BNRKR w', [6, 8], [6, 8]),
    nodes: [21, 528, 12189],
  },
];

describe('variant perft', () => {
  for (const { name, state, nodes } of cases) {
    it(`${name}: ${nodes.join(', ')}`, async () => {
      const start = state();
      const counted: number[] = [];
      for (let depth = 1; depth <= nodes.length; depth += 1) {
        counted.push(await perft(start, depth));
      }

      expect(counted).toEqual(nodes);
    }, 600_000);
  }
});
