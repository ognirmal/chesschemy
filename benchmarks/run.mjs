/**
 * Performance benchmarks for the built package. Run `npm run build` first.
 *
 * Each case has a budget in milliseconds per run. Budgets are several times the
 * time measured on a developer machine, so slow CI runners pass and a real
 * regression (such as a lookup that scans the whole board again) fails.
 */
import { performance } from 'node:perf_hooks';

import {
  activateAbility,
  applyAction,
  crazyhouseMode,
  createGame,
  createModeFromDefinition,
  fogOfWarMode,
  getPlayerView,
  makeMove,
  generateLegalMoves,
  getLegalActions,
  getPieceAt,
  getPieceById,
  parseFen,
} from '../dist/index.js';

const SAMPLES = 7;
const MIN_SAMPLE_MS = 100;

const middlegame = parseFen('r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1');
const start = createGame();

const largeMode = createModeFromDefinition({
  schemaVersion: 1,
  id: 'bench-large',
  version: '1.0.0',
  displayName: 'Large board',
  board: { files: 20, ranks: 20, blocked: ['j10', 'k10', 'j11', 'k11'] },
  pieceTypes: [
    {
      id: 'guard',
      displayName: 'Guard',
      royal: true,
      movements: [{ type: 'stepper', directions: 'all' }],
    },
    {
      id: 'lancer',
      displayName: 'Lancer',
      movements: [{ type: 'slider', directions: 'all' }],
      abilities: [
        {
          id: 'freeze',
          kind: 'active',
          displayName: 'Freeze',
          target: { range: 20, occupancy: 'enemy' },
          effects: [{ type: 'add-target-status', status: { id: 'frozen', duration: 1 } }],
        },
      ],
    },
  ],
  setup: { pieces: createLargeSetup() },
  objectives: [{ type: 'royal-captured' }],
});
const large = createGame({ mode: largeMode });

function createLargeSetup() {
  const pieces = [
    { type: 'guard', owner: 'white', at: 'a1' },
    { type: 'guard', owner: 'black', at: 't20' },
  ];

  for (const file of 'abcdefghijklmnopqrst') {
    pieces.push({ type: 'lancer', owner: 'white', at: `${file}2` });
    pieces.push({ type: 'lancer', owner: 'black', at: `${file}19` });
  }

  return pieces;
}

function perft(state, depth) {
  const moves = generateLegalMoves(state);
  return depth === 1
    ? moves.length
    : moves.reduce((total, move) => total + perft(applyAction(state, move), depth - 1), 0);
}

const fog = createGame({ mode: fogOfWarMode });
// Both sides have traded a pawn, so white can drop one on any free square.
const drops = ['e4', 'd5', 'exd5', 'Qxd5'].reduce(
  (state, move) => makeMove(state, move),
  createGame({ mode: crazyhouseMode }),
);

const squares = [];
for (let file = 1; file <= 20; file += 1) {
  for (let rank = 1; rank <= 20; rank += 1) {
    squares.push({ file, rank });
  }
}

const cases = [
  {
    name: 'crazyhouse actions with a drop',
    budget: 100,
    run: () => getLegalActions(drops),
  },
  {
    name: 'fog of war player view',
    budget: 40,
    run: () => getPlayerView(fog, 'white'),
  },
  {
    name: 'legal moves, chess middlegame',
    budget: 40,
    run: () => generateLegalMoves(middlegame),
  },
  {
    name: 'perft depth 2 from the start',
    budget: 400,
    run: () => perft(start, 2),
  },
  {
    name: 'board queries, 400 squares',
    budget: 2,
    run: () => {
      for (const square of squares) {
        const piece = getPieceAt(large, square);
        if (piece !== undefined) {
          getPieceById(large, piece.id);
        }
      }
    },
  },
  {
    name: 'legal actions, 20x20 board',
    budget: 1500,
    run: () => getLegalActions(large),
  },
  {
    name: 'ability and effect resolution',
    budget: 300,
    run: () =>
      activateAbility(large, {
        pieceId: 'white-lancer-1',
        abilityId: 'freeze',
        target: { file: 1, rank: 19 },
      }),
  },
];

function measure(run) {
  run();
  const samples = [];

  for (let sample = 0; sample < SAMPLES; sample += 1) {
    const began = performance.now();
    let runs = 0;
    do {
      run();
      runs += 1;
    } while (performance.now() - began < MIN_SAMPLE_MS);
    samples.push((performance.now() - began) / runs);
  }

  return samples.sort((left, right) => left - right)[Math.floor(SAMPLES / 2)];
}

let failed = false;
console.log('case'.padEnd(34), 'ms/run'.padStart(10), 'budget'.padStart(8));

for (const { name, budget, run } of cases) {
  const time = measure(run);
  const over = time > budget;
  failed ||= over;
  console.log(
    name.padEnd(34),
    time.toFixed(3).padStart(10),
    String(budget).padStart(8),
    over ? ' OVER BUDGET' : '',
  );
}

if (failed) {
  process.exitCode = 1;
}
