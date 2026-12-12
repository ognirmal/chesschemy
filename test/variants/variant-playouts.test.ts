import { createGame, getLegalActions, standardMode } from '../../src/index.js';
import { submitAction } from '../../src/server/index.js';
import { variantModes } from '../../src/variants/index.js';
import { playout } from '../support/playout.js';

describe.each([standardMode, ...variantModes])('$id played through the server API', (mode) => {
  it('accepts every offered opening action exactly as sent', () => {
    const game = createGame({ mode, seed: 'opening' });

    for (const action of getLegalActions(game)) {
      expect(submitAction(game, action, { playerId: 'white' })).toMatchObject({ ok: true });
    }
  });

  it('stays savable and viewable through a random game', () => {
    expect(playout(mode, 'random-game', 40).history.length).toBeGreaterThan(0);
  }, 60_000);
});
