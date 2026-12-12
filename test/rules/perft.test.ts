import { setImmediate } from 'node:timers/promises';

import type { GameState } from '../../src/index.js';
import { generateLegalMoves, parseFen } from '../../src/index.js';
import { applyMove } from '../../src/rules/apply-move.js';

/**
 * Perft counts the leaf nodes of the legal move tree. The reference numbers come
 * from the Chess Programming Wiki perft results. Any mismatch means move
 * generation, castling, en passant or promotion is wrong somewhere.
 */
async function perft(state: GameState, depth: number): Promise<number> {
  const moves = generateLegalMoves(state);

  if (depth === 1) {
    return moves.length;
  }

  // Lets the test runner breathe: a deep search would otherwise time it out.
  if (depth === 3) {
    await setImmediate();
  }

  let total = 0;
  for (const move of moves) {
    total += await perft(applyMove(state, move), depth - 1);
  }

  return total;
}

interface PerftPosition {
  readonly name: string;
  readonly fen: string;
  readonly nodes: readonly number[];
}

// Depth 1 is the first entry. Each position is searched as deep as stays fast.
const positions: readonly PerftPosition[] = [
  {
    name: 'start position',
    fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
    nodes: [20, 400, 8902, 197281],
  },
  {
    name: 'Kiwipete (castling, pins, en passant)',
    fen: 'r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1',
    nodes: [48, 2039, 97862],
  },
  {
    name: 'position 3 (en passant discovered check, rook endgame)',
    fen: '8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1',
    nodes: [14, 191, 2812, 43238, 674624],
  },
  {
    name: 'position 4 (promotions and castling rights)',
    fen: 'r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 w kq - 0 1',
    nodes: [6, 264, 9467],
  },
  {
    name: 'position 4 mirrored',
    fen: 'r2q1rk1/pP1p2pp/Q4n2/bbp1p3/Np6/1B3NBn/pPPP1PPP/R3K2R b KQ - 0 1',
    nodes: [6, 264, 9467],
  },
  {
    name: 'position 5 (promotion into check)',
    fen: 'rnbq1k1r/pp1Pbppp/2p5/8/2B5/8/PPP1NnPP/RNBQK2R w KQ - 1 8',
    nodes: [44, 1486, 62379],
  },
  {
    name: 'position 6 (symmetrical middlegame)',
    fen: 'r4rk1/1pp1qppp/p1np1n2/2b1p1B1/2B1P1b1/P1NP1N2/1PP1QPPP/R4RK1 w - - 0 10',
    nodes: [46, 2079, 89890],
  },
];

describe('perft', () => {
  for (const position of positions) {
    describe(position.name, () => {
      position.nodes.forEach((expected, index) => {
        const depth = index + 1;

        it(`depth ${String(depth)} has ${String(expected)} nodes`, async () => {
          expect(await perft(parseFen(position.fen), depth)).toBe(expected);
        }, 120_000);
      });
    });
  }
});
