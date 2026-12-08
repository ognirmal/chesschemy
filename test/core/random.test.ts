import type { GameMode, GameState } from '../../src/index.js';
import {
  activateAbility,
  createActiveAbility,
  createGame,
  createRandomState,
  createTimeline,
  createGameRecord,
  defineMode,
  deserializeGame,
  drawGameRandomInteger,
  drawRandomInteger,
  loadGameRecord,
  ModeLibrary,
  recordAction,
  serializeGame,
  shuffleRandomly,
  ValidationError,
} from '../../src/index.js';

/** A coin flip stored on the piece, and a starting file picked at random. */
const dice: GameMode = defineMode({
  id: 'dice',
  version: '1.0.0',
  displayName: 'Dice',
  board: { files: 8, ranks: 8 },
  players: ['white', 'black'],
  pieceTypes: [
    {
      id: 'roller',
      displayName: 'Roller',
      abilities: [
        createActiveAbility({
          id: 'roll',
          displayName: 'Roll',
          effects: [
            {
              id: 'roll',
              description: 'Store a die roll on the source.',
              apply({ state, source }) {
                const roll = drawGameRandomInteger(state, 1000);
                return {
                  ...roll.state,
                  pieces: roll.state.pieces.map((piece) =>
                    piece.id === source.id ? { ...piece, state: { roll: roll.value } } : piece,
                  ),
                };
              },
            },
          ],
        }),
      ],
    },
  ],
  objectives: [],
  setup: ({ random }) => ({
    pieces: [
      {
        id: 'w',
        typeId: 'roller',
        owner: 'white',
        position: { file: random.nextInteger(8) + 1, rank: 1 },
      },
      {
        id: 'b',
        typeId: 'roller',
        owner: 'black',
        position: { file: random.nextInteger(8) + 1, rank: 8 },
      },
    ],
  }),
});

const roll = (pieceId: string) => ({ kind: 'ability', pieceId, abilityId: 'roll' });

function values(seed: number | string, count: number, bound = 1000): number[] {
  let random = createRandomState(seed);
  return Array.from({ length: count }, () => {
    const draw = drawRandomInteger(random, bound);
    random = draw.random;
    return draw.value;
  });
}

describe('seeded randomness', () => {
  it('gives the same sequence for the same seed and another for another', () => {
    expect(values(42, 20)).toEqual(values(42, 20));
    expect(values('match-1', 20)).toEqual(values('match-1', 20));
    expect(values(42, 20)).not.toEqual(values(43, 20));
  });

  it('never changes its sequence, so old replays stay valid', () => {
    expect(values(0, 4, 2 ** 32)).toEqual([1684164658, 3653269916, 2939563536, 2141751570]);
    expect(createRandomState('chesschemy').seed).toBe(1227413433);
  });

  it('stays inside the bound and reaches every value', () => {
    const drawn = values(7, 600, 6);

    expect(new Set(drawn)).toEqual(new Set([0, 1, 2, 3, 4, 5]));
  });

  it('draws again instead of favoring small values', () => {
    // Just over half of all 32-bit values lie above the limit for this bound.
    let random = createRandomState(1);
    for (let index = 0; index < 20; index += 1) {
      const draw = drawRandomInteger(random, 2 ** 31 + 1);
      expect(draw.value).toBeLessThanOrEqual(2 ** 31);
      random = draw.random;
    }

    expect(random.draws).toBeGreaterThan(20);
  });

  it('shuffles a copy', () => {
    const items = [1, 2, 3, 4, 5, 6, 7, 8];
    const { value, random } = shuffleRandomly(createRandomState(5), items);

    expect(items).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    expect([...value].sort()).toEqual(items);
    expect(value).toEqual(shuffleRandomly(createRandomState(5), items).value);
    expect(random.draws).toBeGreaterThanOrEqual(7);
  });

  it('rejects bad seeds and bounds', () => {
    expect(() => createRandomState(-1)).toThrow(ValidationError);
    expect(() => createRandomState(1.5)).toThrow(ValidationError);
    expect(() => createRandomState(2 ** 32)).toThrow(ValidationError);
    expect(() => drawRandomInteger(createRandomState(1), 0)).toThrow(ValidationError);
    expect(() => drawRandomInteger(createRandomState(1), 2 ** 32 + 1)).toThrow(ValidationError);
  });
});

describe('randomness in a game', () => {
  it('builds a random setup from the seed and counts the draws', () => {
    const game = createGame({ mode: dice, seed: 'a' });

    expect(game.pieces).toEqual(createGame({ mode: dice, seed: 'a' }).pieces);
    expect(game.random).toEqual({ seed: createRandomState('a').seed, draws: 2 });
  });

  it('asks for a seed instead of inventing one', () => {
    expect(() => createGame({ mode: dice })).toThrow('has no seed');
  });

  it('leaves games without a seed as they were', () => {
    expect(createGame()).not.toHaveProperty('random');
    expect(createGame({ seed: 1 }).random).toEqual({ seed: 1, draws: 0 });
  });

  it('advances the sequence through effects', () => {
    const game = createGame({ mode: dice, seed: 9 });
    const next = activateAbility(game, { pieceId: 'w', abilityId: 'roll' });

    expect(next.random?.draws).toBe(3);
    expect(next).toEqual(activateAbility(game, { pieceId: 'w', abilityId: 'roll' }));
    expect(game.random?.draws).toBe(2);
  });

  it('restores the sequence from a save', () => {
    const library = new ModeLibrary([dice]);
    const game = recordedGame(createGame({ mode: dice, seed: 3 }), ['w', 'b']);
    const saved = JSON.parse(JSON.stringify(serializeGame(game))) as ReturnType<
      typeof serializeGame
    >;
    const loaded = deserializeGame(saved, { library });

    expect(loaded).toEqual(game);
    expect(activateAbility(loaded, { pieceId: 'w', abilityId: 'roll' })).toEqual(
      activateAbility(game, { pieceId: 'w', abilityId: 'roll' }),
    );
  });

  it('replays a game record with the same rolls', () => {
    let timeline = createTimeline(createGame({ mode: dice, seed: 11 }));
    timeline = recordAction(recordAction(timeline, roll('w')), roll('b'));
    const loaded = loadGameRecord(createGameRecord(timeline), {
      library: new ModeLibrary([dice]),
    });

    expect(loaded.states).toEqual(timeline.states);
  });

  it('rejects a save with a broken random state', () => {
    const saved = serializeGame(createGame({ seed: 1 }));
    const broken = { ...saved, state: { ...saved.state, random: { seed: -1, draws: 0 } } };

    expect(() => deserializeGame(broken)).toThrow(ValidationError);
  });
});

function recordedGame(initial: GameState, pieceIds: readonly string[]): GameState {
  return pieceIds.reduce(
    (state, pieceId) => activateAbility(state, { pieceId, abilityId: 'roll' }),
    initial,
  );
}
