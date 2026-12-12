import { createGame } from '../../src/index.js';
import { submitAction } from '../../src/server/index.js';
import { getPlayerView } from '../../src/views/index.js';

describe('actions offered to a client', () => {
  it('carry no move generator details, so they can be sent straight back', () => {
    const game = createGame();
    const [action] = getPlayerView(game, 'white').legalActions;

    expect(action).not.toHaveProperty('from');
    expect(submitAction(game, action, { playerId: 'white' })).toMatchObject({ ok: true });
  });
});
