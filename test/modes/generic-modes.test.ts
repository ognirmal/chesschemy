import { ChainDepthError, buildState, defineMode } from '../../src/core/index.js';
import type { GameMode } from '../../src/core/index.js';
import { startState } from '../../src/core/state.js';
import type { AbilityAction, GameState, Piece, PlayerId } from '../../src/index.js';
import type { AbilityDefinition } from '../../src/abilities/index.js';
import { changeResource, openReaction, teleportSourceToTarget } from '../../src/effects/index.js';
import type { EffectDefinition } from '../../src/effects/index.js';
import { slider } from '../../src/movement/index.js';
import { definePiece } from '../../src/pieces/index.js';
import {
  applyAction,
  eliminated,
  generateLegalMoves,
  getLegalActions,
  reachSquare,
  validateAction,
} from '../../src/rules/index.js';

/*
 * Three modes that share nothing with standard chess: no kings, other board
 * shapes, other turn structures and other ways to win. They exercise the core
 * only through the public API.
 */

const runner = definePiece({
  id: 'runner',
  displayName: 'Runner',
  movements: [slider({ directions: 'orthogonal' })],
});

function piece(id: string, typeId: string, owner: PlayerId, file: number, rank: number): Piece {
  return { id, typeId, owner, position: { file, rank } };
}

function begin(mode: GameMode, pieces: readonly Piece[], activePlayer: PlayerId = 'white') {
  return startState(buildState(mode, { pieces, activePlayer }));
}

function move(state: GameState, pieceId: string, file: number, rank: number): GameState {
  return applyAction(state, { kind: 'move', pieceId, to: { file, rank } });
}

describe('mode 1: skirmish (no king, two actions per turn, spend resources)', () => {
  const skirmish = defineMode({
    id: 'skirmish',
    version: '1.0.0',
    displayName: 'Skirmish',
    board: { files: 5, ranks: 5 },
    players: ['white', 'black'],
    pieceTypes: [runner],
    objectives: [eliminated],
    turn: {
      resources: { actions: 2 },
      getCost: (_state, action) => (action.kind === 'move' ? { actions: 1 } : undefined),
      afterAction: (state) => (state.turn.resources.actions === 0 ? 'end' : 'continue'),
    },
    setup: () => ({ pieces: [] }),
  });
  const pieces = [
    piece('w1', 'runner', 'white', 1, 1),
    piece('w2', 'runner', 'white', 2, 1),
    piece('b1', 'runner', 'black', 5, 5),
    piece('b2', 'runner', 'black', 4, 5),
  ];

  it('keeps the turn until both actions are spent', () => {
    const start = begin(skirmish, pieces);
    const afterFirst = move(start, 'w1', 1, 3);

    expect(afterFirst.turn.activePlayer).toBe('white');
    expect(afterFirst.turn.resources).toEqual({ actions: 1 });
    expect(afterFirst.turn.actionsTaken).toBe(1);

    const afterSecond = move(afterFirst, 'w2', 2, 3);

    expect(afterSecond.turn.activePlayer).toBe('black');
    expect(afterSecond.turn.resources).toEqual({ actions: 2 });
    expect(afterSecond.history).toHaveLength(2);
  });

  it('starts with no king and without any check rules', () => {
    const start = begin(skirmish, pieces);

    expect(start.result).toEqual({ kind: 'active' });
    expect(getLegalActions(start).every((action) => action.kind === 'move')).toBe(true);
  });

  it('wins by eliminating every enemy piece', () => {
    const state = begin(skirmish, [
      piece('w1', 'runner', 'white', 1, 1),
      piece('b1', 'runner', 'black', 1, 5),
    ]);
    const next = move(state, 'w1', 1, 5);

    expect(next.result).toEqual({ kind: 'won', winner: 'white', reason: 'eliminated' });
    expect(getLegalActions(next)).toEqual([]);
  });

  it('rejects a move that costs more than the player has', () => {
    const [first] = [begin(skirmish, pieces)];
    const poor: GameState = { ...first, turn: { ...first.turn, resources: { actions: 0 } } };

    expect(validateAction(poor, { kind: 'move', pieceId: 'w1', to: { file: 1, rank: 3 } })).toEqual(
      { valid: false, reason: 'Not enough resources for this action.' },
    );
  });
});

describe('mode 2: ambush (reaction windows)', () => {
  const alarm: AbilityDefinition = {
    id: 'alarm',
    kind: 'active',
    displayName: 'Alarm',
    effects: [openReaction({ actionKinds: ['move'], reason: 'dodge' })],
  };
  const sentinel = definePiece({ id: 'sentinel', displayName: 'Sentinel', abilities: [alarm] });
  const ambush = defineMode({
    id: 'ambush',
    version: '1.0.0',
    displayName: 'Ambush',
    board: { files: 4, ranks: 4 },
    players: ['white', 'black'],
    pieceTypes: [runner, sentinel],
    objectives: [eliminated],
    setup: () => ({ pieces: [] }),
  });
  const pieces = [
    piece('w-sentinel', 'sentinel', 'white', 1, 1),
    piece('w-runner', 'runner', 'white', 2, 1),
    piece('b-runner', 'runner', 'black', 4, 4),
  ];
  const ring = { kind: 'ability', pieceId: 'w-sentinel', abilityId: 'alarm' };

  it('hands the decision to the opponent', () => {
    const waiting = applyAction(begin(ambush, pieces), ring);

    expect(waiting.turn.awaiting).toMatchObject({ player: 'black', reason: 'dodge' });
    expect(waiting.turn.activePlayer).toBe('white');
    expect(getLegalActions(waiting).map((action) => action.kind)).toEqual(
      expect.arrayContaining(['move', 'pass']),
    );
    expect(getLegalActions(waiting).every((action) => action.pieceId !== 'w-runner')).toBe(true);
  });

  it('refuses actions from the wrong player or of the wrong kind', () => {
    const waiting = applyAction(begin(ambush, pieces), ring);

    expect(
      validateAction(waiting, { kind: 'move', pieceId: 'w-runner', to: { file: 2, rank: 3 } }),
    ).toEqual({ valid: false, reason: 'Move is not legal.' });
    expect(validateAction(waiting, ring)).toEqual({
      valid: false,
      reason: expect.stringContaining('Waiting for black') as string,
    });
  });

  it('lets the opponent answer, then the turn moves on', () => {
    const waiting = applyAction(begin(ambush, pieces), ring);
    const answered = move(waiting, 'b-runner', 4, 2);

    expect(answered.turn.awaiting).toBeUndefined();
    expect(answered.turn.activePlayer).toBe('black');
    expect(answered.pieces.find((candidate) => candidate.id === 'b-runner')?.position).toEqual({
      file: 4,
      rank: 2,
    });
  });

  it('accepts a pass as the answer', () => {
    const waiting = applyAction(begin(ambush, pieces), ring);
    const passed = applyAction(waiting, { kind: 'pass' });

    expect(passed.turn.awaiting).toBeUndefined();
    expect(passed.turn.activePlayer).toBe('black');
  });

  it('cannot open a second window while one is open', () => {
    const waiting = applyAction(begin(ambush, pieces), ring);

    expect(() => applyAction(waiting, ring)).toThrow();
  });
});

describe('mode 3: crossing (holes in the board, reach a square to win)', () => {
  const crossing = defineMode({
    id: 'crossing',
    version: '1.0.0',
    displayName: 'Crossing',
    board: {
      files: 5,
      ranks: 5,
      blocked: [
        { file: 3, rank: 3 },
        { file: 3, rank: 4 },
      ],
    },
    players: ['white', 'black'],
    pieceTypes: [runner],
    objectives: [reachSquare([{ file: 5, rank: 5 }])],
    setup: () => ({ pieces: [] }),
  });

  it('never slides through a blocked square', () => {
    const state = begin(crossing, [
      piece('w1', 'runner', 'white', 1, 3),
      piece('b1', 'runner', 'black', 5, 1),
    ]);
    const targets = generateLegalMoves(state)
      .filter((candidate) => candidate.pieceId === 'w1')
      .map((candidate) => `${String(candidate.to.file)},${String(candidate.to.rank)}`)
      .sort();

    expect(targets).toEqual(['1,1', '1,2', '1,4', '1,5', '2,3'].sort());
  });

  it('wins for whoever reaches the goal first', () => {
    const state = begin(crossing, [
      piece('w1', 'runner', 'white', 1, 5),
      piece('b1', 'runner', 'black', 5, 1),
    ]);
    const next = move(state, 'w1', 2, 5);
    expect(next.result).toEqual({ kind: 'active' });

    const afterBlack = move(next, 'b1', 5, 4);
    expect(afterBlack.result).toEqual({ kind: 'active' });

    const afterWhite = move(afterBlack, 'w1', 2, 4);
    const finished = move(afterWhite, 'b1', 5, 5);
    expect(finished.result).toEqual({ kind: 'won', winner: 'black', reason: 'reach-square' });
  });
});

describe('trigger order and chain depth', () => {
  function logTo(label: string): EffectDefinition {
    return {
      id: `log-${label}`,
      description: `Records ${label}.`,
      apply: ({ state }) => ({
        ...state,
        data: { ...state.data, log: [...((state.data.log as string[] | undefined) ?? []), label] },
      }),
    };
  }

  function watcher(id: string, priority: number | undefined): AbilityDefinition {
    return {
      id,
      kind: 'triggered',
      displayName: id,
      ...(priority === undefined ? {} : { priority }),
      shouldTrigger: ({ event }) => event?.kind === 'piece:moved',
      effects: [logTo(id)],
    };
  }

  it('runs triggers by priority, then by board order', () => {
    const watching = definePiece({
      id: 'watching',
      displayName: 'Watching',
      abilities: [watcher('late', 5), watcher('early', -5), watcher('middle', undefined)],
    });
    const mode = defineMode({
      id: 'order',
      version: '1.0.0',
      displayName: 'Order',
      board: { files: 4, ranks: 4 },
      players: ['white', 'black'],
      pieceTypes: [runner, watching],
      objectives: [eliminated],
      setup: () => ({ pieces: [] }),
    });
    const state = begin(mode, [
      piece('w-runner', 'runner', 'white', 1, 1),
      piece('b-watching', 'watching', 'black', 4, 4),
    ]);

    expect(move(state, 'w-runner', 1, 2).data.log).toEqual(['early', 'middle', 'late']);
    expect(move(state, 'w-runner', 1, 2).data).toEqual(move(state, 'w-runner', 1, 2).data);
  });

  it('stops a trigger that keeps retriggering itself at the chain depth limit', () => {
    const echo: AbilityDefinition = {
      id: 'echo',
      kind: 'triggered',
      displayName: 'Echo',
      target: { range: 5, occupancy: 'empty' },
      shouldTrigger: ({ event, source }) =>
        event?.kind === 'piece:moved' && event.piece.id === source.id,
      resolveTarget: ({ source }) => ({ file: source.position.file === 1 ? 2 : 1, rank: 1 }),
      effects: [teleportSourceToTarget()],
    };
    const bouncer = definePiece({
      id: 'bouncer',
      displayName: 'Bouncer',
      movements: [slider({ directions: 'orthogonal' })],
      abilities: [echo],
    });
    const mode = defineMode({
      id: 'echo-chamber',
      version: '1.0.0',
      displayName: 'Echo Chamber',
      board: { files: 4, ranks: 4 },
      players: ['white', 'black'],
      pieceTypes: [bouncer, runner],
      objectives: [eliminated],
      chainDepthLimit: 4,
      setup: () => ({ pieces: [] }),
    });
    const state = begin(mode, [
      piece('w-bouncer', 'bouncer', 'white', 1, 1),
      piece('b-runner', 'runner', 'black', 4, 4),
    ]);

    expect(() => move(state, 'w-bouncer', 1, 2)).toThrow(ChainDepthError);
    // The input state is untouched by the failed action.
    expect(state.history).toEqual([]);
  });

  it('spends and refunds a resource through effects', () => {
    const gain = changeResource('mana', 2);
    const mode = defineMode({
      id: 'mana',
      version: '1.0.0',
      displayName: 'Mana',
      board: { files: 3, ranks: 3 },
      players: ['white', 'black'],
      pieceTypes: [runner],
      objectives: [eliminated],
      setup: () => ({ pieces: [] }),
    });
    const state = begin(mode, [
      piece('w1', 'runner', 'white', 1, 1),
      piece('b1', 'runner', 'black', 3, 3),
    ]);
    const [source] = state.pieces;
    if (source === undefined) {
      throw new Error('missing piece');
    }
    const action: AbilityAction = { kind: 'ability', pieceId: source.id, abilityId: 'x' };
    const context = {
      state,
      source,
      action,
      ability: { id: 'x', kind: 'active', displayName: 'X', effects: [] } as AbilityDefinition,
    };

    expect(gain.apply(context).turn.resources.mana).toBe(2);
    expect(() => changeResource('mana', -1).apply(context)).toThrow('Not enough mana.');
  });
});
