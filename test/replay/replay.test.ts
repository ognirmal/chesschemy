import { createModeFromDefinition } from '../../src/content/index.js';
import type { ModeDefinition } from '../../src/content/index.js';
import { createGame } from '../../src/core/create-game.js';
import { ValidationError } from '../../src/core/errors.js';
import type { Action, GameState } from '../../src/core/types.js';
import { ModeLibrary } from '../../src/modes/index.js';
import {
  GAME_RECORD_VERSION,
  canRedo,
  canUndo,
  createGameRecord,
  createTimeline,
  createTimelineFromActions,
  getAllActions,
  getCurrentState,
  getPlayedActions,
  getStateAt,
  jumpToAction,
  loadGameRecord,
  recordAction,
  redoAction,
  replayActions,
  replayStates,
  undoAction,
} from '../../src/replay/index.js';
import { applyAction, getLegalActions } from '../../src/rules/index.js';
import { formatFen, parseFen } from '../../src/serialization/index.js';
import { cloneSample } from '../content/sample-definition.js';

const e4: Action = { kind: 'move', pieceId: 'white-pawn-5', to: { file: 5, rank: 4 } };
const e5: Action = { kind: 'move', pieceId: 'black-pawn-5', to: { file: 5, rank: 5 } };
const nf3: Action = { kind: 'move', pieceId: 'white-knight-7', to: { file: 6, rank: 3 } };
const d5: Action = { kind: 'move', pieceId: 'black-pawn-4', to: { file: 4, rank: 5 } };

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

describe('replay', () => {
  it('gives one state per action, starting with the initial state', () => {
    const start = createGame();
    const states = replayStates(start, [e4, e5, nf3]);

    expect(states).toHaveLength(4);
    expect(states[0]).toBe(start);
    expect(states[3]?.history).toHaveLength(3);
    expect(states[1]?.turn.activePlayer).toBe('black');
  });

  it('reaches the same state as applying the actions by hand', () => {
    const start = createGame();
    const byHand = applyAction(applyAction(applyAction(start, e4), e5), nf3);

    expect(replayActions(start, [e4, e5, nf3])).toEqual(byHand);
  });

  it('returns the initial state for an empty list', () => {
    const start = createGame();

    expect(replayActions(start, [])).toBe(start);
    expect(replayStates(start, [])).toEqual([start]);
  });

  it('replays a recorded history to the same state', () => {
    const played = play(createGame(), 12);
    const replayed = replayActions(createGame(), played.history);

    expect(played.history).toHaveLength(12);
    expect(replayed).toEqual(played);
  });

  it('replays from a position that did not come from the default setup', () => {
    const start = parseFen('4k3/8/8/8/8/8/4P3/4K3 w - - 0 1');
    const played = play(start, 6);
    const replayed = replayActions(start, played.history);

    expect(formatFen(replayed)).toBe(formatFen(played));
  });

  it('names the action that fails', () => {
    const start = createGame();

    expect(() => replayActions(start, [e4, e5, e5])).toThrow(ValidationError);
    expect(() => replayActions(start, [e4, e5, e5])).toThrow(
      /Replay failed at action 3 of 3 \(move\)/u,
    );
  });
});

describe('timeline', () => {
  it('starts at the initial state with nothing to undo or redo', () => {
    const start = createGame();
    const timeline = createTimeline(start);

    expect(getCurrentState(timeline)).toBe(start);
    expect(canUndo(timeline)).toBe(false);
    expect(canRedo(timeline)).toBe(false);
    expect(getPlayedActions(timeline)).toEqual([]);
  });

  it('records actions and moves the index with them', () => {
    const timeline = recordAction(recordAction(createTimeline(createGame()), e4), e5);

    expect(timeline.index).toBe(2);
    expect(getCurrentState(timeline).history).toHaveLength(2);
    expect(getPlayedActions(timeline)).toHaveLength(2);
    expect(canUndo(timeline)).toBe(true);
    expect(canRedo(timeline)).toBe(false);
  });

  it('undoes to exactly the earlier state, and redo restores the later one', () => {
    const start = createGame();
    const after2 = recordAction(recordAction(createTimeline(start), e4), e5);
    const undone = undoAction(after2);

    expect(getCurrentState(undone)).toBe(getStateAt(after2, 1));
    expect(canRedo(undone)).toBe(true);
    expect(getCurrentState(redoAction(undone))).toBe(getCurrentState(after2));
    expect(getCurrentState(undoAction(after2, 2))).toBe(start);
  });

  it('keeps the old timeline unchanged', () => {
    const before = recordAction(createTimeline(createGame()), e4);
    const after = undoAction(before);

    expect(before.index).toBe(1);
    expect(after.index).toBe(0);
    expect(after.states).toBe(before.states);
  });

  it('offers the undone actions again until a new action is recorded', () => {
    const timeline = undoAction(recordAction(recordAction(createTimeline(createGame()), e4), e5));

    expect(getPlayedActions(timeline)).toHaveLength(1);
    expect(getAllActions(timeline)).toHaveLength(2);
  });

  it('drops the redo line when a different action is played after undo', () => {
    const undone = undoAction(recordAction(recordAction(createTimeline(createGame()), e4), e5));
    const branched = recordAction(undone, d5);

    expect(canRedo(branched)).toBe(false);
    expect(branched.states).toHaveLength(3);
    expect(getAllActions(branched)).toHaveLength(2);
    expect(getAllActions(branched)[1]).toMatchObject({ pieceId: 'black-pawn-4' });
  });

  it('fails clearly when there is nothing to undo or redo', () => {
    const timeline = createTimeline(createGame());

    expect(() => undoAction(timeline)).toThrow('Cannot undo 1 action(s): only 0 played.');
    expect(() => redoAction(timeline)).toThrow('Cannot redo 1 action(s): only 0 available.');
    expect(() => undoAction(timeline, 0)).toThrow('positive whole number');
    expect(() => redoAction(timeline, 1.5)).toThrow('positive whole number');
  });

  it('jumps to any state and keeps the rest redoable', () => {
    const timeline = recordAction(
      recordAction(recordAction(createTimeline(createGame()), e4), e5),
      nf3,
    );
    const jumped = jumpToAction(timeline, 1);

    expect(getCurrentState(jumped).history).toHaveLength(1);
    expect(getAllActions(jumped)).toHaveLength(3);
    expect(() => jumpToAction(timeline, 4)).toThrow('outside 0..3');
    expect(() => jumpToAction(timeline, -1)).toThrow('outside 0..3');
  });

  it('rejects an illegal action and leaves the timeline as it was', () => {
    const timeline = recordAction(createTimeline(createGame()), e4);

    expect(() => recordAction(timeline, e4)).toThrow(ValidationError);
    expect(timeline.index).toBe(1);
  });

  it('counts only the actions after a resumed start', () => {
    const resumed = play(createGame(), 4);
    const next = getLegalActions(resumed).find((action) => action.kind === 'move') ?? e4;
    const timeline = recordAction(createTimeline(resumed), next);

    expect(getPlayedActions(timeline)).toHaveLength(1);
    expect(getCurrentState(timeline).history).toHaveLength(5);
  });

  it('is built from actions at the end, or at a chosen index', () => {
    const start = createGame();

    expect(createTimelineFromActions(start, [e4, e5, nf3]).index).toBe(3);
    expect(createTimelineFromActions(start, [e4, e5, nf3], 1).index).toBe(1);
    expect(() => createTimelineFromActions(start, [e4], 2)).toThrow('outside 0..1');
  });
});

describe('game records', () => {
  const sample = createModeFromDefinition(cloneSample() as unknown as ModeDefinition);

  it('round-trips a standard game through JSON', () => {
    const timeline = createTimelineFromActions(createGame(), play(createGame(), 10).history);
    const record = JSON.parse(JSON.stringify(createGameRecord(timeline))) as ReturnType<
      typeof createGameRecord
    >;
    const loaded = loadGameRecord(record);

    expect(record.version).toBe(GAME_RECORD_VERSION);
    expect(record.actions).toHaveLength(10);
    expect(getCurrentState(loaded)).toEqual(getCurrentState(timeline));
  });

  it('keeps games that began from a custom position', () => {
    const start = parseFen('4k3/8/8/8/8/8/4P3/4K3 w - - 0 1');
    const timeline = createTimelineFromActions(start, play(start, 5).history);
    const loaded = loadGameRecord(createGameRecord(timeline));

    expect(formatFen(getCurrentState(loaded))).toBe(formatFen(getCurrentState(timeline)));
    expect(loaded.states).toHaveLength(timeline.states.length);
  });

  it('keeps the shown position and what can be redone', () => {
    const full = createTimelineFromActions(createGame(), [e4, e5, nf3]);
    const record = createGameRecord(undoAction(full));
    const loaded = loadGameRecord(record);

    expect(record.position).toBe(2);
    expect(loaded.index).toBe(2);
    expect(canRedo(loaded)).toBe(true);
    expect(createGameRecord(full)).not.toHaveProperty('position');
  });

  it('replays games of a mode built from JSON', () => {
    const start = createGame({ mode: sample });
    const played = createTimelineFromActions(start, play(start, 6).history);
    const loaded = loadGameRecord(createGameRecord(played), { library: new ModeLibrary([sample]) });

    expect(getAllActions(played).length).toBeGreaterThan(2);
    expect(getCurrentState(loaded)).toEqual(getCurrentState(played));
  });

  it('refuses a record whose mode is unknown or whose content changed', () => {
    const state = createGame({ mode: sample });
    const record = createGameRecord(createTimelineFromActions(state, play(state, 3).history));
    const changed = cloneSample();
    changed.displayName = 'Changed';
    const impostor = createModeFromDefinition(changed as unknown as ModeDefinition);

    expect(() => loadGameRecord(record)).toThrow('Unknown game mode');
    expect(() => loadGameRecord(record, { library: new ModeLibrary([impostor]) })).toThrow(
      /must never change/u,
    );
  });

  it('refuses an unknown record version', () => {
    const record = createGameRecord(createTimeline(createGame()));

    expect(() => loadGameRecord({ ...record, version: 99 })).toThrow(
      'Unsupported game record version: 99',
    );
  });

  it('refuses a record with an illegal action and names its position', () => {
    const record = createGameRecord(createTimelineFromActions(createGame(), [e4, e5]));

    expect(() => loadGameRecord({ ...record, actions: [e4, e4] })).toThrow(
      /Replay failed at action 2 of 2/u,
    );
  });

  it('refuses a position beyond the recorded actions', () => {
    const record = createGameRecord(createTimelineFromActions(createGame(), [e4]));

    expect(() => loadGameRecord({ ...record, position: 5 })).toThrow('outside 0..1');
  });
});
