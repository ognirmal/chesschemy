import {
  createGame,
  createRandomGenerator,
  createRandomState,
  deserializeGame,
  getLegalActions,
  ModeLibrary,
  serializeGame,
} from '../../src/index.js';
import type { GameMode, GameState } from '../../src/index.js';
import { getPlayerToAct, submitAction } from '../../src/server/index.js';
import { getPlayerAnimationEvents, getPlayerView } from '../../src/views/index.js';

/**
 * Plays a seeded random game the way a server would: every action goes through
 * JSON and `submitAction`, and every state must survive a save and be viewable.
 */
export function playout(mode: GameMode, seed: string, maxPly: number): GameState {
  const random = createRandomGenerator(createRandomState(seed));
  const library = new ModeLibrary([mode]);
  let state = createGame({ mode, seed });

  for (let ply = 0; ply < maxPly && state.result.kind === 'active'; ply += 1) {
    const actions = getLegalActions(state);
    const action = actions[random.nextInteger(actions.length)];
    const result = submitAction(state, JSON.parse(JSON.stringify(action)), {
      playerId: getPlayerToAct(state),
      expectedPly: ply,
    });
    if (!result.ok) {
      throw new Error(`${mode.id} ply ${String(ply)}: ${result.reason} ${JSON.stringify(action)}`);
    }

    const saved = JSON.stringify(serializeGame(result.state));
    const loaded = deserializeGame(JSON.parse(saved) as ReturnType<typeof serializeGame>, {
      library,
    });
    expect(JSON.stringify(serializeGame(loaded))).toBe(saved);

    for (const playerId of mode.players) {
      getPlayerView(result.state, playerId);
      getPlayerAnimationEvents(state, result.state, playerId);
    }

    state = result.state;
  }

  return state;
}
