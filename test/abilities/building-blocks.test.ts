import { buildState, defineMode } from '../../src/core/index.js';
import type { GameMode } from '../../src/core/index.js';
import { startState } from '../../src/core/state.js';
import type { GameState, Piece, PlayerId } from '../../src/index.js';
import {
  allOf,
  anyOf,
  createActiveAbility,
  createCapturePrevention,
  createTriggeredAbility,
  hasResource,
  hasSourceStatus,
  isTurnOf,
  matchesEventPiece,
  negate,
} from '../../src/abilities/index.js';
import type { AbilityContext } from '../../src/abilities/index.js';
import { addSourceStatus, removeTargetPiece } from '../../src/effects/index.js';
import { getEventPiece, getEventSquare } from '../../src/events/index.js';
import type { GameEvent } from '../../src/events/index.js';
import { slider, stepper } from '../../src/movement/index.js';
import { definePiece } from '../../src/pieces/index.js';
import {
  applyAction,
  eliminated,
  generateLegalMoves,
  validateAction,
} from '../../src/rules/index.js';
import { createStatus } from '../../src/statuses/index.js';

const runner = definePiece({
  id: 'runner',
  displayName: 'Runner',
  movements: [slider({ directions: 'orthogonal' })],
});

const avenger = definePiece({
  id: 'avenger',
  displayName: 'Avenger',
  movements: [stepper({ directions: 'all' })],
  abilities: [
    createTriggeredAbility({
      id: 'revenge',
      displayName: 'Revenge',
      on: 'piece:captured',
      when: matchesEventPiece({ role: 'subject', isSource: true }),
      targetFrom: 'event-at',
      target: { range: 0, includeSelf: true, occupancy: 'enemy' },
      effects: [removeTargetPiece()],
    }),
  ],
});

const guardian = definePiece({
  id: 'guardian',
  displayName: 'Guardian',
  abilities: [createCapturePrevention({ id: 'shield', displayName: 'Shield', of: 'allies' })],
});

const caster = definePiece({
  id: 'caster',
  displayName: 'Caster',
  abilities: [
    createActiveAbility({
      id: 'bolt',
      displayName: 'Bolt',
      cost: { mana: 1 },
      consumesTurn: false,
      when: hasResource('mana'),
      target: { range: 3, occupancy: 'enemy' },
      effects: [removeTargetPiece()],
    }),
    createActiveAbility({
      id: 'focus',
      displayName: 'Focus',
      when: negate(hasSourceStatus('focused')),
      effects: [addSourceStatus(createStatus('focused'))],
    }),
  ],
});

const wardens: GameMode = defineMode({
  id: 'wardens',
  version: '1.0.0',
  displayName: 'Wardens',
  board: { files: 6, ranks: 6 },
  players: ['white', 'black'],
  pieceTypes: [runner, avenger, guardian, caster],
  objectives: [eliminated],
  turn: { resources: { mana: 2 } },
  setup: () => ({ pieces: [] }),
});

function piece(id: string, typeId: string, owner: PlayerId, file: number, rank: number): Piece {
  return { id, typeId, owner, position: { file, rank } };
}

function begin(pieces: readonly Piece[], activePlayer: PlayerId = 'white'): GameState {
  return startState(buildState(wardens, { pieces, activePlayer }));
}

function contextOf(state: GameState, pieceId: string, event?: GameEvent): AbilityContext {
  const source = state.pieces.find((candidate) => candidate.id === pieceId);
  if (source === undefined) {
    throw new Error(`missing ${pieceId}`);
  }

  return { state, source, ...(event === undefined ? {} : { event }) };
}

describe('conditions', () => {
  const state = begin([
    { ...piece('c', 'caster', 'white', 1, 1), state: { statuses: [{ id: 'focused' }] } },
    piece('r', 'runner', 'black', 6, 6),
  ]);
  const context = contextOf(state, 'c');
  const yes = (): boolean => true;
  const no = (): boolean => false;

  it('combines with allOf, anyOf and negate', () => {
    expect(allOf()(context)).toBe(true);
    expect(allOf(yes, no)(context)).toBe(false);
    expect(anyOf()(context)).toBe(false);
    expect(anyOf(no, yes)(context)).toBe(true);
    expect(negate(no)(context)).toBe(true);
  });

  it('reads statuses, resources and whose turn it is', () => {
    expect(hasSourceStatus('focused')(context)).toBe(true);
    expect(hasSourceStatus('other')(context)).toBe(false);
    expect(hasResource('mana', 2)(context)).toBe(true);
    expect(hasResource('mana', 3)(context)).toBe(false);
    expect(hasResource('gold')(context)).toBe(false);
    expect(isTurnOf('own')(context)).toBe(true);
    expect(isTurnOf('enemy')(context)).toBe(false);
  });

  it('matches the piece of an event by role, owner, type and identity', () => {
    const [source, other] = state.pieces;
    if (source === undefined || other === undefined) {
      throw new Error('missing pieces');
    }

    const captured: GameEvent = {
      kind: 'piece:captured',
      piece: source,
      byPiece: other,
      at: source.position,
    };
    const withEvent = { ...context, event: captured };

    expect(matchesEventPiece({ role: 'subject', isSource: true })(withEvent)).toBe(true);
    expect(
      matchesEventPiece({ role: 'capturer', owner: 'enemy', types: ['runner'] })(withEvent),
    ).toBe(true);
    expect(matchesEventPiece({ role: 'capturer', owner: 'own' })(withEvent)).toBe(false);
    expect(matchesEventPiece({ role: 'subject', types: ['runner'] })(withEvent)).toBe(false);
    expect(matchesEventPiece({ role: 'subject' })(context)).toBe(false);
    expect(
      matchesEventPiece({ role: 'capturer' })({
        ...context,
        event: { kind: 'turn:ended', previousPlayer: 'white', nextPlayer: 'black' },
      }),
    ).toBe(false);
  });
});

describe('event targets', () => {
  const state = begin([piece('a', 'runner', 'white', 1, 1), piece('b', 'runner', 'black', 6, 6)]);
  const [a, b] = state.pieces;
  if (a === undefined || b === undefined) {
    throw new Error('missing pieces');
  }

  it('resolves squares of moved and captured events', () => {
    const moved: GameEvent = {
      kind: 'piece:moved',
      piece: a,
      from: { file: 1, rank: 3 },
      to: a.position,
    };
    const captured: GameEvent = {
      kind: 'piece:captured',
      piece: a,
      byPiece: b,
      at: { file: 2, rank: 2 },
    };
    const at = (event: GameEvent, square: Parameters<typeof getEventSquare>[1]) =>
      getEventSquare({ ...contextOf(state, 'a'), event }, square);

    expect(at(moved, 'event-from')).toEqual({ file: 1, rank: 3 });
    expect(at(moved, 'event-to')).toEqual(a.position);
    expect(at(moved, 'event-piece')).toEqual(a.position);
    expect(at(moved, 'event-at')).toBeUndefined();
    expect(at(captured, 'event-at')).toEqual({ file: 2, rank: 2 });
    expect(at(captured, 'event-capturer')).toEqual(b.position);
    expect(at(captured, 'event-from')).toBeUndefined();
    expect(getEventSquare(contextOf(state, 'a'), 'source')).toEqual(a.position);
    expect(getEventSquare(contextOf(state, 'a'), 'event-piece')).toBeUndefined();
  });

  it('finds the subject and capturer of an event', () => {
    const captured: GameEvent = { kind: 'piece:captured', piece: a, byPiece: b, at: a.position };

    expect(getEventPiece(captured, 'subject')).toBe(a);
    expect(getEventPiece(captured, 'capturer')).toBe(b);
    expect(getEventPiece({ kind: 'piece:added', piece: a }, 'capturer')).toBeUndefined();
    expect(
      getEventPiece({ kind: 'action:accepted', action: { kind: 'pass' } }, 'subject'),
    ).toBeUndefined();
  });
});

describe('a mode built only from blocks', () => {
  it('punishes the capturer through a triggered ability', () => {
    const state = begin(
      [
        piece('av', 'avenger', 'white', 3, 3),
        piece('wr', 'runner', 'white', 1, 1),
        piece('br', 'runner', 'black', 3, 6),
        piece('br2', 'runner', 'black', 6, 6),
      ],
      'black',
    );
    const next = applyAction(state, { kind: 'move', pieceId: 'br', to: { file: 3, rank: 3 } });

    expect(next.pieces.map((candidate) => candidate.id).sort()).toEqual(['br2', 'wr']);
  });

  it('shields allies next to a guardian but not far away', () => {
    const state = begin(
      [
        piece('g', 'guardian', 'white', 3, 3),
        piece('near', 'runner', 'white', 3, 4),
        piece('far', 'runner', 'white', 6, 1),
        piece('br', 'runner', 'black', 3, 6),
      ],
      'black',
    );
    const targets = generateLegalMoves(state).map(
      (move) => `${String(move.to.file)},${String(move.to.rank)}`,
    );

    expect(targets).not.toContain('3,4');
    expect(targets).toContain('3,5');
  });

  it('limits slider reach with maxSteps', () => {
    const short = definePiece({
      id: 'short',
      displayName: 'Short',
      movements: [slider({ directions: 'orthogonal', maxSteps: 2 })],
    });
    const mode = defineMode({ ...wardens, id: 'short-mode', pieceTypes: [short] });
    const state = startState(
      buildState(mode, {
        pieces: [piece('s', 'short', 'white', 1, 1), piece('o', 'short', 'black', 6, 6)],
      }),
    );
    const reach = generateLegalMoves(state)
      .map((move) => `${String(move.to.file)},${String(move.to.rank)}`)
      .sort();

    expect(reach).toEqual(['1,2', '1,3', '2,1', '3,1']);
  });

  it('spends resources on a free active ability and checks its condition', () => {
    const base = begin([
      piece('c', 'caster', 'white', 1, 1),
      piece('t1', 'runner', 'black', 1, 3),
      piece('t2', 'runner', 'black', 2, 1),
      piece('t3', 'runner', 'black', 3, 1),
    ]);
    const bolt = (state: GameState, target: { file: number; rank: number }): GameState =>
      applyAction(state, { kind: 'ability', pieceId: 'c', abilityId: 'bolt', target });

    const one = bolt(base, { file: 1, rank: 3 });
    expect(one.turn.activePlayer).toBe('white');
    expect(one.turn.resources).toEqual({ mana: 1 });

    const two = bolt(one, { file: 2, rank: 1 });
    expect(two.turn.resources).toEqual({ mana: 0 });
    expect(
      validateAction(two, {
        kind: 'ability',
        pieceId: 'c',
        abilityId: 'bolt',
        target: { file: 3, rank: 1 },
      }).valid,
    ).toBe(false);
  });

  it('refuses an active ability whose condition fails', () => {
    const base = begin([piece('c', 'caster', 'white', 1, 1), piece('r', 'runner', 'black', 6, 6)]);
    const focused = applyAction(base, { kind: 'ability', pieceId: 'c', abilityId: 'focus' });
    expect(focused.pieces.find((candidate) => candidate.id === 'c')?.state).toEqual({
      statuses: [{ id: 'focused' }],
    });
    expect(
      validateAction(
        { ...focused, turn: { ...focused.turn, activePlayer: 'white' } },
        { kind: 'ability', pieceId: 'c', abilityId: 'focus' },
      ).valid,
    ).toBe(false);
  });
});

describe('createStatus', () => {
  it('builds a status and rejects bad input', () => {
    expect(createStatus('frozen')).toEqual({ id: 'frozen' });
    expect(createStatus('frozen', { duration: 2, data: { by: 'mage' } })).toEqual({
      id: 'frozen',
      duration: 2,
      data: { by: 'mage' },
    });
    expect(() => createStatus('')).toThrow('non-empty');
    expect(() => createStatus('x', { duration: 0 })).toThrow('positive integer');
    expect(() => createStatus('x', { duration: 1.5 })).toThrow('positive integer');
  });
});
