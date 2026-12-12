import { ValidationError } from '../../src/core/errors.js';
import { createGame } from '../../src/core/create-game.js';
import type { GameState, Piece } from '../../src/index.js';
import { createModeFromDefinition, parseModeDefinition } from '../../src/content/index.js';
import type { ModeDefinition } from '../../src/content/index.js';
import { getStandardData } from '../../src/modes/index.js';
import {
  applyAction,
  generateLegalMoves,
  getLegalActions,
  validateAction,
} from '../../src/rules/index.js';
import { hasPieceStatus } from '../../src/statuses/index.js';
import { cloneSample, sampleDefinition } from './sample-definition.js';

const mode = createModeFromDefinition(sampleDefinition as unknown as ModeDefinition);

function piece(id: string, typeId: string, owner: string, file: number, rank: number): Piece {
  return { id, typeId, owner, position: { file, rank } };
}

function play(pieces: readonly Piece[], activePlayer = 'white'): GameState {
  return createGame({ mode, setup: { pieces, activePlayer } });
}

describe('createModeFromDefinition', () => {
  it('builds a mode that carries the definition identity and board', () => {
    expect(mode).toMatchObject({
      id: 'spellduel',
      version: '1.2.0',
      displayName: 'Spellduel',
      players: ['white', 'black'],
      chainDepthLimit: 8,
    });
    expect(mode.board).toEqual({ files: 6, ranks: 6, blocked: [{ file: 3, rank: 3 }] });
    expect(mode.pieceTypes.map((type) => type.id)).toEqual([
      'mage',
      'runner',
      'guard',
      'soldier',
      'jumper',
    ]);
    expect(Object.isFrozen(mode)).toBe(true);
  });

  it('creates the starting state with generated and explicit piece ids', () => {
    const game = createGame({ mode });

    expect(game.pieces.map((entry) => entry.id)).toEqual([
      'white-mage-1',
      'white-runner-1',
      'white-soldier-1',
      'black-mage-1',
      'sentinel',
    ]);
    expect(game.data).toEqual({ round: 1 });
    expect(game.turn.resources).toEqual({ mana: 2 });
    expect(game.turn.activePlayer).toBe('white');
  });

  it('does not share setup data between games', () => {
    const first = createGame({ mode });
    (first.data as Record<string, unknown>).round = 99;

    expect(createGame({ mode }).data).toEqual({ round: 1 });
  });

  it('moves pieces with stepper, slider, leaper and offsets', () => {
    const state = play([
      piece('mage', 'mage', 'white', 1, 1),
      piece('runner', 'runner', 'white', 6, 6),
      piece('guard', 'guard', 'white', 5, 1),
      piece('jumper', 'jumper', 'white', 1, 5),
      piece('foe', 'runner', 'black', 6, 3),
    ]);
    const targets = (id: string): string[] =>
      generateLegalMoves(state)
        .filter((move) => move.pieceId === id)
        .map((move) => `${String(move.to.file)}${String(move.to.rank)}`)
        .sort();

    expect(targets('mage')).toEqual(['12', '21', '22']);
    expect(targets('runner')).toEqual(['46', '56', '64', '65']);
    expect(targets('guard')).toEqual(['32', '43', '63']);
    expect(targets('jumper')).toEqual(['35']);
  });

  it('never moves through blocked squares', () => {
    const state = play([
      piece('runner', 'runner', 'white', 3, 1),
      piece('foe', 'runner', 'black', 6, 6),
    ]);
    const targets = generateLegalMoves(state).map(
      (move) => `${String(move.to.file)}${String(move.to.rank)}`,
    );

    expect(targets).toContain('32');
    expect(targets).not.toContain('33');
  });

  it('spends resources on a free active ability and applies its status', () => {
    const state = play([
      piece('mage', 'mage', 'white', 1, 1),
      piece('foe', 'runner', 'black', 1, 4),
      piece('far', 'runner', 'black', 6, 6),
    ]);
    const next = applyAction(state, {
      kind: 'ability',
      pieceId: 'mage',
      abilityId: 'freeze',
      target: { file: 1, rank: 4 },
    });
    const foe = next.pieces.find((entry) => entry.id === 'foe');

    expect(next.turn.activePlayer).toBe('white');
    expect(next.turn.resources).toEqual({ mana: 1 });
    expect(foe !== undefined && hasPieceStatus(foe, 'frozen')).toBe(true);
  });

  it('refuses an ability when its condition or cost cannot be met', () => {
    const base = play([
      piece('mage', 'mage', 'white', 1, 1),
      piece('foe', 'runner', 'black', 1, 4),
    ]);
    const broke: GameState = { ...base, turn: { ...base.turn, resources: { mana: 0 } } };
    const action = {
      kind: 'ability',
      pieceId: 'mage',
      abilityId: 'freeze',
      target: { file: 1, rank: 4 },
    };

    expect(validateAction(broke, action).valid).toBe(false);
    expect(getLegalActions(broke).some((entry) => entry.abilityId === 'freeze')).toBe(false);
  });

  it('combines effects, a cooldown and a negated condition', () => {
    const state = play([
      piece('mage', 'mage', 'white', 1, 1),
      piece('foe', 'runner', 'black', 6, 6),
    ]);
    const focus = { kind: 'ability', pieceId: 'mage', abilityId: 'focus' };
    const next = applyAction(state, focus);
    const mage = next.pieces.find((entry) => entry.id === 'mage');

    expect(mage !== undefined && hasPieceStatus(mage, 'focused')).toBe(true);
    expect(mage !== undefined && hasPieceStatus(mage, 'cooldown:focus')).toBe(true);
    expect(next.turn.activePlayer).toBe('black');
    expect(
      validateAction({ ...next, turn: { ...next.turn, activePlayer: 'white' } }, focus).valid,
    ).toBe(false);
  });

  it('runs a triggered ability aimed at the square of the event', () => {
    const state = play(
      [
        piece('victim', 'runner', 'white', 1, 1),
        piece('killer', 'runner', 'black', 1, 3),
        piece('bystander', 'runner', 'black', 6, 6),
      ],
      'black',
    );
    const next = applyAction(state, { kind: 'move', pieceId: 'killer', to: { file: 1, rank: 1 } });

    expect(next.pieces.map((entry) => entry.id)).toEqual(['bystander']);
  });

  it('keeps a trigger quiet when its target does not fit instead of failing the move', () => {
    const picky = cloneSample();
    const [, runner] = picky.pieceTypes as Record<string, unknown>[];
    const [revenge] = (runner?.abilities ?? []) as Record<string, unknown>[];
    if (revenge === undefined) {
      throw new Error('missing ability');
    }

    revenge.target = { range: 0, includeSelf: true, occupancy: 'friendly' };
    const pickyMode = createModeFromDefinition(picky as unknown as ModeDefinition);
    const state = createGame({
      mode: pickyMode,
      setup: {
        pieces: [
          piece('victim', 'runner', 'white', 1, 1),
          piece('killer', 'runner', 'black', 1, 3),
          piece('bystander', 'runner', 'black', 6, 6),
        ],
        activePlayer: 'black',
      },
    });
    const next = applyAction(state, { kind: 'move', pieceId: 'killer', to: { file: 1, rank: 1 } });

    expect(next.pieces.map((entry) => entry.id).sort()).toEqual(['bystander', 'killer']);
  });

  it('shields allies of a guard from capture', () => {
    const state = play(
      [
        piece('guard', 'guard', 'white', 1, 1),
        piece('ally', 'runner', 'white', 1, 2),
        piece('far', 'runner', 'white', 6, 1),
        piece('foe', 'runner', 'black', 1, 4),
      ],
      'black',
    );
    const targets = generateLegalMoves(state).map(
      (move) => `${String(move.to.file)}${String(move.to.rank)}`,
    );

    expect(targets).not.toContain('12');
    expect(targets).toContain('13');
  });

  it('promotes a soldier to one of the allowed types', () => {
    const state = play([
      piece('soldier', 'soldier', 'white', 1, 5),
      piece('foe', 'runner', 'black', 6, 6),
    ]);
    const promotions = generateLegalMoves(state)
      .filter((move) => move.pieceId === 'soldier')
      .map((move) => move.promotionTypeId)
      .sort();
    const next = applyAction(state, {
      kind: 'move',
      pieceId: 'soldier',
      to: { file: 1, rank: 6 },
      promotionTypeId: 'guard',
    });

    expect(promotions).toEqual(['guard', 'runner']);
    expect(next.pieces.find((entry) => entry.id === 'soldier')?.typeId).toBe('guard');
  });

  it('does not run the standard chess data hooks', () => {
    expect(() => getStandardData(createGame({ mode }))).not.toThrow();
    expect(mode.rules).toBeUndefined();
  });

  it('ends the game with the listed objectives', () => {
    const state = play([piece('mage', 'mage', 'white', 1, 1), piece('foe', 'mage', 'black', 1, 2)]);
    const next = applyAction(state, { kind: 'move', pieceId: 'mage', to: { file: 1, rank: 2 } });

    expect(next.result).toEqual({ kind: 'won', winner: 'white', reason: 'eliminated' });
  });

  it('applies action costs and passing from the turn definition', () => {
    const state = play([
      piece('mage', 'mage', 'white', 1, 1),
      piece('foe', 'runner', 'black', 6, 6),
    ]);
    const passed = applyAction(state, { kind: 'pass' });

    expect(getLegalActions(state).some((action) => action.kind === 'pass')).toBe(true);
    expect(passed.turn.activePlayer).toBe('black');
  });

  it('keeps the turn running until a resource is empty when endsWhenEmpty is set', () => {
    const definition = cloneSample();
    definition.turn = {
      resources: { actions: 2 },
      actionCosts: { move: { actions: 1 } },
      endsWhenEmpty: 'actions',
    };
    const pieceTypes = definition.pieceTypes as Record<string, unknown>[];
    for (const type of pieceTypes) {
      for (const entry of (type.abilities ?? []) as Record<string, unknown>[]) {
        delete entry.cost;
        delete entry.when;
        if (entry.id === 'focus') {
          entry.effects = [{ type: 'add-source-status', status: { id: 'focused' } }];
        }
      }
    }

    const custom = createModeFromDefinition(definition as unknown as ModeDefinition);
    const state = createGame({
      mode: custom,
      setup: {
        pieces: [piece('mage', 'mage', 'white', 1, 1), piece('foe', 'runner', 'black', 6, 6)],
      },
    });
    const once = applyAction(state, { kind: 'move', pieceId: 'mage', to: { file: 2, rank: 1 } });
    const twice = applyAction(once, { kind: 'move', pieceId: 'mage', to: { file: 3, rank: 1 } });

    expect(once.turn.activePlayer).toBe('white');
    expect(once.turn.resources).toEqual({ actions: 1 });
    expect(twice.turn.activePlayer).toBe('black');
    expect(twice.turn.resources).toEqual({ actions: 2 });
  });

  it('validates again, so a hand-built object cannot skip the checks', () => {
    const broken = cloneSample();
    broken.id = 'Not Valid';

    expect(() => createModeFromDefinition(broken as unknown as ModeDefinition)).toThrow(
      ValidationError,
    );
    expect(() => createModeFromDefinition(broken as unknown as ModeDefinition)).toThrow('- id:');
  });

  it('builds identical modes from identical text', () => {
    const text = JSON.stringify(sampleDefinition);
    const first = createGame({ mode: createModeFromDefinition(parseModeDefinition(text)) });
    const second = createGame({ mode: createModeFromDefinition(parseModeDefinition(text)) });

    expect({ ...first, mode: undefined }).toEqual({ ...second, mode: undefined });
  });

  it('is not changed by edits to the definition after the mode was built', () => {
    const definition = cloneSample();
    const built = createModeFromDefinition(definition as unknown as ModeDefinition);
    (definition.board as Record<string, unknown>).files = 2;
    (definition as { id: string }).id = 'changed';

    expect(built.id).toBe('spellduel');
    expect(built.board.files).toBe(6);
  });
});
