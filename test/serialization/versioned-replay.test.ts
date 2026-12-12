import { createModeFromDefinition } from '../../src/content/index.js';
import type { ModeDefinition } from '../../src/content/index.js';
import { createGame } from '../../src/core/create-game.js';
import { ValidationError } from '../../src/core/errors.js';
import type { GameMode } from '../../src/core/mode.js';
import type { GameState } from '../../src/index.js';
import { ModeLibrary } from '../../src/modes/index.js';
import { applyAction, getLegalActions } from '../../src/rules/index.js';
import { deserializeGame, serializeGame } from '../../src/serialization/index.js';
import { cloneSample } from '../content/sample-definition.js';

/** Spellduel with a runner that reaches `runnerSteps` squares. */
function createSpellduel(version: string, runnerSteps: number): GameMode {
  const definition = cloneSample();
  definition.version = version;
  const types = definition.pieceTypes as { id: string; movements?: { maxSteps?: number }[] }[];
  const movement = types.find((type) => type.id === 'runner')?.movements?.[0];
  if (movement !== undefined) {
    movement.maxSteps = runnerSteps;
  }

  return createModeFromDefinition(definition as unknown as ModeDefinition);
}

/** Plays the first legal action each turn, so the game is the same every run. */
function play(start: GameState, count: number): GameState {
  let state = start;
  for (let index = 0; index < count; index += 1) {
    const [action] = getLegalActions(state);
    if (action === undefined) {
      break;
    }

    state = applyAction(state, action);
  }

  return state;
}

describe('old saves and replay', () => {
  const v1 = createSpellduel('1.0.0', 2);
  const v2 = createSpellduel('2.0.0', 3);

  it('gives the two versions different content', () => {
    expect(v1.fingerprint).toBeDefined();
    expect(v2.fingerprint).toBeDefined();
    expect(v1.fingerprint).not.toBe(v2.fingerprint);
  });

  it('loads a save under the version it was played with, after a newer one exists', () => {
    const played = play(createGame({ mode: v1 }), 5);
    const saved = serializeGame(played);
    const restored = deserializeGame(saved, { library: new ModeLibrary([v1, v2]) });

    expect(played.history.length).toBeGreaterThan(2);
    expect(saved.mode).toEqual({ id: 'spellduel', version: '1.0.0', fingerprint: v1.fingerprint });
    expect(restored.mode).toBe(v1);
    expect(restored).toEqual(played);
  });

  it('loads the same save when the versions were registered the other way round', () => {
    const played = play(createGame({ mode: v1 }), 5);
    const restored = deserializeGame(serializeGame(played), {
      library: new ModeLibrary([v2, v1]),
    });

    expect(restored.mode.version).toBe('1.0.0');
  });

  it('survives a JSON round trip', () => {
    const played = play(createGame({ mode: v1 }), 5);
    const saved = JSON.parse(JSON.stringify(serializeGame(played))) as ReturnType<
      typeof serializeGame
    >;

    expect(deserializeGame(saved, { library: new ModeLibrary([v1, v2]) })).toEqual(played);
  });

  it('replays the saved history from a fresh game to the same state', () => {
    const played = play(createGame({ mode: v1 }), 5);
    const restored = deserializeGame(serializeGame(played), {
      library: new ModeLibrary([v1, v2]),
    });
    const replayed = restored.history.reduce(
      (state, action) => applyAction(state, action),
      createGame({ mode: restored.mode }),
    );

    expect(replayed.history).toEqual(played.history);
    expect(serializeGame(replayed)).toEqual(serializeGame(played));
  });

  it('plays the same history differently under the newer version', () => {
    const played = play(createGame({ mode: v1 }), 5);
    const under1 = getLegalActions(createGame({ mode: v1 }));
    const under2 = getLegalActions(createGame({ mode: v2 }));

    expect(played.mode.version).toBe('1.0.0');
    expect(under2.length).toBeGreaterThan(under1.length);
  });

  it('refuses different content registered under the same id and version', () => {
    const played = play(createGame({ mode: v1 }), 3);
    const impostor = createSpellduel('1.0.0', 3);
    const library = new ModeLibrary([impostor]);

    expect(impostor.fingerprint).not.toBe(v1.fingerprint);
    expect(() => deserializeGame(serializeGame(played), { library })).toThrow(ValidationError);
    expect(() => deserializeGame(serializeGame(played), { library })).toThrow(
      `played with content ${String(v1.fingerprint)}, but the registered mode has ${String(impostor.fingerprint)}`,
    );
  });

  it('names the mode and says a version must never change', () => {
    const played = play(createGame({ mode: v1 }), 3);
    const library = new ModeLibrary([createSpellduel('1.0.0', 4)]);

    expect(() => deserializeGame(serializeGame(played), { library })).toThrow(
      /spellduel@1\.0\.0.*must never change/su,
    );
  });

  it('fails clearly when the saved version is not registered', () => {
    const played = play(createGame({ mode: v1 }), 3);

    expect(() =>
      deserializeGame(serializeGame(played), { library: new ModeLibrary([v2]) }),
    ).toThrow('Unknown game mode: spellduel@1.0.0.');
    expect(() => deserializeGame(serializeGame(played))).toThrow('Unknown game mode');
  });

  it('still loads saves of modes that have no fingerprint', () => {
    const state = createGame();
    const saved = serializeGame(state);

    expect(saved.mode).not.toHaveProperty('fingerprint');
    expect(deserializeGame(saved)).toEqual(state);
  });

  it('does not check the fingerprint of a save that has none', () => {
    const played = play(createGame({ mode: v1 }), 3);
    const { fingerprint: _ignored, ...mode } = serializeGame(played).mode;
    const saved = { ...serializeGame(played), mode };

    expect(deserializeGame(saved, { library: new ModeLibrary([v1]) })).toEqual(played);
  });
});
